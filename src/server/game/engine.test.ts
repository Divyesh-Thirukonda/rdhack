import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Blueprint, ExperimentInput, MagnetInput, Observation, Vec3 } from '../../shared/api.ts';
import { TOOL_COST } from '../../shared/api.ts';
import { dot, isInsideSpecimen, isInsideTrack, magnitude, normalize, scanBasis, scanPoint, subtract, trackSegments } from '../../shared/geometry.ts';
import { getPuzzle } from './content.ts';
import { observe, replay, scan, validateExperiment } from './engine.ts';

function signature(observation: Observation): string { return JSON.stringify(observation); }
function aim(vector: Vec3): { yaw: number; pitch: number } {
  const direction = normalize(vector);
  return { yaw: Math.atan2(direction[0], direction[2]) * 180 / Math.PI, pitch: Math.asin(direction[1]) * 180 / Math.PI };
}
function tiltBank(candidate: Blueprint): ExperimentInput[] {
  const hub = candidate.nodes.find(node => node.id === 'hub');
  assert.ok(hub);
  return candidate.nodes.filter(node => node.id.startsWith('elbow-')).map(node => ({ tool: 'tilt', ...aim(subtract(node.position, hub.position)) }));
}
function magnetBank(): ExperimentInput[] {
  const faces: MagnetInput['face'][] = ['x+', 'x-', 'y+', 'y-', 'z+'];
  return faces.flatMap(face => [-0.8, 0, 0.8].flatMap(u => [-0.8, 0, 0.8].map(v => ({ tool: 'magnet', face, u, v }))));
}

/** Builds a decision tree from observable, quantized results, not hidden state. */
function worstCost(signatures: string[][], inputs: ExperimentInput[], candidates: number[]): number {
  if (candidates.length <= 1) return 0;
  let bestGroups: number[][] | undefined;
  let bestInput: ExperimentInput | undefined;
  let bestLargest = candidates.length;
  for (let measurement = 0; measurement < inputs.length; measurement++) {
    const groups = new Map<string, number[]>();
    for (const candidate of candidates) {
      const result = signatures[candidate]?.[measurement];
      assert.notEqual(result, undefined);
      const key = result ?? '';
      groups.set(key, [...(groups.get(key) ?? []), candidate]);
    }
    const parts = [...groups.values()];
    const largest = Math.max(...parts.map(group => group.length));
    if (largest < bestLargest) { bestLargest = largest; bestGroups = parts; bestInput = inputs[measurement]; }
  }
  if (!bestGroups || !bestInput) return Infinity;
  return TOOL_COST[bestInput.tool] + Math.max(...bestGroups.map(group => worstCost(signatures, inputs, group)));
}

void test('scan planes stay orthonormal, including polar orientations', () => {
  for (const yaw of [-180, -47, 0, 53, 359]) for (const pitch of [-90, -23, 0, 90]) {
    const basis = scanBasis({ tool: 'scan', yaw, pitch, offset: 0.37 });
    for (const vector of [basis.normal, basis.u, basis.v]) assert.ok(Math.abs(magnitude(vector) - 1) < 1e-10);
    assert.ok(Math.abs(dot(basis.normal, basis.u)) < 1e-10);
    assert.ok(Math.abs(dot(basis.normal, basis.v)) < 1e-10);
    assert.ok(Math.abs(dot(basis.u, basis.v)) < 1e-10);
    assert.ok(Math.abs(dot(scanPoint(basis, 0.2, -0.7), basis.normal) - 0.37) < 1e-10);
  }
});

void test('validation rejects malformed, non-finite, and out-of-bounds measurements', () => {
  for (const invalid of [null, [], {}, { tool: 'xray' }, { tool: 'scan', yaw: NaN, pitch: 0, offset: 0 }, { tool: 'scan', yaw: 0, pitch: 91, offset: 0 }, { tool: 'tilt', yaw: 999, pitch: 0 }, { tool: 'magnet', face: 'front', u: 0, v: 0 }, { tool: 'magnet', face: 'z+', u: Infinity, v: 0 }, { tool: 'scan', yaw: 0, pitch: 0, offset: 2 }]) {
    assert.throws(() => validateExperiment(invalid));
  }
  assert.deepEqual(validateExperiment({ tool: 'tilt', yaw: 359, pitch: -90, targetId: 'ignore' }), { tool: 'tilt', yaw: 359, pitch: -90 });
});

