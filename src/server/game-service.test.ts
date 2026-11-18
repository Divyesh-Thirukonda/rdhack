import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameError, GameService, currentStreak } from './game-service.ts';
import { MemoryStore } from './storage.ts';
import type { GameState } from '../shared/api.ts';
import type { Actor } from './storage.ts';
import { getPuzzle } from './game/content.ts';
import { createGameApi } from './http-api.ts';

const day = '2026-11-14';
const actor: Actor = {
  id: 't2_player',
  username: 'Researcher',
  authenticated: true,
  environment: 'reddit',
};
function setup() {
  const store = new MemoryStore();
  return { store, service: new GameService(store, () => day, getPuzzle) };
}
const scan = { tool: 'scan', yaw: 0, pitch: 0, offset: 0 };

async function lockMaps(
  service: GameService,
  initial: GameState,
  user = actor
) {
  let state = initial;
  if (!state.run.evidence.some((e) => e.observation.tool === 'scan'))
    state = await service.mutate(user, 'action', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: `required-scan-${state.run.revision}`,
      experiment: scan,
    });
  return service.mutate(user, 'commit', {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: `lock-maps-${state.run.revision}`,
  });
}

void test('parallel identical experiment retries charge once and resume the stored run', async () => {
  const { service } = setup();
  const initial = await service.init(actor, 'daily');
  const request = {
    runId: initial.run.id,
    revision: 0,
    actionId: 'experiment-one',
    experiment: scan,
  };
  const [first, retried] = await Promise.all([
    service.mutate(actor, 'action', request),
    service.mutate(actor, 'action', request),
  ]);
  assert.equal(first.run.credits, 10);
  assert.equal(retried.run.credits, 10);
  assert.equal(retried.run.evidence.length, 1);
  assert.equal((await service.init(actor, 'daily')).run.revision, 1);
});

void test('stale concurrent actions and reused IDs cannot double charge', async () => {
  const { service } = setup();
  const initial = await service.init(actor, 'daily');
  await service.mutate(actor, 'action', {
    runId: initial.run.id,
    revision: 0,
    actionId: 'experiment-one',
    experiment: scan,
  });
  await assert.rejects(
    service.mutate(actor, 'action', {
      runId: initial.run.id,
      revision: 0,
      actionId: 'experiment-two',
      experiment: scan,
    }),
    (error: unknown) => {
      assert.ok(error instanceof GameError);
      assert.equal(error.status, 409);
      assert.equal(error.state?.run.credits, 10);
      return true;
    }
  );
  await assert.rejects(
    service.mutate(actor, 'action', {
      runId: initial.run.id,
      revision: 1,
      actionId: 'experiment-one',
      experiment: { ...scan, offset: 0.2 },
    }),
    /reused/
  );
  assert.equal((await service.init(actor, 'daily')).run.credits, 10);
});

void test('forged score and user fields are ignored, answer is not exposed before the solve', async () => {
  const { service } = setup();
  const initial = await service.init(actor, 'daily');
  assert.equal(initial.run.reveal, undefined);
  assert.equal(Object.hasOwn(initial.puzzle, 'target'), false);
  const action = await service.mutate(actor, 'action', {
    runId: initial.run.id,
    revision: 0,
    actionId: 'experiment-one',
    experiment: scan,
  });
  const locked = await lockMaps(service, action);
  const solved = await service.mutate(actor, 'guess', {
    runId: action.run.id,
    revision: locked.run.revision,
    actionId: 'identify-correct',
    candidateId: getPuzzle(day).target.id,
    score: 999999,
    userId: 't2_other',
  });
  assert.equal(solved.run.status, 'won');
  assert.equal(solved.run.score, 900);
  assert.equal(solved.streak, 1);
  assert.equal(solved.leaderboard[0]?.username, actor.username);
  assert.equal(solved.leaderboard[0]?.score, 900);
  assert.ok(solved.run.reveal);
  await assert.rejects(
    service.mutate({ ...actor, id: 't2_other' }, 'guess', {
      runId: initial.run.id,
      revision: 0,
      actionId: 'identify-stolen',
      candidateId: getPuzzle(day).target.id,
    }),
    /not found/
  );
});

