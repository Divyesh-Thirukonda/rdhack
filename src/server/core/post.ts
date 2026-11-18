import { reddit, redis, settings } from '@devvit/web/server';
import { utcDate } from '../game-service.ts';
import { createPuzzle } from '../puzzle-factory.ts';
import { RedisStore } from '../redis-store.ts';
import { loadObjectPuzzle } from '../object-library.ts';

// Shared by install, moderator menu and cron; all paths create the same daily challenge.
export async function ensureDailyPost(demo = false) {
  const date = utcDate();
  const key = `specimen:${demo ? 'demo-post-v2' : 'daily-post'}:${date}`;
  const existing = await redis.get(key);
  if (existing) return { id: existing };
  const lockKey = `${key}:creating`;
  const lock = await redis.set(lockKey, '1', {
    nx: true,
    expiration: new Date(Date.now() + 120000),
  });
  if (!lock) {
    const ready = await redis.get(key);
    if (ready) return { id: ready };
    throw new Error('The daily specimen is being prepared. Try again shortly.');
  }
  const objects =
    (await settings.get<string>('daily-objects-enabled')) === 'on';
  const puzzle = await new RedisStore().ensurePuzzle(
    `specimen:puzzle:${objects ? 'objects-v2' : 'v1'}:${date}:daily`,
    () => (objects ? loadObjectPuzzle(date) : createPuzzle(date))
  );
  const post = await reddit.submitCustomPost({
    title: demo
      ? 'whats-in-da-box? | Scan. Think. Guess.'
      : `whats-in-da-box? ${String(puzzle.public.number).padStart(3, '0')} · ${date}`,
    entry: 'default',
    postData: { date, puzzleId: puzzle.public.id },
    textFallback: {
      text: 'Scan. Analyze. Hypothesize. Find the hidden object. Play whats-in-da-box? in the Reddit app or on reddit.com.',
    },
  });
  // Write the pin immediately after creation so old posts always retain their own date.
  await redis.mSet({ [key]: post.id, [`specimen:post-date:${post.id}`]: date });
  await redis.del(lockKey);
  return { id: post.id };
}
