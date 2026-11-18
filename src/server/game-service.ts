import { randomUUID } from 'node:crypto';
import {
  MAX_GUESSES,
  STARTING_CREDITS,
  TOOL_COST,
  WRONG_GUESS_PENALTY,
} from '../shared/api.ts';
import type {
  ExperimentInput,
  GameMode,
  GameState,
  Reveal,
  Run,
} from '../shared/api.ts';
import { createPuzzle } from './puzzle-factory.ts';
import { observe, replay, validateExperiment } from './game/engine.ts';
import type { Actor, Puzzle, Store, Update } from './storage.ts';

export class GameError extends Error {
  readonly status: 400 | 403 | 404 | 409 | 429 | 503;
  state?: GameState;
  constructor(
    message: string,
    status: 400 | 403 | 404 | 409 | 429 | 503 = 400
  ) {
    super(message);
    this.status = status;
  }
}
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const utcDate = (now = new Date()) => now.toISOString().slice(0, 10);
const previousDate = (date: string) =>
  utcDate(new Date(new Date(`${date}T00:00:00Z`).getTime() - 86400000));
export function currentStreak(wins: string[], today: string) {
  const won = new Set(wins);
  let day = won.has(today) ? today : previousDate(today);
  let streak = 0;
  while (won.has(day)) {
    streak++;
    day = previousDate(day);
  }
  return streak;
}
const runKey = (actor: Actor, id: string) => `specimen:run:${actor.id}:${id}`;
const profileKey = (actor: Actor, edition = 'v1') =>
  `specimen:profile:${edition === 'v1' ? '' : `${edition}:`}${actor.id}`;
function parseEnvelope(value: unknown) {
  if (
    !record(value) ||
    typeof value.runId !== 'string' ||
    value.runId.length > 100 ||
    typeof value.actionId !== 'string' ||
    !/^[\w-]{8,80}$/.test(value.actionId) ||
    typeof value.revision !== 'number' ||
    !Number.isInteger(value.revision) ||
    value.revision < 0
  ) {
    throw new GameError('Invalid action. Reload the specimen and try again.');
  }
  return {
    value,
    runId: value.runId,
    actionId: value.actionId,
    revision: value.revision,
  };
}
function reveal(puzzle: Puzzle, run: Run): Reveal {
  return {
    targetId: puzzle.target.id,
    replays: run.evidence
      .filter((e) => e.observation.tool !== 'scan')
      .map((e) => ({
        evidenceId: e.id,
        frames: replay(puzzle.target, e.observation.input),
      })),
  };
}

export class GameService {
  readonly store: Store;
  readonly today: () => string;
  readonly makePuzzle: (
    date: string,
    practiceIndex?: number
  ) => Puzzle | Promise<Puzzle>;
  readonly edition: string;
  constructor(
    store: Store,
    today = () => utcDate(),
    makePuzzle: (
      date: string,
      practiceIndex?: number
    ) => Puzzle | Promise<Puzzle> = createPuzzle,
    edition = 'v1'
  ) {
    this.store = store;
    this.today = today;
    this.makePuzzle = makePuzzle;
    this.edition = edition;
  }

