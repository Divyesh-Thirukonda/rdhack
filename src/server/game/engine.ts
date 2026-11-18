import type {
  Blueprint,
  ExperimentInput,
  Impact,
  MagnetInput,
  Observation,
  ReplayFrame,
  ScanEvidence,
  ScanInput,
  TiltInput,
  Vec3,
} from '../../shared/api.ts';
import {
  add,
  BEAD_RADIUS,
  clamp,
  direction,
  dot,
  isInsideSpecimen,
  isInsideTrack,
  magnetPosition,
  magnitude,
  normalize,
  scale,
  scanBasis,
  SCAN_EXTENT,
  scanPoint,
  subtract,
  trackSegments,
} from '../../shared/geometry.ts';
import type { Segment } from '../../shared/geometry.ts';
import { compileObject } from '../../shared/objects.ts';

export const SCAN_SIZE = 96;
const STEPS = 240;
const DT = 1 / 120;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function numberField(
  value: unknown,
  name: string,
  minimum: number,
  maximum: number
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < minimum ||
    value > maximum
  )
    throw new Error(`Invalid ${name}.`);
  return value;
}

export function validateExperiment(input: unknown): ExperimentInput {
  if (!record(input)) throw new Error('Invalid experiment.');
  if (input.tool === 'scan' || input.tool === 'tilt') {
    const yaw = numberField(input.yaw, 'yaw', -180, 360);
    const pitch = numberField(input.pitch, 'pitch', -90, 90);
    if (input.tool === 'scan')
      return {
        tool: 'scan',
        yaw,
        pitch,
        offset: numberField(input.offset, 'offset', -1.5, 1.5),
      };
    return { tool: 'tilt', yaw, pitch };
  }
  if (input.tool === 'magnet') {
    const face = input.face;
    if (
      face !== 'x+' &&
      face !== 'x-' &&
      face !== 'y+' &&
      face !== 'y-' &&
      face !== 'z+' &&
      face !== 'z-'
    )
      throw new Error('Invalid magnet face.');
    return {
      tool: 'magnet',
      face,
      u: numberField(input.u, 'magnet position', -1, 1),
      v: numberField(input.v, 'magnet position', -1, 1),
    };
  }
  throw new Error('Unknown experiment tool.');
}

function homePosition(target: Blueprint): Vec3 {
  const home = target.nodes.find((node) => node.id === target.home);
  if (!home) throw new Error('Invalid blueprint: missing home.');
  return [...home.position];
}

export function scan(
  target: Blueprint,
  input: ScanInput,
  size = SCAN_SIZE
): ScanEvidence {
  if (target.object) {
    const contains = compileObject(target.object);
    const basis = scanBasis(input);
    const pixels: number[] = [];
    for (let row = 0; row < size; row++)
      for (let col = 0; col < size; col++) {
        const point = scanPoint(
          basis,
          (((col + 0.5) / size) * 2 - 1) * SCAN_EXTENT,
          (1 - ((row + 0.5) / size) * 2) * SCAN_EXTENT
        );
        pixels.push(!isInsideSpecimen(point) ? 3 : contains(point) ? 1 : 0);
      }
    return {
      tool: 'scan',
      subject: 'object',
      size,
      pixels,
      input: { ...input },
    };
  }
  const segments = trackSegments(target);
  const home = homePosition(target);
  const basis = scanBasis(input);
  const pixels: number[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const point = scanPoint(
        basis,
        (((col + 0.5) / size) * 2 - 1) * SCAN_EXTENT,
        (1 - ((row + 0.5) / size) * 2) * SCAN_EXTENT
      );
      pixels.push(
        !isInsideSpecimen(point)
          ? 3
          : magnitude(subtract(point, home)) <= BEAD_RADIUS
            ? 2
            : isInsideTrack(point, segments)
              ? 1
              : 0
      );
    }
  }
  return { tool: 'scan', size, pixels, input: { ...input } };
}

type Simulation = {
  frames: ReplayFrame[];
  impacts: Impact[];
  pull: number[];
  settled: boolean;
};

