import { useEffect, useRef } from 'react';
import type {
  Blueprint,
  ExperimentInput,
  ReplayFrame,
  Vec3,
} from '../../shared/api';
import mountainWorkshop from '../assets/mountain-workshop.png';
import {
  direction,
  magnetPosition,
  scale,
  scanBasis,
  scanPoint,
} from '../../shared/geometry';

type Point = [number, number];
const amber = '#c97732';

const iso = (p: Vec3, cx = 240, cy = 168, scale = 32): Point => [
  Math.round(cx + (p[0] - p[2]) * scale),
  Math.round(cy - p[1] * scale + (p[0] + p[2]) * scale * 0.5),
];

function polygon(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  fill: string,
  stroke?: string
) {
  const first = points[0];
  if (!first) return;
  ctx.beginPath();
  ctx.moveTo(first[0], first[1]);
  points.slice(1).forEach((p) => ctx.lineTo(p[0], p[1]));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

export const PixelScene = ({
  input,
  measuring = false,
  blueprint,
  frames,
  replayKey = 0,
  compact = false,
}: {
  input?: ExperimentInput;
  measuring?: boolean;
  blueprint?: Blueprint | undefined;
  frames?: ReplayFrame[] | undefined;
  replayKey?: number;
  compact?: boolean;
}) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const background = new Image();
    background.src = mountainWorkshop;
    let frameId = 0;
    let start = 0;
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    const render = (now: number) => {
      if (!start) start = now;
      const t = (now - start) / 1000;
      const rect = (x: number, y: number, w: number, h: number, c: string) => {
        ctx.fillStyle = c;
        ctx.fillRect(Math.round(x), Math.round(y), w, h);
      };
      const line = (
        x: number,
        y: number,
        x2: number,
        y2: number,
        c: string,
        width = 1
      ) => {
        ctx.strokeStyle = c;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, Math.round(y) + 0.5);
        ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
        ctx.stroke();
      };
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 480, 286);
      rect(0, 0, 480, 286, '#b9e5dc');
      if (background.complete && background.naturalWidth)
        ctx.drawImage(background, 0, 0, 480, 286);
      // The interactive specimen floats above the illustrated workshop plinth.
      ctx.fillStyle = '#66507c38';
      ctx.beginPath();
      ctx.ellipse(240, 214, 47, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      const vertices: Vec3[] = [
        [-1, -1, -1],
        [1, -1, -1],
        [1, -1, 1],
        [-1, -1, 1],
        [-1, 1, -1],
        [1, 1, -1],
        [1, 1, 1],
        [-1, 1, 1],
      ];
      const points = vertices.map((p) => iso(p));
      const face = (indices: number[], color: string) =>
        polygon(
          ctx,
          indices.map((i) => points[i] ?? [0, 0]),
          color,
          '#685381'
        );
      if (!blueprint) {
        face([4, 5, 6, 7], '#dac5ee');
        face([7, 6, 2, 3], '#c29ad9');
        face([5, 6, 2, 1], '#997cbd');
        const seam = (a: Vec3, b: Vec3, color: string, width = 1) => {
          const pa = iso(a),
            pb = iso(b);
          line(pa[0], pa[1], pb[0], pb[1], color, width);
        };
        // Carved panel seams and bright bevels keep the box part of the pixel world.
        for (const y of [-0.72, 0.72]) {
          seam([-0.94, y, 1], [0.94, y, 1], '#9165af');
          seam([1, y, -0.94], [1, y, 0.94], '#735693');
          seam([-0.94, y + 0.04, 1], [0.94, y + 0.04, 1], '#e0b5e9');
        }
        for (const x of [-0.74, 0.74]) {
          seam([x, -0.72, 1], [x, 0.72, 1], '#a67ac1');
          seam([1, -0.72, x], [1, 0.72, x], '#8463a3');
        }
        seam([-1, 1, 1], [1, 1, 1], '#f4defb', 2);
        seam([1, 1, -1], [1, 1, 1], '#ead6fa', 2);
        seam([1, -0.92, 1], [1, 0.92, 1], '#e1b8eb', 2);
        const top = points[4],
          middle = points[6];
        if (top && middle)
          line(top[0], top[1] + 3, middle[0], middle[1] - 3, '#efe0fc', 2);
        const corners = [
          points[4],
          points[5],
          points[7],
          points[1],
          points[3],
          points[2],
        ];
        corners.forEach((p) => {
          if (p) {
            rect(p[0] - 3, p[1] - 3, 6, 6, '#e2a342');
            rect(p[0] - 2, p[1] - 3, 3, 2, '#fff1bd');
          }
        });
        const lock = iso([0, 0, 1]);
        rect(lock[0] - 4, lock[1] - 4, 8, 9, '#ffe4a7');
        rect(lock[0] - 1, lock[1] - 1, 2, 4, '#8e6850');
        // A scan plane is only an aiming guide. It does not display hidden channels.
        if (input?.tool === 'scan') {
          const basis = scanBasis(input);
          const plane = [
            [-1.25, -1.25],
            [1.25, -1.25],
            [1.25, 1.25],
            [-1.25, 1.25],
          ].map(([a = 0, b = 0]): Point => iso(scanPoint(basis, a, b)));
          ctx.globalAlpha = measuring ? 0.18 + Math.sin(t * 10) * 0.08 : 0.1;
          polygon(ctx, plane, amber);
          ctx.globalAlpha = 0.8;
          polygon(ctx, plane, 'transparent', amber);
          ctx.globalAlpha = 1;
          const center = iso(basis.origin);
          line(center[0] - 4, center[1], center[0] + 4, center[1], '#fff4b6');
          line(center[0], center[1] - 4, center[0], center[1] + 4, '#fff4b6');
        }
        if (input?.tool === 'tilt') {
          const origin = iso([0, 0, 0]);
          const tip = iso(scale(direction(input.yaw, input.pitch), 0.85));
          line(origin[0], origin[1], tip[0], tip[1], amber, 2);
          rect(tip[0] - 3, tip[1] - 3, 6, 6, '#ffdb70');
        }
        if (input?.tool === 'magnet') {
          const p = iso(magnetPosition(input));
          rect(p[0] - 6, p[1] - 8, 12, 12, '#d97091');
          rect(p[0] - 2, p[1] - 8, 4, 8, '#f8d9d6');
          rect(p[0] - 6, p[1] - 9, 4, 3, '#fff0d9');
          rect(p[0] + 2, p[1] - 9, 4, 3, '#62b4aa');
          line(p[0] - 9, p[1] + 9, p[0] + 9, p[1] + 9, '#9d6594');
        }
      } else {
        ctx.globalAlpha = 0.55;
        face([4, 5, 6, 7], '#fff3d9');
        face([7, 6, 2, 3], '#b3e0d4');
        face([5, 6, 2, 1], '#98c9ce');
        ctx.globalAlpha = 1;
        blueprint.edges.forEach((edge) => {
          const a = blueprint.nodes.find((n) => n.id === edge.from),
            b = blueprint.nodes.find((n) => n.id === edge.to);
          if (!a || !b) return;
          const pa = iso(a.position),
            pb = iso(b.position);
          line(pa[0], pa[1], pb[0], pb[1], '#4c7d75', 9);
          line(pa[0], pa[1], pb[0], pb[1], '#7bc9ad', 6);
          line(pa[0], pa[1], pb[0], pb[1], '#f3ffdb', 2);
        });
        blueprint.nodes.forEach((n) => {
          const p = iso(n.position);
          rect(p[0] - 3, p[1] - 3, 6, 6, '#eff9c9');
        });
        const duration = frames?.at(-1)?.time ?? 0;
        const playTime = duration > 0 ? t % (duration + 1.2) : 0;
        const current =
          frames?.find((f) => f.time >= playTime) ?? frames?.at(-1);
        const home = blueprint.nodes.find(
          (n) => n.id === blueprint.home
        )?.position;
        const ball = current?.position ?? home;
        if (ball) {
          const p = iso(ball);
          rect(p[0] - 4, p[1] - 4, 8, 8, '#e8aa52');
          rect(p[0] - 3, p[1] - 3, 3, 3, '#fff0b4');
        }
      }
      if (!reduced && (measuring || frames?.length))
        frameId = requestAnimationFrame(render);
    };
    background.onload = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(render);
    };
    frameId = requestAnimationFrame(render);
    return () => {
      background.onload = null;
      cancelAnimationFrame(frameId);
    };
  }, [input, measuring, blueprint, frames, replayKey]);
  return (
    <canvas
      ref={canvas}
      className={`pixel-scene${compact ? ' compact' : ''}`}
      width={480}
      height={286}
      aria-label={
        blueprint
          ? 'Revealed specimen with internal channels and a moving bead'
          : 'A purple mystery cube in a sunny mountain workshop. The gold plane shows where you will scan.'
      }
      role="img"
    />
  );
};