  async init(
    actor: Actor,
    mode: GameMode,
    practiceIndex = 0,
    pinnedDate?: string
  ): Promise<GameState> {
    const date =
      mode === 'daily' && pinnedDate && /^\d{4}-\d{2}-\d{2}$/.test(pinnedDate)
        ? pinnedDate
        : this.today();
    if (
      mode === 'practice' &&
      (!Number.isInteger(practiceIndex) ||
        practiceIndex < 0 ||
        practiceIndex > 2)
    )
      throw new GameError('Choose one of the three practice specimens.');
    const puzzleKey = `specimen:puzzle:${this.edition}:${date}:${mode === 'practice' ? practiceIndex : 'daily'}`;
    const puzzle = await this.store.ensurePuzzle(puzzleKey, () =>
      this.makePuzzle(date, mode === 'practice' ? practiceIndex : undefined)
    );
    const id = `${this.edition === 'v1' ? '' : `${this.edition}-`}${date}-${mode}-${mode === 'practice' ? practiceIndex : 0}`;
    const updated = await this.store.update(
      runKey(actor, id),
      profileKey(actor, this.edition),
      (existing, profile) => {
        // Preserve old progress while returning power previously spent on guesses.
        if (existing && (existing.rulesVersion ?? 0) < 2) {
          existing.run.credits = Math.max(
            0,
            STARTING_CREDITS -
              existing.run.evidence.reduce(
                (total, entry) => total + entry.cost,
                0
              )
          );
          existing.run.score =
            existing.run.status === 'lost' || existing.run.status === 'revealed'
              ? 0
              : Math.max(
                  0,
                  1000 -
                    50 * (STARTING_CREDITS - existing.run.credits) -
                    WRONG_GUESS_PENALTY * existing.run.wrongGuesses
                );
          existing.rulesVersion = 2;
        }
        if (existing && existing.rulesVersion !== 3) {
          existing.run.phase =
            existing.run.guesses.length > 0 || existing.run.status !== 'playing'
              ? 'guessing'
              : 'collecting';
          existing.run.revision++;
          existing.rulesVersion = 3;
        }
        if (existing?.run.status === 'playing' && date !== this.today())
          existing.run.ranked = false;
        const ranking =
          existing?.run.status === 'won' && existing.run.ranked
            ? {
                date: this.edition === 'v1' ? date : `${this.edition}:${date}`,
                userId: actor.id,
                username: actor.username,
                score: existing.run.score,
                experiments: existing.run.evidence.length,
              }
            : undefined;
        return {
          stored: existing ?? {
            rulesVersion: 3,
            puzzleKey,
            actions: {},
            run: {
              id,
              mode,
              ranked:
                actor.authenticated &&
                actor.environment === 'reddit' &&
                mode === 'daily' &&
                date === this.today(),
              revision: 0,
              credits: STARTING_CREDITS,
              score: 1000,
              wrongGuesses: 0,
              guesses: [],
              status: 'playing',
              phase: 'collecting',
              evidence: [],
            },
          },
          profile,
          ...(ranking ? { ranking } : {}),
        };
      }
    );
    return this.state(actor, puzzle, updated);
  }

