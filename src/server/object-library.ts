import { context, reddit, redis, settings } from '@devvit/web/server';
import { GameError, GameService, utcDate } from './game-service.ts';
import { RedisStore } from './redis-store.ts';
import { createObjectPuzzle, parseDailyObject } from './game/daily-objects.ts';
import { OBJECT_MODEL } from './game/openrouter.ts';
import {
  startObjectBatch,
  pollObjectBatch,
  parseObjectBatch,
} from './game/object-batch.ts';
import { prepareObjectJob } from './game/generation-job.ts';
import { bundledObject, bundledObjectBatch } from './game/bundled-objects.ts';
import type { DailyObject } from '../shared/objects.ts';

export const OBJECT_HUB = 'specimen_lab_dev';
const pageName = (date: string) => `specimen/objects-v2/${date}`;
const readyKey = (date: string) => `specimen:object-design:v2:${date}`;

async function readPublished(date: string): Promise<DailyObject | undefined> {
  try {
    const page = await reddit.getWikiPage(OBJECT_HUB, pageName(date));
    return parseDailyObject(JSON.parse(page.content), date);
  } catch (error) {
    // A network failure or corrupt existing record must never silently reroll a day.
    if (
      error instanceof Error &&
      /404|PAGE_NOT_FOUND|NOT_FOUND|does not exist/i.test(error.message)
    )
      return undefined;
    throw error;
  }
}

export async function prepareDailyObject(date: string) {
  if (context.subredditName?.toLowerCase() !== OBJECT_HUB) return;
  if ((await settings.get<string>('daily-objects-enabled')) !== 'on') return;
  const key = await settings.get<string>('openrouter-api-key');
  if (!key)
    throw new Error('Set the OpenRouter secret before enabling daily objects.');
  const model = (await settings.get<string>('object-ai-model')) || OBJECT_MODEL;
  const lock = `${readyKey(date)}:lock`;
  return prepareObjectJob(
    date,
    {
      published: () => readPublished(date),
      claim: async () =>
        Boolean(
          await redis.set(lock, '1', {
            nx: true,
            expiration: new Date(Date.now() + 120000),
          })
        ),
      release: () => redis.del(lock),
      saved: async () => {
        const saved = await redis.get(readyKey(date));
        if (saved) return saved;
        const bundled = bundledObject(date);
        return bundled ? JSON.stringify(bundled) : undefined;
      },
      pending: async () => {
        const pending = await redis.get(`${readyKey(date)}:batch`);
        if (!pending) return bundledObjectBatch(date);
        return pending === 'null'
          ? undefined
          : parseObjectBatch(JSON.parse(pending));
      },
      savePending: async (batch) => {
        await redis.set(`${readyKey(date)}:batch`, JSON.stringify(batch));
      },
      clearPending: async () => {
        // A tombstone also prevents reimporting a completed/rejected bundled job.
        await redis.set(`${readyKey(date)}:batch`, 'null');
      },
      attempt: () => redis.incrBy(`${readyKey(date)}:attempts`, 1),
      refundAttempt: async () => {
        await redis.incrBy(`${readyKey(date)}:attempts`, -1);
      },
      saveOnce: async (value) => {
        await redis.set(readyKey(date), value, { nx: true });
      },
      publish: async (content) => {
        await reddit.createWikiPage({
          subredditName: OBJECT_HUB,
          page: pageName(date),
          content,
          reason: `Specimen object for ${date}`,
        });
        await reddit.updateWikiPageSettings({
          subredditName: OBJECT_HUB,
          page: pageName(date),
          listed: false,
          permLevel: 1,
        });
      },
    },
    {
      start: (attempt) => startObjectBatch(date, key, model, attempt),
      poll: (batch) => pollObjectBatch(date, key, batch),
    }
  );
}

export async function prepareUpcomingObject() {
  // Keep a week ready so slow background batches never block a player's request.
  if (
    context.subredditName?.toLowerCase() !== OBJECT_HUB ||
    (await settings.get<string>('daily-objects-enabled')) !== 'on'
  )
    return;
  const today = utcDate();
  for (let offset = 0; offset <= 7; offset++) {
    const date = utcDate(new Date(Date.parse(today) + offset * 86400000));
    if (!(await readPublished(date))) return prepareDailyObject(date);
  }
}

export async function loadObjectPuzzle(date: string, practiceIndex?: number) {
  // Practice uses the same frozen object with a separate, unranked session.
  const day = date;
  const published = bundledObject(day) ?? (await readPublished(day));
  if (!published)
    throw new GameError(
      'This object is still being prepared. Try again soon.',
      503
    );
  const seed = await settings.get<string>('daily-seed-secret');
  if (!seed) throw new GameError('Daily objects are not configured yet.', 503);
  return createObjectPuzzle(
    published,
    practiceIndex === undefined ? seed : `${seed}:practice:${practiceIndex}`
  );
}

const legacyService = new GameService(new RedisStore());
const objectService = new GameService(
  new RedisStore(),
  utcDate,
  loadObjectPuzzle,
  'objects-v2'
);
export async function activeGameService() {
  return (await settings.get<string>('daily-objects-enabled')) === 'on'
    ? objectService
    : legacyService;
}