void test('captures are immutable, deterministic observations with no hidden position data', () => {
  const { target } = getPuzzle('2026-11-14');
  const before = JSON.stringify(target);
  for (const input of [{ tool: 'scan', yaw: 47, pitch: -22, offset: 0.3 }, { tool: 'tilt', yaw: 45, pitch: -20 }, { tool: 'magnet', face: 'z+', u: 0.8, v: -0.8 }]) {
    const validated = validateExperiment(input);
    const first = observe(target, validated);
    assert.deepEqual(first, observe(target, validated));
    assert.equal('position' in first, false);
    assert.equal('frames' in first, false);
    if (first.tool === 'scan') {
      assert.equal(first.pixels.length, 96 * 96);
      assert.ok(first.pixels.every(pixel => Number.isInteger(pixel) && pixel >= 0 && pixel <= 3));
      assert.ok(first.pixels.includes(0));
      assert.ok(first.pixels.includes(1));
      assert.ok(first.pixels.includes(3));
    } else {
      for (const impact of first.impacts) {
        assert.ok(impact.time >= 0 && impact.time <= 2);
        assert.ok(Math.abs(impact.time * 10 - Math.round(impact.time * 10)) < 1e-8);
        assert.ok(impact.intensity >= 1 && impact.intensity <= 3);
      }
      if (first.tool === 'magnet') {
        assert.equal(first.pull.length, 20);
        assert.ok(first.pull.every(value => Number.isInteger(value) && value >= 0 && value <= 4));
      }
    }
  }
  assert.equal(JSON.stringify(target), before);
});

void test('bead replay resets home and remains constrained to the actual track', () => {
  const { target } = getPuzzle('2026-11-15');
  const home = target.nodes.find(node => node.id === target.home);
  assert.ok(home);
  const segments = trackSegments(target);
  for (const input of [...tiltBank(target), ...magnetBank()]) {
    const frames = replay(target, input);
    assert.equal(frames.length, 61);
    assert.deepEqual(frames[0]?.position, home.position);
    assert.equal(frames.at(-1)?.time, 2);
    assert.deepEqual(frames, replay(target, input));
    for (const frame of frames) {
      assert.ok(frame.position.every(Number.isFinite));
      assert.ok(isInsideSpecimen(frame.position));
      assert.ok(isInsideTrack(frame.position, segments));
    }
  }
});

void test('all 30 authored daily cases have ambiguous openings and a bounded mechanical solution', () => {
  const geometryVariants = new Set<string>();
  for (let index = 0; index < 30; index++) {
    const date = new Date(Date.UTC(2026, 10, 14 + index)).toISOString().slice(0, 10);
    const { public: puzzle, target } = getPuzzle(date);
    assert.equal(puzzle.candidates.length, 6);
    assert.ok(puzzle.candidates.some(candidate => candidate.id === target.id));
    assert.deepEqual(getPuzzle(date), getPuzzle(date));
    geometryVariants.add(JSON.stringify(target.nodes.map(node => node.position)));
    const matches = puzzle.candidates.filter(candidate => JSON.stringify(scan(candidate, puzzle.opening.input).pixels) === JSON.stringify(puzzle.opening.pixels));
    assert.equal(matches.length, 6, `${date}: free opening leaked a candidate`);
    const first = puzzle.candidates[0];
    assert.ok(first);
    const inputs = puzzle.tools.includes('tilt') ? tiltBank(first) : magnetBank();
    const observations = puzzle.candidates.map(candidate => inputs.map(input => signature(observe(candidate, input))));
    const cost = worstCost(observations, inputs, puzzle.candidates.map((_, candidate) => candidate));
    assert.ok(cost <= 12, `${date}: candidates cannot be distinguished within budget (cost=${cost})`);
    for (const candidate of puzzle.candidates) for (const node of candidate.nodes) assert.ok(isInsideSpecimen(node.position));
  }
  assert.equal(geometryVariants.size, 30);
});

void test('three practice cases are stable across dates and invalid cases fail clearly', () => {
  for (let index = 0; index < 3; index++) {
    assert.deepEqual(getPuzzle('2026-11-14', index).target, getPuzzle('2026-12-02', index).target);
    assert.equal(getPuzzle('2026-11-14', index).public.difficulty, 'TRAINING');
  }
  assert.throws(() => getPuzzle('2026-02-30'));
  assert.throws(() => getPuzzle('bad'));
  assert.throws(() => getPuzzle('2026-11-14', -1));
  assert.throws(() => getPuzzle('2026-11-14', 3));
});
