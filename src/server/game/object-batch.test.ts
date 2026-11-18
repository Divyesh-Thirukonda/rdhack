import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startObjectBatch,
  pollObjectBatch,
  ObjectBatchRejected,
} from './object-batch.ts';
import { objectFixture } from './object-fixture.ts';
import { bundledObject } from './bundled-objects.ts';
import { objectRequest, parseObjectCompletion } from './openrouter.ts';

void test('JSON-mode nested records are decoded as data and still checked for unsafe geometry', () => {
  const fixture = objectFixture();
  const completion = (parts: unknown[]) => ({
    choices: [
      {
        finish_reason: 'stop',
        message: {
          content: JSON.stringify({
            name: fixture.name,
            parts: parts.map((part) => JSON.stringify(part)),
            variants: fixture.variants.map((variant) =>
              JSON.stringify(variant)
            ),
          }),
        },
      },
    ],
  });
  assert.deepEqual(
    parseObjectCompletion(completion(fixture.parts), '2026-11-21', 'test')
      .design,
    fixture
  );
  assert.throws(() =>
    parseObjectCompletion(
      completion(
        fixture.parts.map((part, i) =>
          i === 0 ? { ...part, scale: [-1, 1, 1] } : part
        )
      ),
      '2026-11-21',
      'test'
    )
  );
});

void test('Google uses JSON mode without the oversized constrained-decoder schema', () => {
  const body = objectRequest('2026-11-21', 'google/gemini-3.1-pro-preview');
  assert.equal(body.response_format.type, 'json_object');
  assert.ok(
    body.messages[0]?.content.includes(
      'Return one JSON object matching this schema:'
    )
  );
  assert.ok(body.messages[0]?.content.includes('"choices"'));
});

void test('batch submission returns quickly, persists its model, and reads the matching dated result', async () => {
  const date = '2026-11-21';
  let call = 0;
  const request: typeof fetch = async (_url, init) => {
    call++;
    if (call === 1) {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.endpoint, '/v1/chat/completions');
      assert.equal(body.requests.length, 1);
      assert.equal(body.requests[0].custom_id, date);
      assert.equal(
        body.requests[0].body.response_format.json_schema.strict,
        true
      );
      return Response.json({ id: 'batch_test' }, { status: 202 });
    }
    if (call === 2) return Response.json({ status: 'in_progress' });
    if (call === 3)
      return Response.json({ status: 'completed', results: null });
    return Response.json({
      status: 'completed',
      results: [
        { custom_id: 'different-day', error: 'not ours' },
        {
          custom_id: date,
          response: {
            body: {
              choices: [
                {
                  finish_reason: 'stop',
                  message: { content: JSON.stringify(objectFixture()) },
                },
              ],
            },
          },
        },
      ],
    });
  };
  const batch = await startObjectBatch(
    date,
    'test-key',
    'test-model',
    1,
    request
  );
  assert.deepEqual(batch, { id: 'batch_test', model: 'test-model' });
  assert.equal(
    await pollObjectBatch(date, 'test-key', batch, request),
    undefined
  );
  assert.equal(
    await pollObjectBatch(date, 'test-key', batch, request),
    undefined
  );
  assert.equal(
    (await pollObjectBatch(date, 'test-key', batch, request))?.date,
    date
  );
});

void test('transport failures preserve a pending job, but terminal failures can retry', async () => {
  const batch = { id: 'batch_test', model: 'test' };
  await assert.rejects(
    pollObjectBatch(
      '2026-11-21',
      'test-key',
      batch,
      async () => new Response('', { status: 503 })
    ),
    (error: unknown) =>
      error instanceof Error && !(error instanceof ObjectBatchRejected)
  );
  await assert.rejects(
    pollObjectBatch('2026-11-21', 'test-key', batch, async () =>
      Response.json({ status: 'failed' })
    ),
    ObjectBatchRejected
  );
});

void test('bundled AI objects match exact dates and never substitute another day', () => {
  const day = bundledObject('2026-11-14');
  assert.equal(day?.date, '2026-11-14');
  assert.ok(day?.model.includes('/'));
  assert.equal(day?.design.choices?.length, 6);
  assert.equal(bundledObject('2099-12-31'), undefined);
});
