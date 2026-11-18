import { redis } from '@devvit/web/server';
import { GameError } from './game-service.ts';
import type { LeaderboardEntry } from '../shared/api.ts';
import type { Profile, Puzzle, Store, StoredRun, Update } from './storage.ts';

const expiry = () => new Date(Date.now() + 90 * 86400000);
export class RedisStore implements Store {
  async getPuzzle(key: string): Promise<Puzzle | undefined> {
    const raw = await redis.get(key);
    return raw ? JSON.parse(raw) : undefined;
  }
  async ensurePuzzle(key: string, create: () => Puzzle | Promise<Puzzle>) {
    const existing = await this.getPuzzle(key);
    if (existing) return existing;
    await redis.set(key, JSON.stringify(await create()), { nx: true });
    const puzzle = await this.getPuzzle(key);
    if (!puzzle) throw new Error('Puzzle storage unavailable.');
    return puzzle;
  }
  async getRun(key: string): Promise<StoredRun | undefined> {
    const raw = await redis.get(key);
    return raw ? JSON.parse(raw) : undefined;
  }
  async update(
    runKey: string,
    profileKey: string,
    change: (run: StoredRun | undefined, profile: Profile) => Update
  ): Promise<Update> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const transaction = await redis.watch(runKey, profileKey);
      let committed = false;
      try {
        const [runRaw, profileRaw] = await Promise.all([
          redis.get(runKey),
          redis.get(profileKey),
        ]);
        const current: StoredRun | undefined = runRaw
          ? JSON.parse(runRaw)
          : undefined;
        const profile: Profile = profileRaw
          ? JSON.parse(profileRaw)
          : { wins: [] };
        const updated = change(current, profile);
        await transaction.multi();
        await transaction.set(runKey, JSON.stringify(updated.stored), {
          expiration: expiry(),
        });
        await transaction.set(profileKey, JSON.stringify(updated.profile));
        if (updated.ranking) {
          const ranking = updated.ranking;
          await transaction.zAdd(`specimen:leaderboard:${ranking.date}`, {
            member: ranking.userId,
            score: ranking.score,
          });
          await transaction.hSet(`specimen:leaderboard-meta:${ranking.date}`, {
            [ranking.userId]: JSON.stringify({
              username: ranking.username,
              experiments: ranking.experiments,
            }),
          });
          await transaction.expire(
            `specimen:leaderboard:${ranking.date}`,
            90 * 86400
          );
          await transaction.expire(
            `specimen:leaderboard-meta:${ranking.date}`,
            90 * 86400
          );
        }
        const result = await transaction.exec();
        committed = result.length > 0;
        if (committed) return updated;
      } catch (error) {
        if (error instanceof GameError) throw error;
        if (attempt === 3) throw error;
      } finally {
        if (!committed) await transaction.discard().catch(() => undefined);
      }
    }
    throw new GameError('Another action is saving. Please try again.', 409);
  }
  async leaderboard(date: string): Promise<LeaderboardEntry[]> {
    const members = await redis.zRange(`specimen:leaderboard:${date}`, 0, 9, {
      by: 'rank',
      reverse: true,
    });
    return Promise.all(
      members.map(async (member, index) => {
        const raw = await redis.hGet(
          `specimen:leaderboard-meta:${date}`,
          member.member
        );
        const meta: { username: string; experiments: number } = raw
          ? JSON.parse(raw)
          : { username: 'Researcher', experiments: 0 };
        return {
          rank: index + 1,
          username: meta.username,
          score: member.score,
          experiments: meta.experiments,
        };
      })
    );
  }
}