  async mutate(
    actor: Actor,
    kind: 'action' | 'guess' | 'reveal' | 'reset' | 'commit',
    body: unknown
  ): Promise<GameState> {
    const request = parseEnvelope(body);
    const stored = await this.store.getRun(runKey(actor, request.runId));
    if (!stored)
      throw new GameError(
        'This session was not found. Reopen the specimen.',
        404
      );
    if (!stored.puzzleKey.startsWith(`specimen:puzzle:${this.edition}:`))
      throw new GameError(
        'A new specimen edition is ready. Reload the game.',
        409
      );
    const puzzle = await this.store.getPuzzle(stored.puzzleKey);
    if (!puzzle)
      throw new GameError('This specimen is unavailable. Please reload.', 404);
    let experiment: ExperimentInput | undefined;
    if (kind === 'action') {
      try {
        experiment = validateExperiment(request.value.experiment);
      } catch {
        throw new GameError('The experiment settings are invalid.');
      }
      if (!puzzle.public.tools.includes(experiment.tool))
        throw new GameError(
          'That instrument is not available for this specimen.'
        );
    }
    const candidateId = request.value.candidateId;
    if (
      kind === 'guess' &&
      (typeof candidateId !== 'string' ||
        !puzzle.public.candidates.some((c) => c.id === candidateId))
    )
      throw new GameError('Choose one of the displayed blueprints.');
    const fingerprint = JSON.stringify({
      kind,
      experiment,
      candidateId: kind === 'guess' ? candidateId : undefined,
    });
    try {
      const updated = await this.store.update(
        runKey(actor, request.runId),
        profileKey(actor, this.edition),
        (existing, profile) => {
          if (!existing)
            throw new GameError('This session was not found.', 404);
          const recorded = existing.actions[request.actionId];
          if (recorded) {
            if (recorded !== fingerprint)
              throw new GameError(
                'An action identifier was reused for a different action.',
                409
              );
            return { stored: existing, profile };
          }
          if (existing.run.revision !== request.revision)
            throw new GameError(
              'The specimen changed in another window. Your latest progress has been restored.',
              409
            );
          if (kind === 'reset') {
            return {
              stored: {
                puzzleKey: existing.puzzleKey,
                rulesVersion: 3,
                actions: {
                  ...existing.actions,
                  [request.actionId]: fingerprint,
                },
                run: {
                  id: existing.run.id,
                  mode: existing.run.mode,
                  ranked: false,
                  revision: existing.run.revision + 1,
                  credits: STARTING_CREDITS,
                  score: 1000,
                  wrongGuesses: 0,
                  guesses: [],
                  status: 'playing',
                  phase: 'collecting',
                  evidence: [],
                },
              },
              profile,
            };
          }
          if (existing.run.status !== 'playing')
            throw new GameError('This specimen is already complete.', 409);
          const next = structuredClone(existing);
          const run = next.run;
          if (puzzle.public.date !== this.today()) run.ranked = false;
          if (kind === 'action' && experiment) {
            if (run.phase === 'guessing')
              throw new GameError(
                'Your maps are locked. Choose a blueprint.',
                409
              );
            const cost = TOOL_COST[experiment.tool];
            if (run.credits < cost)
              throw new GameError('Not enough power. Choose a blueprint.');
            if (
              experiment.tool !== 'scan' &&
              !run.evidence.some((e) => e.observation.tool === 'scan') &&
              run.credits - cost < TOOL_COST.scan
            )
              throw new GameError('Save 2 power for your first scan.');
            run.evidence.push({
              id: randomUUID(),
              cost,
              observation: observe(puzzle.target, experiment),
            });
            run.credits -= cost;
          } else if (kind === 'commit') {
            if (run.phase === 'guessing')
              throw new GameError('Your maps are already locked.', 409);
            if (!run.evidence.some((e) => e.observation.tool === 'scan'))
              throw new GameError('Print a scan before you start guessing.');
            run.phase = 'guessing';
          } else if (kind === 'guess' && typeof candidateId === 'string') {
            if (run.phase !== 'guessing')
              throw new GameError(
                'Finish your scans and lock in your maps first.'
              );
            if (run.guesses.includes(candidateId))
              throw new GameError('You already ruled out that blueprint.');
            run.guesses.push(candidateId);
            if (candidateId === puzzle.target.id) run.status = 'won';
            else {
              run.wrongGuesses++;
              if (run.wrongGuesses >= MAX_GUESSES) run.status = 'lost';
            }
          } else if (kind === 'reveal') {
            run.status = 'revealed';
            run.ranked = false;
          }
          run.score =
            run.status === 'lost' || run.status === 'revealed'
              ? 0
              : Math.max(
                  0,
                  1000 -
                    50 * (STARTING_CREDITS - run.credits) -
                    WRONG_GUESS_PENALTY * run.wrongGuesses
                );
          run.revision++;
          next.actions[request.actionId] = fingerprint;
          if (run.status !== 'playing') run.reveal = reveal(puzzle, run);
          const result: Update = { stored: next, profile };
          if (run.status === 'won' && run.ranked) {
            result.profile = {
              wins: [...new Set([...profile.wins, puzzle.public.date])]
                .sort()
                .slice(-400),
            };
            result.ranking = {
              date:
                this.edition === 'v1'
                  ? puzzle.public.date
                  : `${this.edition}:${puzzle.public.date}`,
              userId: actor.id,
              username: actor.username,
              score: run.score,
              experiments: run.evidence.length,
            };
          }
          return result;
        }
      );
      return this.state(actor, puzzle, updated);
    } catch (error) {
      if (error instanceof GameError && error.status === 409) {
        const current = await this.store.update(
          runKey(actor, request.runId),
          profileKey(actor, this.edition),
          (existing, profile) => {
            if (!existing) throw new GameError('Session unavailable.', 404);
            return { stored: existing, profile };
          }
        );
        error.state = await this.state(actor, puzzle, current);
      }
      throw error;
    }
  }

  private async state(
    actor: Actor,
    puzzle: Puzzle,
    update: Update
  ): Promise<GameState> {
    return {
      puzzle: puzzle.public,
      run: update.stored.run,
      username: actor.username,
      environment: actor.environment,
      leaderboard: await this.store.leaderboard(
        this.edition === 'v1'
          ? puzzle.public.date
          : `${this.edition}:${puzzle.public.date}`
      ),
      streak: currentStreak(update.profile.wins, this.today()),
    };
  }
}
