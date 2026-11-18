import type { Vec3 } from './api.ts';

export type ObjectPart = {
  shape: 'ellipsoid' | 'box' | 'cylinder' | 'torus' | 'lathe';
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  color: string;
  // Closed (radius, height) polygon revolved around Y. Other shapes ignore it.
  profile: [number, number][];
};
export type ObjectVariant = {
  name: string;
  changes: { part: number; position: Vec3; scale: Vec3; rotation: Vec3 }[];
};
export type ObjectDesign = {
  name: string;
  parts: ObjectPart[];
  variants: ObjectVariant[];
  choices?: { name: string; parts: ObjectPart[] }[];
};
export type DailyObject = {
  version: 1;
  date: string;
  seed: number;
  subject: string;
  model: string;
  design: ObjectDesign;
};
export type ObjectModel = { parts: ObjectPart[] };

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
function vector(v: unknown, low: number, high: number): Vec3 {
  if (
    !Array.isArray(v) ||
    v.length !== 3 ||
    !v.every(
      (n) =>
        typeof n === 'number' && Number.isFinite(n) && n >= low && n <= high
    )
  )
    throw new Error('Invalid object coordinates.');
  return [v[0], v[1], v[2]];
}
function label(v: unknown): string {
  if (
    typeof v !== 'string' ||
    v.length < 2 ||
    v.length > 80 ||
    /[<>]/.test(v) ||
    [...v].some((c) => c.charCodeAt(0) < 32)
  )
    throw new Error('Invalid object name.');
  return v;
}

function parseParts(values: unknown[]): ObjectPart[] {
  if (values.length < 8 || values.length > 70)
    throw new Error('Objects need 8–70 parts.');
  return values.map((part): ObjectPart => {
    if (
      !record(part) ||
      !['ellipsoid', 'box', 'cylinder', 'torus', 'lathe'].includes(
        String(part.shape)
      ) ||
      typeof part.color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(part.color) ||
      !Array.isArray(part.profile) ||
      part.profile.length > 32
    )
      throw new Error('Invalid object part.');
    const shape = part.shape;
    if (
      shape !== 'ellipsoid' &&
      shape !== 'box' &&
      shape !== 'cylinder' &&
      shape !== 'torus' &&
      shape !== 'lathe'
    )
      throw new Error('Unknown shape.');
    const profile: [number, number][] = part.profile.map((pair) => {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !pair.every((n) => typeof n === 'number' && Number.isFinite(n)) ||
        pair[0] < 0 ||
        pair[0] > 1 ||
        Math.abs(pair[1]) > 1
      )
        throw new Error('Invalid lathe profile.');
      return [pair[0], pair[1]];
    });
    if (shape === 'lathe' && profile.length < 3)
      throw new Error('Lathe needs a closed profile.');
    return {
      shape,
      color: part.color,
      position: vector(part.position, -1, 1),
      rotation: vector(part.rotation, -360, 360),
      scale: vector(part.scale, 0.008, 1.5),
      profile,
    };
  });
}

// Model output is data, never executable JavaScript or Python.
export function parseObjectDesign(value: unknown): ObjectDesign {
  if (record(value) && Array.isArray(value.choices)) {
    if (value.choices.length !== 6)
      throw new Error('Choose six different objects.');
    const choices = value.choices.map((choice: unknown) => {
      if (!record(choice) || !Array.isArray(choice.parts))
        throw new Error('Invalid object choice.');
      return { name: label(choice.name), parts: parseParts(choice.parts) };
    });
    if (new Set(choices.map((c) => c.name.toLowerCase())).size !== 6)
      throw new Error('Object names must differ.');
    return { name: label(value.name), parts: [], variants: [], choices };
  }
  if (
    !record(value) ||
    !Array.isArray(value.parts) ||
    value.parts.length < 8 ||
    value.parts.length > 70 ||
    !Array.isArray(value.variants) ||
    value.variants.length !== 6
  )
    throw new Error('The object needs 8–70 parts and six variants.');
  const parts = parseParts(value.parts);
  const variants = value.variants.map((v): ObjectVariant => {
    if (
      !record(v) ||
      !Array.isArray(v.changes) ||
      v.changes.length < 1 ||
      v.changes.length > 8
    )
      throw new Error('Each variant needs 1–8 part changes.');
    const seen = new Set<number>();
    return {
      name: label(v.name),
      changes: v.changes.map((change) => {
        if (
          !record(change) ||
          typeof change.part !== 'number' ||
          !Number.isInteger(change.part) ||
          change.part < 0 ||
          change.part >= parts.length ||
          seen.has(change.part)
        )
          throw new Error('Invalid changed part.');
        seen.add(change.part);
        return {
          part: change.part,
          position: vector(change.position, -1, 1),
          scale: vector(change.scale, 0.008, 1.5),
          rotation: vector(change.rotation, -360, 360),
        };
      }),
    };
  });
  const signatures = variants.map((v) => JSON.stringify(v.changes));
  if (new Set(signatures).size !== 6) throw new Error('Variants must differ.');
  return { name: label(value.name), parts, variants };
}

