import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareObjectJob } from './generation-job.ts';
import type { GenerationStore } from './generation-job.ts';
import type { DailyObject } from '../../shared/objects.ts';
import { dailyPlan } from './daily-objects.ts';
import { objectFixture } from './object-fixture.ts';
import {
  ObjectBatchRejected,
  ObjectBatchNotSubmitted,
} from './object-batch.ts';
import type { ObjectBatch } from './object-batch.ts';

function memory() {
  let locked = false,
    attempts = 0,
    saved: string | undefined,
    pending: ObjectBatch | undefined,
    published: DailyObject | undefined;
  let failPublish = true;
  const store: GenerationStore = {
    published: async () => published,
    claim: async () => {
      if (locked) return false;
      locked = true;
      return true;
    },
    release: async () => {
      locked = false;
    },
    saved: async () => saved,
    pending: async () => pending,
    savePending: async (batch) => {
      pending = batch;
    },
    clearPending: async () => {
      pending = undefined;
    },
    attempt: async () => ++attempts,
    refundAttempt: async () => {
      attempts--;
    },
    saveOnce: async (value) => {
      saved ??= value;
    },
    publish: async (value) => {
      if (failPublish) {
        failPublish = false;
        throw new Error('temporary wiki failure');
      }
      published = JSON.parse(value);
    },
  };
  return store;
}
const date = '2026-11-15';
const object: DailyObject = {
  version: 1,
  ...dailyPlan(date),
  model: 'test',
  design: objectFixture(),
};

void test('a failed publication retries the frozen recipe without another paid generation', async () => {
  const store = memory();
  let calls = 0;
  const generate = {
    start: async () => {
      calls++;
      return { id: 'test-batch', model: 'test' };
    },
    poll: async () => object,
  };
  assert.equal(await prepareObjectJob(date, store, generate), undefined);
  await assert.rejects(prepareObjectJob(date, store, generate), /wiki failure/);
  assert.equal(calls, 1);
  assert.deepEqual(await prepareObjectJob(date, store, generate), object);
  assert.deepEqual(await prepareObjectJob(date, store, generate), object);
  assert.equal(calls, 1);
});

void test('pending domain approval does not exhaust the paid generation retry budget', async () => {
  const store = memory();
  let approved = false;
  const generate = {
    start: async (attempt: number) => {
      assert.equal(attempt, 1);
      if (!approved) throw new ObjectBatchNotSubmitted('not authorized');
      return { id: 'approved-batch', model: 'test' };
    },
    poll: async () => object,
  };
  for (let i = 0; i < 10; i++)
    await assert.rejects(
      prepareObjectJob(date, store, generate),
      ObjectBatchNotSubmitted
    );
  approved = true;
  await prepareObjectJob(date, store, generate);
  assert.equal((await store.pending())?.id, 'approved-batch');
});

void test('concurrent jobs pay once and broken generations stop after three attempts', async () => {
  const store = memory();
  let calls = 0;
  const generate = {
    start: async () => {
      calls++;
      return { id: 'test-batch', model: 'test' };
    },
    poll: async () => {
      throw new ObjectBatchRejected('invalid design');
    },
  };
  await Promise.allSettled(
    Array.from({ length: 8 }, () => prepareObjectJob(date, store, generate))
  );
  assert.equal(calls, 1);
  for (let i = 0; i < 9; i++)
    await prepareObjectJob(date, store, generate).catch(() => undefined);
  assert.equal(calls, 3);
});

void test('pending jobs survive many polls and network failures without new paid requests', async () => {
  const store = memory();
  let calls = 0,
    polls = 0;
  const generate = {
    start: async () => {
      calls++;
      return { id: 'slow-batch', model: 'test' };
    },
    poll: async () => {
      if (++polls === 5) throw new Error('network failure');
      return undefined;
    },
  };
  for (let i = 0; i < 25; i++)
    await prepareObjectJob(date, store, generate).catch(() => undefined);
  assert.equal(calls, 1);
  assert.equal(polls, 24);
  assert.equal((await store.pending())?.id, 'slow-batch');
});

void test('pre-generated content publishes without starting or charging for a batch', async () => {
  const store = memory();
  await store.saveOnce(JSON.stringify(object));
  const generate = {
    start: async (): Promise<ObjectBatch> => {
      throw new Error('must not generate');
    },
    poll: async (): Promise<DailyObject> => {
      throw new Error('must not poll');
    },
  };
  await assert.rejects(prepareObjectJob(date, store, generate), /wiki failure/);
  assert.deepEqual(await prepareObjectJob(date, store, generate), object);
});
