import type { Blueprint, PuzzlePublic, TrackEdge, TrackNode, Vec3 } from '../../shared/api.ts';
import { add, normalize, scale } from '../../shared/geometry.ts';
import { scan } from './engine.ts';

type Configuration = { angle: number; spread: number; bend: number; reach: number; rise: number };
// Authored proportions, not arbitrary geometry: each family preserves a common
// opening, a stable home, and three independently interrogable terminal paths.
const CONFIGURATIONS: Configuration[] = [
  { angle: 0, spread: 1, bend: 0.10, reach: 1, rise: 1 },
  { angle: 25, spread: 0.94, bend: -0.12, reach: 0.96, rise: 1.06 },
  { angle: -30, spread: 1.04, bend: 0.16, reach: 0.92, rise: 0.94 },
  { angle: 60, spread: 0.9, bend: -0.16, reach: 1.02, rise: 1.02 },
  { angle: -65, spread: 0.96, bend: 0.08, reach: 1.04, rise: 0.9 },
  { angle: 95, spread: 1.02, bend: -0.1, reach: 0.94, rise: 1.08 },
  { angle: 135, spread: 0.92, bend: 0.14, reach: 1, rise: 0.96 },
  { angle: -120, spread: 1.06, bend: -0.08, reach: 0.9, rise: 1.04 },
  { angle: 170, spread: 0.98, bend: 0.18, reach: 0.96, rise: 0.92 },
  { angle: -155, spread: 0.88, bend: -0.14, reach: 1.06, rise: 1 },
  { angle: 12, spread: 1.04, bend: -0.18, reach: 0.98, rise: 0.96 },
  { angle: 42, spread: 0.9, bend: 0.12, reach: 1.04, rise: 1.04 },
  { angle: -48, spread: 0.96, bend: -0.06, reach: 1, rise: 0.9 },
  { angle: 78, spread: 1.06, bend: 0.2, reach: 0.9, rise: 1.06 },
  { angle: -82, spread: 0.92, bend: -0.2, reach: 1.02, rise: 0.98 },
  { angle: 112, spread: 1, bend: 0.06, reach: 0.94, rise: 1.02 },
  { angle: -108, spread: 0.94, bend: -0.14, reach: 1.06, rise: 0.94 },
  { angle: 148, spread: 1.02, bend: 0.16, reach: 0.92, rise: 1.08 },
  { angle: -142, spread: 0.88, bend: -0.08, reach: 1, rise: 1 },
  { angle: 178, spread: 0.98, bend: 0.1, reach: 0.98, rise: 0.92 },
  { angle: -18, spread: 0.9, bend: 0.18, reach: 1.04, rise: 1.04 },
  { angle: 33, spread: 1.06, bend: -0.16, reach: 0.9, rise: 0.98 },
  { angle: -55, spread: 1, bend: 0.08, reach: 0.96, rise: 1.06 },
  { angle: 72, spread: 0.94, bend: -0.12, reach: 1.02, rise: 0.92 },
  { angle: -93, spread: 1.04, bend: 0.14, reach: 0.94, rise: 1.02 },
  { angle: 122, spread: 0.88, bend: -0.18, reach: 1.06, rise: 0.96 },
  { angle: -128, spread: 0.98, bend: 0.06, reach: 1, rise: 1.08 },
  { angle: 158, spread: 0.92, bend: -0.1, reach: 0.98, rise: 0.9 },
  { angle: -168, spread: 1.02, bend: 0.2, reach: 0.92, rise: 1 },
  { angle: 5, spread: 0.96, bend: -0.2, reach: 1.04, rise: 1.04 },
];
const PATTERNS = [[0, 0, 1], [0, 1, 0], [1, 0, 0], [1, 1, 0], [1, 0, 1], [0, 1, 1]];
const DAY_MS = 86_400_000;
const EPOCH = Date.UTC(2026, 10, 14);

function hash(text: string): number {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  return value >>> 0;
}
function modulo(value: number, size: number): number { return (value % size + size) % size; }

