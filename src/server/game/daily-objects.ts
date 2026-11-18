import { createHash, createHmac } from 'node:crypto';
import type { Blueprint } from '../../shared/api.ts';
import type { DailyObject, ObjectDesign } from '../../shared/objects.ts';
import {
  objectVariant,
  parseObjectDesign,
  rotationMatrix,
} from '../../shared/objects.ts';
import { scan } from './engine.ts';
import type { Puzzle } from '../storage.ts';

export const OBJECT_EPOCH = '2026-11-14';
const subjects = [
  'antique hand-cranked coffee grinder',
  'watering can with a curved spout',
  'vintage bellows camera',
  'mechanical alarm clock',
  'ornate brass padlock',
  'small steam locomotive toy',
  'wooden spinning wheel',
  'ceramic teapot',
  'tabletop sewing machine',
  'hand-cranked pencil sharpener',
  'oil lantern',
  'rotary telephone',
  'vintage microscope',
  'brass ship compass',
  'manual citrus juicer',
  'cast iron clothes iron',
  'wooden music box',
  'miniature windmill',
  'folding pocket telescope',
  'vintage diving helmet',
  'wind-up robot toy',
  'old-fashioned kitchen scale',
  'brass candlestick',
  'wooden nutcracker',
  'fishing reel',
  'ornate skeleton key',
  'vintage film projector',
  'hand-cranked egg beater',
  'ceramic incense burner',
  'mechanical metronome',
  'spinning top',
  'vintage roller skate',
  'brass French horn',
  'antique fire extinguisher',
  'toy submarine',
  'wooden pepper mill',
  'vintage desk fan',
  'manual meat grinder',
  'cast metal book press',
  'wind-up carousel toy',
  'old-fashioned gramophone',
  'brass pocket watch',
  'garden hand pump',
  'ceramic sake flask',
  'miniature sewing spool holder',
  'wooden apple corer',
  'vintage bicycle bell',
  'old brass door knocker',
  'mechanical typewriter',
  'traditional mortar and pestle',
  'astronomical sextant',
  'ornate perfume bottle',
  'vintage radio',
  'handheld hole punch',
  'metal tape dispenser',
  'antique hand drill',
  'small desk globe',
  'vintage stapler',
  'ornate trophy cup',
  'wooden cuckoo clock',
];
export function dayNumber(date: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw new Error('Invalid daily date.');
  return Math.floor((Date.parse(date) - Date.parse(OBJECT_EPOCH)) / 86400000);
}
export function dailyPlan(date: string) {
  const day = dayNumber(date);
  // A shuffled cycle with a coprime stride avoids adjacent subject repeats.
  const index =
    (((day * 37 + 11) % subjects.length) + subjects.length) % subjects.length;
  return {
    date,
    seed:
      createHash('sha256')
        .update(`specimen-object-v1:${date}`)
        .digest()
        .readUInt32BE(0) % 2147483647,
    subject: subjects[index] ?? 'vintage camera',
  };
}
export function parseDailyObject(
  value: unknown,
  expectedDate: string
): DailyObject {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('version' in value) ||
    value.version !== 1 ||
    !('date' in value) ||
    value.date !== expectedDate ||
    !('design' in value) ||
    !('seed' in value) ||
    value.seed !== dailyPlan(expectedDate).seed ||
    !('subject' in value) ||
    value.subject !== dailyPlan(expectedDate).subject ||
    !('model' in value) ||
    typeof value.model !== 'string' ||
    value.model.length > 100
  )
    throw new Error('Invalid daily object record.');
  return {
    version: 1,
    ...dailyPlan(expectedDate),
    model: value.model,
    design: parseObjectDesign(value.design),
  };
}

export function objectCandidates(design: ObjectDesign): Blueprint[] {
  const models =
    design.choices ?? design.variants.map((_, i) => objectVariant(design, i));
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const model of models)
    for (const part of model.parts) {
      const m = rotationMatrix(part.rotation);
      for (let axis = 0; axis < 3; axis++) {
        const extent = part.scale.reduce(
          (sum, s, i) => sum + Math.abs(m[axis * 3 + i] ?? 0) * s,
          0
        );
        min[axis] = Math.min(
          min[axis] ?? Infinity,
          (part.position[axis] ?? 0) - extent
        );
        max[axis] = Math.max(
          max[axis] ?? -Infinity,
          (part.position[axis] ?? 0) + extent
        );
      }
    }
  const size = Math.max(...max.map((v, i) => v - (min[i] ?? 0)));
  const factor = 1.76 / size;
  const center = min.map((v, i) => (v + (max[i] ?? 0)) / 2);
  return models.map((model, i) => ({
    id: `object-${i}`,
    name: design.choices?.[i]?.name ?? design.name,
    nodes: [],
    edges: [],
    home: '',
    object: {
      parts: model.parts.map((part) => ({
        ...part,
        position: [
          (part.position[0] - (center[0] ?? 0)) * factor,
          (part.position[1] - (center[1] ?? 0)) * factor,
          (part.position[2] - (center[2] ?? 0)) * factor,
        ],
        scale: [
          part.scale[0] * factor,
          part.scale[1] * factor,
          part.scale[2] * factor,
        ],
      })),
    },
  }));
}

export function validateSolvable(design: ObjectDesign) {
  const candidates = objectCandidates(design);
  const fingerprints = candidates.map((target) =>
    [0, 45, 90].flatMap((yaw) =>
      [0, 45, 90].flatMap((pitch) =>
        [-0.5, -0.25, 0, 0.25, 0.5].map(
          (offset) =>
            scan(target, { tool: 'scan', yaw, pitch, offset }, 48).pixels
        )
      )
    )
  );
  for (let i = 0; i < 6; i++)
    for (let j = i + 1; j < 6; j++) {
      const a = fingerprints[i]?.flat(),
        b = fingerprints[j]?.flat();
      if (!a || !b || a.reduce((n, v, k) => n + Number(v !== b[k]), 0) < 12)
        throw new Error('Two object choices have indistinguishable scans.');
    }
}

export function createObjectPuzzle(daily: DailyObject, secret: string): Puzzle {
  if (secret.length < 32) throw new Error('The daily seed secret is missing.');
  const candidates = objectCandidates(daily.design);
  // The public date seeds the design, not the correct tile. The private seed is
  // global to the app, so every installation selects the same answer.
  const digest = createHmac('sha256', secret)
    .update(`specimen-answer-v1:${daily.date}`)
    .digest();
  const index = digest.readUInt32BE(0) % 6;
  const target = candidates[index];
  if (!target) throw new Error('No object candidate.');
  return {
    public: {
      id: `object-v1-${daily.date}`,
      date: daily.date,
      number: dayNumber(daily.date) + 1,
      tools: ['scan'],
      candidates,
      opening: scan(target, { tool: 'scan', yaw: 0, pitch: 0, offset: 0.98 }),
      difficulty: 'Object',
    },
    target,
  };
}
