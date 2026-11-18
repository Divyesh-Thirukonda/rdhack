import type { Blueprint, MagnetInput, ScanInput, Vec3 } from './api.ts';

export const SCAN_EXTENT = 1.5;
export const BEAD_RADIUS = 0.065;
export type Segment = { id: string; from: string; to: string; a: Vec3; b: Vec3; radius: number; length: number; tangent: Vec3 };
export type ScanBasis = { normal: Vec3; u: Vec3; v: Vec3; origin: Vec3 };

export function add(a: Vec3, b: Vec3): Vec3 { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function subtract(a: Vec3, b: Vec3): Vec3 { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function scale(a: Vec3, n: number): Vec3 { return [a[0] * n, a[1] * n, a[2] * n]; }
export function dot(a: Vec3, b: Vec3): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function magnitude(a: Vec3): number { return Math.sqrt(dot(a, a)); }
export function normalize(a: Vec3): Vec3 { const n = magnitude(a); return n > 0 ? scale(a, 1 / n) : [0, 0, 0]; }
export function clamp(value: number, low: number, high: number): number { return Math.min(high, Math.max(low, value)); }
export function cross(a: Vec3, b: Vec3): Vec3 { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

/** Degrees. Zero yaw/pitch faces +Z; positive pitch faces +Y. */
export function direction(yaw: number, pitch: number): Vec3 {
  const y = yaw * Math.PI / 180;
  const p = pitch * Math.PI / 180;
  return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
}

export function scanBasis(input: ScanInput): ScanBasis {
  const normal = direction(input.yaw, input.pitch);
  const yaw = input.yaw * Math.PI / 180;
  const u: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const v = normalize(cross(normal, u));
  return { normal, u, v, origin: scale(normal, input.offset) };
}

/** u/v are coordinates on the scan plane, not normalized pixel coordinates. */
export function scanPoint(basis: ScanBasis, u: number, v: number): Vec3 {
  return add(basis.origin, add(scale(basis.u, u), scale(basis.v, v)));
}

export function isInsideSpecimen(point: Vec3): boolean {
  return point.every(value => Math.abs(value) <= 1);
}

export function trackSegments(blueprint: Blueprint): Segment[] {
  const nodes = new Map(blueprint.nodes.map(node => [node.id, node.position]));
  return blueprint.edges.map(edge => {
    const a = nodes.get(edge.from);
    const b = nodes.get(edge.to);
    if (!a || !b) throw new Error('Invalid blueprint: missing track node.');
    const delta = subtract(b, a);
    const length = magnitude(delta);
    if (length < 0.0001 || edge.radius <= 0) throw new Error('Invalid blueprint: degenerate track.');
    return { ...edge, a, b, length, tangent: scale(delta, 1 / length) };
  });
}

export function distanceToSegment(point: Vec3, a: Vec3, b: Vec3): number {
  const delta = subtract(b, a);
  const denominator = dot(delta, delta);
  const amount = denominator > 0 ? clamp(dot(subtract(point, a), delta) / denominator, 0, 1) : 0;
  return magnitude(subtract(point, add(a, scale(delta, amount))));
}

export function isInsideTrack(point: Vec3, segments: Segment[]): boolean {
  return segments.some(segment => distanceToSegment(point, segment.a, segment.b) <= segment.radius);
}

/** Face coordinates always use the remaining positive world axes. */
export function magnetPosition(input: MagnetInput): Vec3 {
  switch (input.face) {
    case 'x+': return [1.08, input.u, input.v];
    case 'x-': return [-1.08, input.u, input.v];
    case 'y+': return [input.u, 1.08, input.v];
    case 'y-': return [input.u, -1.08, input.v];
    case 'z+': return [input.u, input.v, 1.08];
    case 'z-': return [input.u, input.v, -1.08];
  }
}