void test('three distinct wrong guesses end the run and never rank', async () => {
  const { service } = setup();
  let state = await service.init(actor, 'daily');
  state = await lockMaps(service, state);
  const wrong = state.puzzle.candidates
    .filter((c) => c.id !== getPuzzle(day).target.id)
    .slice(0, 3);
  for (const [index, candidate] of wrong.entries())
    state = await service.mutate(actor, 'guess', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: `wrong-guess-${index}`,
      candidateId: candidate.id,
    });
  assert.equal(state.run.status, 'lost');
  assert.equal(state.run.score, 0);
  assert.equal(state.run.wrongGuesses, 3);
  assert.equal(state.leaderboard.length, 0);
  assert.ok(state.run.reveal);
  await assert.rejects(
    service.mutate(actor, 'guess', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: 'identify-too-late',
      candidateId: getPuzzle(day).target.id,
    }),
    /already complete/
  );
});

void test('insufficient credits do not spend or prevent a final correct guess', async () => {
  const { service } = setup();
  let state = await service.init(actor, 'daily');
  for (let index = 0; index < 6; index++)
    state = await service.mutate(actor, 'action', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: `spend-scan-${index}`,
      experiment: scan,
    });
  await assert.rejects(
    service.mutate(actor, 'action', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: 'spend-over-budget',
      experiment: scan,
    }),
    /Not enough/
  );
  state = await lockMaps(service, state);
  state = await service.mutate(actor, 'guess', {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'identify-final',
    candidateId: getPuzzle(day).target.id,
  });
  assert.equal(state.run.status, 'won');
  assert.equal(state.run.credits, 0);
  assert.equal(state.run.score, 400);
});

void test('practice, local, guest and reveal flows cannot enter ranked results', async () => {
  for (const kind of ['practice', 'local', 'guest', 'reveal']) {
    const { service } = setup();
    const user: Actor =
      kind === 'local'
        ? { ...actor, environment: 'local' }
        : kind === 'guest'
          ? { ...actor, authenticated: false }
          : actor;
    let state = await service.init(
      user,
      kind === 'practice' ? 'practice' : 'daily',
      0
    );
    if (kind !== 'reveal') state = await lockMaps(service, state, user);
    state = await service.mutate(user, kind === 'reveal' ? 'reveal' : 'guess', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: 'identify-unranked',
      candidateId: getPuzzle(day, kind === 'practice' ? 0 : undefined).target
        .id,
    });
    assert.equal(state.run.ranked, false);
    assert.equal(state.leaderboard.length, 0);
    assert.equal(state.streak, 0);
  }
});

void test('daily rollover isolates a new run and older posts keep their pinned puzzle', async () => {
  const store = new MemoryStore();
  let today = day;
  const service = new GameService(store, () => today, getPuzzle);
  const yesterday = await lockMaps(service, await service.init(actor, 'daily'));
  today = '2026-11-15';
  const next = await service.init(actor, 'daily');
  assert.notEqual(yesterday.run.id, next.run.id);
  assert.equal(
    (await service.init(actor, 'daily', 0, day)).puzzle.id,
    yesterday.puzzle.id
  );
  const finishedLate = await service.mutate(actor, 'guess', {
    runId: yesterday.run.id,
    revision: yesterday.run.revision,
    actionId: 'identify-after-midnight',
    candidateId: getPuzzle(day).target.id,
  });
  assert.equal(finishedLate.run.ranked, false);
  assert.equal(finishedLate.leaderboard.length, 0);
  assert.equal(currentStreak(['2026-11-13', '2026-11-14'], today), 2);
  assert.equal(currentStreak(['2026-11-13', '2026-11-14'], '2026-11-16'), 0);
});

void test('one persisted daily target is reused across players and reloads', async () => {
  const store = new MemoryStore();
  let creations = 0;
  const service = new GameService(
    store,
    () => day,
    (date, practice) => {
      creations++;
      return getPuzzle(date, practice);
    }
  );
  const first = await service.init(actor, 'daily');
  const second = await service.init({ ...actor, id: 't2_second' }, 'daily');
  await service.init(actor, 'daily');
  assert.equal(creations, 1);
  assert.deepEqual(first.puzzle, second.puzzle);
  assert.equal(store.puzzles.size, 1);
});

void test('HTTP endpoints reject invalid input and return stable error shapes', async () => {
  const { service } = setup();
  const app = createGameApi(service, () => actor);
  const response = await app.request('/init?mode=practice&practice=999');
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /three practice/);
  const malformed = await app.request('/guess', { method: 'POST', body: '{' });
  assert.equal(malformed.status, 400);
});