export function objectVariant(
  design: ObjectDesign,
  index: number
): ObjectModel {
  const changes = new Map(
    design.variants[index]?.changes.map((change) => [change.part, change])
  );
  return {
    parts: design.parts.map((part, i) => {
      const change = changes.get(i);
      return change
        ? {
            ...part,
            position: change.position,
            rotation: change.rotation,
            scale: change.scale,
          }
        : part;
    }),
  };
}

// Matches Three.js Euler XYZ. A transpose rotates world points back to local space.
export function rotationMatrix([x, y, z]: Vec3) {
  const [a, b, c] = [x, y, z].map((n) => (n * Math.PI) / 180);
  const cx = Math.cos(a ?? 0),
    sx = Math.sin(a ?? 0),
    cy = Math.cos(b ?? 0),
    sy = Math.sin(b ?? 0),
    cz = Math.cos(c ?? 0),
    sz = Math.sin(c ?? 0);
  return [
    cy * cz,
    -cy * sz,
    sy,
    cx * sz + sx * sy * cz,
    cx * cz - sx * sy * sz,
    -sx * cy,
    sx * sz - cx * sy * cz,
    sx * cz + cx * sy * sz,
    cx * cy,
  ];
}

function inProfile(
  radius: number,
  height: number,
  polygon: [number, number][]
) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a &&
      b &&
      a[1] > height !== b[1] > height &&
      radius < ((b[0] - a[0]) * (height - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}

export function compileObject(model: ObjectModel): (point: Vec3) => boolean {
  const parts = model.parts.map((part) => ({
    ...part,
    matrix: rotationMatrix(part.rotation),
  }));
  return ([wx, wy, wz]) =>
    parts.some((part) => {
      const m = part.matrix,
        dx = wx - part.position[0],
        dy = wy - part.position[1],
        dz = wz - part.position[2];
      const x =
        ((m[0] ?? 0) * dx + (m[3] ?? 0) * dy + (m[6] ?? 0) * dz) /
        part.scale[0];
      const y =
        ((m[1] ?? 0) * dx + (m[4] ?? 0) * dy + (m[7] ?? 0) * dz) /
        part.scale[1];
      const z =
        ((m[2] ?? 0) * dx + (m[5] ?? 0) * dy + (m[8] ?? 0) * dz) /
        part.scale[2];
      if (Math.abs(x) > 1 || Math.abs(y) > 1 || Math.abs(z) > 1) return false;
      if (part.shape === 'ellipsoid') return x * x + y * y + z * z <= 1;
      if (part.shape === 'cylinder') return x * x + z * z <= 1;
      if (part.shape === 'torus')
        return (Math.hypot(x, y) - 0.72) ** 2 + z * z <= 0.28 ** 2;
      if (part.shape === 'lathe')
        return inProfile(Math.hypot(x, z), y, part.profile);
      // Rounded cube, outer half-size 1, bevel radius .12.
      return (
        Math.hypot(
          Math.max(0, Math.abs(x) - 0.88),
          Math.max(0, Math.abs(y) - 0.88),
          Math.max(0, Math.abs(z) - 0.88)
        ) <= 0.12
      );
    });
}
