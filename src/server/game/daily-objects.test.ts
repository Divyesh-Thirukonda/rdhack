import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dailyPlan,
  createObjectPuzzle,
  parseDailyObject,
  validateSolvable,
} from './daily-objects.ts';
import { generateObject } from './openrouter.ts';
import { compileObject, parseObjectDesign } from '../../shared/objects.ts';
import { objectFixture } from './object-fixture.ts';
import { scan } from './engine.ts';
import { GameService } from '../game-service.ts';
import { MemoryStore } from '../storage.ts';

const secret = 'test-only-secret-at-least-thirty-two-characters';
const daily = {
  version: 1,
  ...dailyPlan('2026-11-14'),
  model: 'test-fixture',
  design: objectFixture(),
} satisfies import('../../shared/objects.ts').DailyObject;

void test('UTC day plans repeat exactly and neighboring days have different subjects', () => {
  assert.deepEqual(dailyPlan('2026-11-14'), dailyPlan('2026-11-14'));
  let previous = '';
  for (let i = 0; i < 730; i++) {
    const date = new Date(Date.parse('2026-11-14') + i * 86400000)
      .toISOString()
      .slice(0, 10);
    const plan = dailyPlan(date);
    assert.notEqual(plan.subject, previous);
    previous = plan.subject;
  }
  assert.throws(() => dailyPlan('2026-02-30'));
});

void test('solid geometry includes real holes and honors rotation and scale', () => {
  const ring = {
    shape: 'torus',
    position: [0.2, 0, 0],
    rotation: [90, 0, 0],
    scale: [0.5, 0.5, 0.2],
    color: '#ffffff',
    profile: [],
  } satisfies import('../../shared/objects.ts').ObjectPart;
  const contains = compileObject({ parts: [ring] });
  assert.equal(contains([0.2, 0, 0]), false);
  assert.equal(contains([0.56, 0, 0]), true);
  assert.equal(contains([0.2, 0.36, 0]), false);
  assert.equal(contains([0.2, 0, 0.36]), true);
});

void test('daily object freezes one answer across installations and produces distinguishable real cuts', () => {
  const design = parseObjectDesign(daily.design);
  validateSolvable(design);
  const a = createObjectPuzzle(daily, secret),
    b = createObjectPuzzle(structuredClone(daily), secret);
  assert.deepEqual(a, b);
  assert.equal(a.public.candidates.length, 6);
  assert.deepEqual(a.public.tools, ['scan']);
  assert.equal(a.public.opening.subject, 'object');
  assert.equal(JSON.stringify(a.public).includes('targetId'), false);
  assert.equal(JSON.stringify(a.public).includes(secret), false);
  const cut = {
    tool: 'scan',
    yaw: 35,
    pitch: 25,
    offset: 0.12,
  } satisfies import('../../shared/api.ts').ScanInput;
  assert.deepEqual(scan(a.target, cut), scan(b.target, cut));
  assert.ok(scan(a.target, cut).pixels.includes(1));
  assert.throws(() => parseDailyObject(daily, '2026-11-15'));
});

void test('OpenRouter receives a date seed and structured schema; unfinished output is rejected', async () => {
  let calls = 0;
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.seed, daily.seed);
    assert.equal(body.response_format.type, 'json_schema');
    assert.equal(body.response_format.json_schema.strict, true);
    calls++;
    return Response.json({
      choices: [
        {
          finish_reason: calls === 1 ? 'stop' : 'length',
          message: { content: JSON.stringify(daily.design) },
        },
      ],
    });
  };
  const result = await generateObject(
    daily.date,
    'test-api-key',
    'test-model',
    request
  );
  assert.deepEqual(result.design, daily.design);
  await assert.rejects(
    generateObject(daily.date, 'test-api-key', 'test-model', request),
    /did not finish/
  );
  const malformed = structuredClone(daily.design);
  malformed.parts[0]!.scale[0] = -1;
  assert.throws(() => parseObjectDesign(malformed));
});

void test('object edition keeps old runs and does not regenerate saved dates', async () => {
  const store = new MemoryStore();
  let generated = 0;
  const actor = {
    id: 'test-user',
    username: 'Test',
    authenticated: false,
    environment: 'local',
  } satisfies import('../storage.ts').Actor;
  const legacy = new GameService(store, () => daily.date);
  const old = await legacy.init(actor, 'daily');
  const fresh = new GameService(
    store,
    () => daily.date,
    async () => {
      generated++;
      return createObjectPuzzle(daily, secret);
    },
    'objects-v1'
  );
  const one = await fresh.init(actor, 'daily'),
    two = await fresh.init(actor, 'daily');
  assert.equal(generated, 1);
  assert.deepEqual(one, two);
  assert.notEqual(one.run.id, old.run.id);
  assert.deepEqual(await legacy.init(actor, 'daily'), old);
  await assert.rejects(
    fresh.mutate(actor, 'reveal', {
      runId: old.run.id,
      revision: old.run.revision,
      actionId: 'old-edition-test',
    }),
    /new specimen edition/
  );
});
