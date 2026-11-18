// Hand-authored development fixture. Never used as a production AI fallback.
import type { ObjectDesign, ObjectPart } from '../../shared/objects.ts';
import type { Vec3 } from '../../shared/api.ts';

export function objectFixture(): ObjectDesign {
  const parts: ObjectPart[] = [];
  const add = (
    shape: ObjectPart['shape'],
    position: Vec3,
    scale: Vec3,
    color: string,
    rotation: Vec3 = [0, 0, 0],
    profile: [number, number][] = []
  ) => parts.push({ shape, position, scale, color, rotation, profile }) - 1;
  const wood = '#9c5746',
    brass = '#dca64b',
    teal = '#4c9891',
    cream = '#f4dfad';
  add('box', [0, -0.43, 0], [0.49, 0.39, 0.43], wood);
  add('box', [0, -0.82, 0], [0.55, 0.06, 0.49], brass);
  add('box', [0, -0.05, 0], [0.55, 0.055, 0.49], brass);
  add('box', [0, -0.5, 0.439], [0.36, 0.22, 0.035], teal);
  add('cylinder', [0, -0.5, 0.51], [0.07, 0.045, 0.07], brass, [90, 0, 0]);
  add('ellipsoid', [0, -0.5, 0.56], [0.065, 0.065, 0.045], cream);
  const hopper = add(
    'lathe',
    [0, 0.25, 0],
    [0.48, 0.34, 0.48],
    brass,
    [0, 0, 0],
    [
      [0.32, -1],
      [0.4, -0.9],
      [0.42, -0.5],
      [0.6, -0.2],
      [0.83, 0.25],
      [1, 0.85],
      [1, 1],
      [0.88, 1],
      [0.88, 0.85],
      [0.72, 0.3],
      [0.48, -0.25],
      [0.29, -0.65],
      [0.22, -0.95],
    ]
  );
  add('torus', [0, 0.58, 0], [0.51, 0.51, 0.07], brass, [90, 0, 0]);
  add('cylinder', [0, 0.34, 0], [0.045, 0.37, 0.045], teal);
  add('box', [0.23, 0.71, 0], [0.27, 0.035, 0.045], brass);
  const knob = add('ellipsoid', [0.48, 0.79, 0], [0.075, 0.12, 0.075], wood);
  for (const x of [-0.4, 0.4])
    for (const z of [-0.34, 0.34]) {
      add('ellipsoid', [x, -0.88, z], [0.075, 0.07, 0.075], wood);
      add('cylinder', [x, -0.03, z], [0.023, 0.024, 0.023], cream);
    }
  for (const x of [-0.29, 0.29])
    for (const y of [-0.65, -0.35])
      add('ellipsoid', [x, y, 0.483], [0.015, 0.015, 0.01], brass);
  for (const x of [-0.46, 0.46])
    add('box', [x, -0.43, 0.441], [0.018, 0.29, 0.012], brass);
  const variants = Array.from({ length: 6 }, (_, i) => ({
    name: `Grinder ${i + 1}`,
    changes: [
      {
        part: hopper,
        position: [0, 0.25, 0],
        scale: [0.4 + i * 0.027, 0.28 + (i % 3) * 0.043, 0.4 + i * 0.027],
        rotation: [0, 0, 0],
      },
      {
        part: knob,
        position: [0.48, 0.77 + (i % 3) * 0.025, 0],
        scale: [
          0.061 + (i % 2) * 0.025,
          0.09 + i * 0.012,
          0.061 + (i % 2) * 0.025,
        ],
        rotation: [0, 0, 0],
      },
    ].map((c) => ({
      part: c.part,
      position: [
        c.position[0] ?? 0,
        c.position[1] ?? 0,
        c.position[2] ?? 0,
      ] satisfies Vec3,
      scale: [c.scale[0] ?? 1, c.scale[1] ?? 1, c.scale[2] ?? 1] satisfies Vec3,
      rotation: [0, 0, 0] satisfies Vec3,
    })),
  }));
  return { name: 'Coffee grinder', parts, variants };
}