function blueprint(configuration: Configuration, pattern: number[], id: string, name: string): Blueprint {
  const rotation = configuration.angle * Math.PI / 180;
  function rotate(point: Vec3): Vec3 {
    return [point[0] * Math.cos(rotation) - point[1] * Math.sin(rotation), point[0] * Math.sin(rotation) + point[1] * Math.cos(rotation), point[2]];
  }
  const hub: Vec3 = [0, 0, 0.14];
  const nodes: TrackNode[] = [{ id: 'home', position: [0, 0, -0.58] }, { id: 'hub', position: hub }];
  const edges: TrackEdge[] = [{ id: 'stem', from: 'home', to: 'hub', radius: 0.085 }];
  const vectors: Vec3[] = [[0.78, -0.48, 0.74], [-0.82, -0.38, 0.82], [0.07, 0.94, 0.66]];
  vectors.forEach((vector, arm) => {
    const first = normalize([vector[0] * configuration.spread, vector[1] * configuration.spread, vector[2] * configuration.rise]);
    const elbow = add(hub, scale(first, 0.25));
    const bend = configuration.bend * (arm === 1 ? -1 : 1);
    const second = normalize([first[0] - first[1] * bend, first[1] + first[0] * bend, first[2] + (arm === 2 ? -0.1 : 0.06)]);
    const length = (pattern[arm] === 1 ? 0.48 : 0.18) * configuration.reach;
    const tip = add(elbow, scale(second, length));
    nodes.push({ id: `elbow-${arm}`, position: rotate(elbow) }, { id: `tip-${arm}`, position: rotate(tip) });
    edges.push({ id: `arm-${arm}`, from: 'hub', to: `elbow-${arm}`, radius: 0.085 }, { id: `end-${arm}`, from: `elbow-${arm}`, to: `tip-${arm}`, radius: 0.085 });
  });
  return { id, name, nodes, edges, home: 'home' };
}

export function getPuzzle(date: string, practiceIndex?: number): { public: PuzzlePublic; target: Blueprint } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Invalid puzzle date.');
  const timestamp = Date.parse(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) throw new Error('Invalid puzzle date.');
  if (practiceIndex !== undefined && (!Number.isInteger(practiceIndex) || practiceIndex < 0 || practiceIndex > 2)) throw new Error('Invalid practice specimen.');
  const day = Math.floor((timestamp - EPOCH) / DAY_MS);
  const caseIndex = practiceIndex === undefined ? modulo(day, CONFIGURATIONS.length) : practiceIndex * 8;
  const configuration = CONFIGURATIONS[caseIndex];
  if (!configuration) throw new Error('Missing specimen configuration.');
  const key = practiceIndex === undefined ? `${date}:daily:v1` : `practice:${practiceIndex}:v1`;
  const candidates = PATTERNS.map((pattern, index) => blueprint(configuration, pattern, `bp-${hash(`${key}:${index}`).toString(36)}`, `FORM ${String(index + 1).padStart(2, '0')}`));
  const target = candidates[hash(`${key}:specimen`) % candidates.length];
  if (!target) throw new Error('Missing specimen.');
  const shuffled = [...candidates].sort((a, b) => hash(`${key}:${a.id}:order`) - hash(`${key}:${b.id}:order`));
  const opening = scan(target, { tool: 'scan', yaw: 0, pitch: 0, offset: 0 });
  return {
    public: {
      id: practiceIndex === undefined ? `specimen-${date}-v1` : `specimen-practice-${practiceIndex}-v1`,
      date,
      number: practiceIndex === undefined ? Math.max(1, day + 1) : practiceIndex + 1,
      tools: ['scan', (practiceIndex ?? day) % 2 === 0 ? 'tilt' : 'magnet'],
      candidates: shuffled,
      opening,
      difficulty: practiceIndex === undefined ? 'CLASSIFIED' : 'TRAINING',
    },
    target,
  };
}
