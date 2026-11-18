import test from 'node:test';
import assert from 'node:assert/strict';
import type { Blueprint } from '../../shared/api.ts';
import { parseObjectDesign } from '../../shared/objects.ts';
import { bundledObject } from './bundled-objects.ts';
import { objectCandidates, validateSolvable } from './daily-objects.ts';
import { chooseDecoys, scanSimilarity, validateCommonCuts } from './decoys.ts';

void test('all bundled boards have six named objects, deceptive common cuts, and distinguishable geometry', () => {
  for (let day = 14; day <= 22; day++) {
    const daily = bundledObject(`2026-11-${day}`);
    assert.ok(daily?.design.choices);
    const candidates = objectCandidates(daily.design);
    assert.equal(new Set(candidates.map((c) => c.name.toLowerCase())).size, 6);
    validateCommonCuts(candidates);
    validateSolvable(daily.design);
  }
});

void test('empty prints do not count as convincing decoys; separated shapes fail the ambiguity gate', () => {
  assert.equal(scanSimilarity(Array(40).fill(0), Array(40).fill(0)), 0);
  const pool: Blueprint[] = Array.from({ length: 7 }, (_, i) => ({
    id: String(i),
    name: `Object ${i}`,
    nodes: [],
    edges: [],
    home: '',
    object: {
      parts: [
        {
          shape: 'box',
          position: [0, i === 6 ? 0.8 : i * 0.008, 0],
          rotation: [0, 0, 0],
          scale: [0.3, 0.3, 0.3],
          color: '#ffffff',
          profile: [],
        },
      ],
    },
  }));
  assert.deepEqual(chooseDecoys(pool, 0), [0, 1, 2, 3, 4, 5]);
  assert.throws(
    () =>
      validateCommonCuts(pool.map((c) => ({ ...c, object: { parts: [] } }))),
    /three plausible/
  );
  assert.throws(() => chooseDecoys(pool, -1), /anchor/);
});

void test('independent choices validate every object and reject duplicate names', () => {
  const day = bundledObject('2026-11-14');
  assert.ok(day?.design.choices);
  const duplicate = structuredClone(day.design);
  assert.ok(duplicate.choices?.[1] && duplicate.choices[0]);
  duplicate.choices[1].name = duplicate.choices[0].name.toUpperCase();
  assert.throws(() => parseObjectDesign(duplicate), /names must differ/);
  const malformed = structuredClone(day.design);
  assert.ok(malformed.choices?.[3]?.parts[0]);
  malformed.choices[3].parts[0].scale[0] = -1;
  assert.throws(() => parseObjectDesign(malformed), /coordinates/);
});