void test('guesses use their own limit and never spend experiment power', async () => {
  const { service, store } = setup();
  let state = await service.init(actor, 'daily');
  for (let i = 0; i < 5; i++)
    state = await service.mutate(actor, 'action', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: `power-scan-${i}`,
      experiment: scan,
    });
  state = await service.mutate(actor, 'action', {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'power-tilt-last',
    experiment: { tool: 'tilt', yaw: 90, pitch: 0 },
  });
  assert.equal(state.run.credits, 1);
  const wrong = state.puzzle.candidates.find(
    (c) => c.id !== getPuzzle(day).target.id
  );
  assert.ok(wrong);
  state = await lockMaps(service, state);
  const request = {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'one-power-wrong',
    candidateId: wrong.id,
  };
  state = await service.mutate(actor, 'guess', request);
  assert.equal(state.run.credits, 1);
  assert.equal(state.run.wrongGuesses, 1);
  assert.equal(state.run.score, 300);
  assert.equal((await service.mutate(actor, 'guess', request)).run.score, 300);
  state = await service.mutate(actor, 'guess', {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'one-power-correct',
    candidateId: getPuzzle(day).target.id,
  });
  assert.equal(state.run.status, 'won');
  assert.equal(state.run.credits, 1);
  assert.equal(state.run.score, 300);
  // An old solve could clamp the guess's power cost and keep an inflated score.
  const oldRun = store.runs.get(`specimen:run:${actor.id}:${state.run.id}`);
  const oldRank = store.rankings.get(`${day}:${actor.id}`);
  assert.ok(oldRun && oldRank);
  delete oldRun.rulesVersion;
  oldRun.run.credits = 0;
  oldRun.run.score = 400;
  oldRank.score = 400;
  const resumed = await service.init(actor, 'daily');
  assert.equal(resumed.run.score, 300);
  assert.equal(resumed.leaderboard[0]?.score, 300);
  assert.equal(resumed.run.credits, 1);
});

void test('reset clears only the current player run, is idempotent and cannot improve a ranked score', async () => {
  const { service } = setup();
  let state = await service.init(actor, 'daily');
  state = await service.mutate(actor, 'action', {
    runId: state.run.id,
    revision: 0,
    actionId: 'reset-first-scan',
    experiment: scan,
  });
  state = await lockMaps(service, state);
  state = await service.mutate(actor, 'guess', {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'reset-first-solve',
    candidateId: getPuzzle(day).target.id,
  });
  assert.equal(state.leaderboard[0]?.score, 900);
  const request = {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'reset-completed-run',
  };
  state = await service.mutate(actor, 'reset', request);
  assert.equal(state.run.credits, 12);
  assert.equal(state.run.wrongGuesses, 0);
  assert.equal(state.run.guesses.length, 0);
  assert.equal(state.run.evidence.length, 0);
  assert.equal(state.run.reveal, undefined);
  assert.equal(state.run.status, 'playing');
  assert.equal(state.run.phase, 'collecting');
  assert.equal(state.run.ranked, false);
  assert.equal(state.run.score, 1000);
  state = await service.mutate(actor, 'action', {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'reset-new-scan',
    experiment: scan,
  });
  assert.equal((await service.mutate(actor, 'reset', request)).run.credits, 10);
  await assert.rejects(
    service.mutate(actor, 'reset', {
      ...request,
      actionId: 'reset-stale-request',
    }),
    /another window/
  );
  await assert.rejects(
    service.mutate({ ...actor, id: 'another-player' }, 'reset', request),
    /not found/
  );
  state = await lockMaps(service, state);
  state = await service.mutate(actor, 'guess', {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'reset-new-solve',
    candidateId: getPuzzle(day).target.id,
  });
  assert.equal(state.run.ranked, false);
  assert.equal(state.leaderboard[0]?.score, 900);
  assert.equal((await service.init(actor, 'daily')).run.ranked, false);
});

void test('existing runs regain power spent on old guesses without losing evidence', async () => {
  const { service, store } = setup();
  let state = await service.init(actor, 'daily');
  const wrong = state.puzzle.candidates.find(
    (c) => c.id !== getPuzzle(day).target.id
  );
  assert.ok(wrong);
  state = await lockMaps(service, state);
  state = await service.mutate(actor, 'guess', {
    runId: state.run.id,
    revision: state.run.revision,
    actionId: 'legacy-wrong-guess',
    candidateId: wrong.id,
  });
  const key = `specimen:run:${actor.id}:${state.run.id}`;
  const legacy = store.runs.get(key);
  assert.ok(legacy);
  delete legacy.rulesVersion;
  legacy.run.credits = 9;
  const migrated = await service.init(actor, 'daily');
  assert.equal(migrated.run.credits, 10);
  assert.equal(migrated.run.wrongGuesses, 1);
  assert.equal(migrated.run.score, 750);
  assert.equal(migrated.run.revision, state.run.revision + 1);
  assert.equal(
    (await service.init(actor, 'daily')).run.revision,
    migrated.run.revision
  );
});

