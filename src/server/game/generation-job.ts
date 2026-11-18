import type { DailyObject } from '../../shared/objects.ts';
import { parseDailyObject } from './daily-objects.ts';
import {
  ObjectBatchRejected,
  ObjectBatchNotSubmitted,
} from './object-batch.ts';
import type { ObjectBatch } from './object-batch.ts';

export type GenerationStore = {
  published(): Promise<DailyObject | undefined>;
  claim(): Promise<boolean>;
  release(): Promise<void>;
  saved(): Promise<string | undefined>;
  pending(): Promise<ObjectBatch | undefined>;
  savePending(batch: ObjectBatch): Promise<void>;
  clearPending(): Promise<void>;
  attempt(): Promise<number>;
  refundAttempt(): Promise<void>;
  saveOnce(value: string): Promise<void>;
  publish(value: string): Promise<void>;
};

export async function prepareObjectJob(
  date: string,
  store: GenerationStore,
  generate: {
    start(attempt: number): Promise<ObjectBatch>;
    poll(batch: ObjectBatch): Promise<DailyObject | undefined>;
  }
) {
  const published = await store.published();
  if (published) return published;
  if (!(await store.claim())) return undefined;
  try {
    // Recheck after obtaining the lock: another worker may just have published.
    const ready = await store.published();
    if (ready) return ready;
    let saved = await store.saved();
    if (!saved) {
      const pending = await store.pending();
      if (!pending) {
        const attempt = await store.attempt();
        if (attempt > 3)
          throw new Error(
            `Daily object ${date} reached its three-attempt limit.`
          );
        let batch;
        try {
          batch = await generate.start(attempt);
        } catch (error) {
          // A denied domain or rejected submit never starts a paid generation.
          // Keep retrying after approval instead of exhausting the date's budget.
          if (error instanceof ObjectBatchNotSubmitted)
            await store.refundAttempt();
          throw error;
        }
        await store.savePending(batch);
        return;
      }
      let generated;
      try {
        generated = await generate.poll(pending);
      } catch (error) {
        // Network errors keep the same batch. Only a terminal failure can retry.
        if (error instanceof ObjectBatchRejected) await store.clearPending();
        throw error;
      }
      if (!generated) return;
      const result = parseDailyObject(generated, date);
      await store.saveOnce(JSON.stringify(result));
      saved = await store.saved();
      await store.clearPending();
    }
    if (!saved) throw new Error('Daily object was not saved.');
    const result = parseDailyObject(JSON.parse(saved), date);
    await store.publish(saved);
    return result;
  } finally {
    await store.release();
  }
}