function simulate(
  target: Blueprint,
  input: TiltInput | MagnetInput
): Simulation {
  const segments = trackSegments(target);
  const adjacency = new Map<string, Segment[]>();
  for (const segment of segments) {
    adjacency.set(segment.from, [
      ...(adjacency.get(segment.from) ?? []),
      segment,
    ]);
    adjacency.set(segment.to, [...(adjacency.get(segment.to) ?? []), segment]);
  }
  const gravity: Vec3 =
    input.tool === 'tilt'
      ? scale(direction(input.yaw, input.pitch), 3.4)
      : [0, -0.22, 0];
  const magnet = input.tool === 'magnet' ? magnetPosition(input) : undefined;
  let position = homePosition(target);
  let node: string | undefined = target.home;
  let active: Segment | undefined;
  let distance = 0;
  let velocity = 0;
  let previousTangent: Vec3 | undefined;
  let incomingSpeed = 0;
  const impacts: Impact[] = [];
  const pull: number[] = [];
  const frames: ReplayFrame[] = [{ time: 0, position: [...position] }];

  function impact(time: number, speed: number, corner = false): void {
    const stamp = Math.round(time * 10) / 10;
    const intensity = corner ? 1 : Math.ceil(clamp(speed / 0.8, 1, 3));
    const prior = impacts.at(-1);
    if (prior?.time === stamp)
      prior.intensity = Math.max(prior.intensity, intensity);
    else impacts.push({ time: stamp, intensity });
  }

  for (let step = 1; step <= STEPS; step++) {
    const time = step * DT;
    let force: Vec3 = [...gravity];
    if (magnet) {
      const delta = subtract(magnet, position);
      const squared = dot(delta, delta);
      force = add(
        force,
        scale(normalize(delta), Math.min(9, 3.2 / (squared + 0.18)))
      );
    }
    if (node !== undefined) {
      let best: Segment | undefined;
      let bestForward = true;
      let bestProjection = 0.045;
      for (const candidate of adjacency.get(node) ?? []) {
        const goesForward = candidate.from === node;
        const tangent = goesForward
          ? candidate.tangent
          : scale(candidate.tangent, -1);
        const projection = dot(force, tangent);
        if (projection > bestProjection) {
          best = candidate;
          bestForward = goesForward;
          bestProjection = projection;
        }
      }
      if (best) {
        active = best;
        const forward = bestForward;
        distance = forward ? 0 : best.length;
        const tangent = forward ? best.tangent : scale(best.tangent, -1);
        if (
          previousTangent &&
          incomingSpeed > 0.4 &&
          dot(previousTangent, tangent) < 0.72
        )
          impact(time, incomingSpeed, true);
        velocity = (forward ? 1 : -1) * incomingSpeed * 0.35;
        node = undefined;
      } else velocity = 0;
    }
    if (active && node === undefined) {
      const projection = dot(force, active.tangent);
      const targetVelocity =
        Math.abs(projection) < 0.045 ? 0 : clamp(projection * 0.92, -2.5, 2.5);
      velocity += (targetVelocity - velocity) * 9 * DT;
      distance += velocity * DT;
      if (distance >= active.length || (distance <= 0 && velocity < 0)) {
        const atEnd = distance >= active.length;
        position = [...(atEnd ? active.b : active.a)];
        node = atEnd ? active.to : active.from;
        incomingSpeed = Math.abs(velocity);
        previousTangent = scale(active.tangent, atEnd ? 1 : -1);
        if ((adjacency.get(node)?.length ?? 0) === 1) {
          impact(time, incomingSpeed);
          incomingSpeed = 0;
          velocity = 0;
        }
        active = undefined;
      } else
        position = add(
          active.a,
          scale(active.tangent, clamp(distance, 0, active.length))
        );
    }
    if (step % 12 === 0 && magnet) {
      const separation = magnitude(subtract(magnet, position));
      pull.push(
        separation < 0.55
          ? 4
          : separation < 0.9
            ? 3
            : separation < 1.25
              ? 2
              : separation < 1.65
                ? 1
                : 0
      );
    }
    if (step % 4 === 0)
      frames.push({
        time: Math.round(time * 1000) / 1000,
        position: [...position],
      });
  }
  return { frames, impacts, pull, settled: Math.abs(velocity) < 0.06 };
}

export function observe(target: Blueprint, raw: ExperimentInput): Observation {
  const input = validateExperiment(raw);
  if (input.tool === 'scan') return scan(target, input);
  if (target.object) throw new Error('This object supports scans only.');
  const result = simulate(target, input);
  return input.tool === 'tilt'
    ? { tool: 'tilt', impacts: result.impacts, settled: result.settled, input }
    : { tool: 'magnet', impacts: result.impacts, pull: result.pull, input };
}

export function replay(target: Blueprint, raw: ExperimentInput): ReplayFrame[] {
  if (target.object) return [];
  const input = validateExperiment(raw);
  if (input.tool === 'scan')
    return [{ time: 0, position: homePosition(target) }];
  return simulate(target, input).frames;
}