void test('a scan is required, then committing locks all tools across retries and reloads', async () => {
  const { service } = setup();
  let state = await service.init(actor, 'daily');
  const envelope = () => ({
    runId: state.run.id,
    revision: state.run.revision,
  });
  assert.equal(state.run.phase, 'collecting');
  await assert.rejects(
    service.mutate(actor, 'commit', {
      ...envelope(),
      actionId: 'empty-commit',
    }),
    /Print a scan/
  );
  await assert.rejects(
    service.mutate(actor, 'guess', {
      ...envelope(),
      actionId: 'early-guess',
      candidateId: getPuzzle(day).target.id,
    }),
    /lock in your maps/
  );
  state = await service.mutate(actor, 'action', {
    ...envelope(),
    actionId: 'before-lock-scan',
    experiment: scan,
  });
  const stale = {
    ...envelope(),
    actionId: 'race-with-lock',
    experiment: { ...scan, offset: 0.4 },
  };
  const commit = { ...envelope(), actionId: 'commit-maps-now' };
  state = await service.mutate(actor, 'commit', commit);
  assert.equal(state.run.phase, 'guessing');
  assert.equal(state.run.credits, 10);
  assert.equal(state.run.score, 900);
  assert.equal(state.run.guesses.length, 0);
  assert.equal(
    (await service.mutate(actor, 'commit', commit)).run.revision,
    state.run.revision
  );
  assert.equal((await service.init(actor, 'daily')).run.phase, 'guessing');
  await assert.rejects(
    service.mutate(actor, 'action', stale),
    /another window/
  );
  for (const tool of state.puzzle.tools) {
    const experiment =
      tool === 'scan'
        ? scan
        : tool === 'tilt'
          ? { tool, yaw: 90, pitch: 0 }
          : { tool, face: 'z+', u: 0, v: 0 };
    await assert.rejects(
      service.mutate(actor, 'action', {
        ...envelope(),
        actionId: `locked-tool-${tool}`,
        experiment,
      }),
      /maps are locked/
    );
  }
  state = await service.mutate(actor, 'guess', {
    ...envelope(),
    actionId: 'locked-correct-guess',
    candidateId: getPuzzle(day).target.id,
  });
  assert.equal(state.run.status, 'won');
  assert.equal(state.run.score, 900);
});

void test('other tools cannot spend the power needed for a required scan', async () => {
  const { service } = setup();
  let state = await service.init(actor, 'daily');
  for (let i = 0; i < 10; i++)
    state = await service.mutate(actor, 'action', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: `reserve-tilt-${i}`,
      experiment: { tool: 'tilt', yaw: i, pitch: 0 },
    });
  await assert.rejects(
    service.mutate(actor, 'action', {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: 'reserve-over-budget',
      experiment: { tool: 'tilt', yaw: 90, pitch: 0 },
    }),
    /Save 2 power/
  );
  state = await lockMaps(service, state);
  assert.equal(state.run.phase, 'guessing');
  assert.equal(state.run.credits, 0);
});

void test('phase migration preserves progress and keeps prior guesses locked', async () => {
  for (const alreadyGuessed of [false, true]) {
    const { service, store } = setup();
    const state = await service.init(actor, 'daily');
    const key = `specimen:run:${actor.id}:${state.run.id}`;
    const saved = store.runs.get(key);
    assert.ok(saved);
    // JSON models the old stored shape, which has no phase property.
    const { phase: omitted, ...oldRun } = saved.run;
    assert.equal(omitted, 'collecting');
    if (alreadyGuessed) oldRun.guesses.push('legacy-guess');
    store.runs.set(
      key,
      JSON.parse(JSON.stringify({ ...saved, rulesVersion: 2, run: oldRun }))
    );
    const resumed = await service.init(actor, 'daily');
    assert.equal(resumed.run.phase, alreadyGuessed ? 'guessing' : 'collecting');
    assert.equal(resumed.run.revision, 1);
    assert.equal((await service.init(actor, 'daily')).run.revision, 1);
    assert.equal(resumed.run.guesses.length, alreadyGuessed ? 1 : 0);
  }
});
