import type {
  Blueprint,
  GameState,
  LeaderboardEntry,
  PuzzlePublic,
  Run,
} from '../shared/api.ts';

export type Puzzle = { public: PuzzlePublic; target: Blueprint };
export type StoredRun = {
  rulesVersion?: number;
  puzzleKey: string;
  run: Run;
  actions: Record<string, string>;
};
export type Profile = { wins: string[] };
export type Ranking = {
  date: string;
  userId: string;
  username: string;
  score: number;
  experiments: number;
};
export type Update = { stored: StoredRun; profile: Profile; ranking?: Ranking };
export type Store = {
  getPuzzle(key: string): Promise<Puzzle | undefined>;
  ensurePuzzle(
    key: string,
    create: () => Puzzle | Promise<Puzzle>
  ): Promise<Puzzle>;
  getRun(key: string): Promise<StoredRun | undefined>;
  update(
    runKey: string,
    profileKey: string,
    change: (run: StoredRun | undefined, profile: Profile) => Update
  ): Promise<Update>;
  leaderboard(date: string): Promise<LeaderboardEntry[]>;
};

export type Actor = {
  id: string;
  username: string;
  authenticated: boolean;
  environment: GameState['environment'];
};

// The preview and unit tests use this adapter; production exclusively uses RedisStore.
export class MemoryStore implements Store {
  readonly puzzles = new Map<string, Puzzle>();
  readonly runs = new Map<string, StoredRun>();
  readonly profiles = new Map<string, Profile>();
  readonly rankings = new Map<string, Ranking>();
  private queue: Promise<unknown> = Promise.resolve();

  async getPuzzle(key: string) {
    return structuredClone(this.puzzles.get(key));
  }
  async ensurePuzzle(key: string, create: () => Puzzle | Promise<Puzzle>) {
    if (!this.puzzles.has(key)) {
      const created = await create();
      if (!this.puzzles.has(key)) this.puzzles.set(key, created);
    }
    const puzzle = this.puzzles.get(key);
    if (!puzzle) throw new Error('Puzzle could not be created.');
    return structuredClone(puzzle);
  }
  async getRun(key: string) {
    return structuredClone(this.runs.get(key));
  }
  async update(
    runKey: string,
    profileKey: string,
    change: (run: StoredRun | undefined, profile: Profile) => Update
  ) {
    const job = this.queue.then(() => {
      const result = change(
        structuredClone(this.runs.get(runKey)),
        structuredClone(this.profiles.get(profileKey) ?? { wins: [] })
      );
      this.runs.set(runKey, structuredClone(result.stored));
      this.profiles.set(profileKey, structuredClone(result.profile));
      if (result.ranking)
        this.rankings.set(
          `${result.ranking.date}:${result.ranking.userId}`,
          result.ranking
        );
      return structuredClone(result);
    });
    this.queue = job.catch(() => undefined);
    return job;
  }
  async leaderboard(date: string) {
    return [...this.rankings.values()]
      .filter((entry) => entry.date === date)
      .sort((a, b) => b.score - a.score || a.userId.localeCompare(b.userId))
      .slice(0, 10)
      .map((entry, index) => ({
        rank: index + 1,
        username: entry.username,
        score: entry.score,
        experiments: entry.experiments,
      }));
  }
}
