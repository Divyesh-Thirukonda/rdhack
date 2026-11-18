import { useEffect, useRef, useState } from 'react';
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  Spherical,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Blueprint, ExperimentInput, ReplayFrame } from '../../shared/api';
import { buildModel, disposeModel } from './model-geometry';
import mountainWorkshop from '../assets/mountain-workshop.png';

type ModelContent = {
  input?: ExperimentInput | undefined;
  blueprint?: Blueprint | undefined;
  frames?: ReplayFrame[] | undefined;
  replayKey?: number | undefined;
};
type ModelProps = ModelContent & {
  variant: 'workshop' | 'print' | 'blueprint';
  label: string;
};
type ModelView = {
  update: (content: ModelContent) => void;
  dispose: () => void;
};

function createModelView(
  canvas: HTMLCanvasElement,
  variant: ModelProps['variant'],
  onFailure: () => void
): ModelView {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  scene.add(new HemisphereLight('#fff5de', '#8e79a3', 1.6));
  const sunlight = new DirectionalLight('#fff5d3', 2);
  sunlight.position.set(-3, 6, 5);
  scene.add(sunlight);
  const fill = new DirectionalLight('#c1eee9', 0.9);
  fill.position.set(4, 1, -5);
  scene.add(fill);
  const camera = new PerspectiveCamera(35, 1, 0.1, 40);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableZoom = false; // Scrolling stays with the page.
  controls.enableDamping = false;
  controls.minPolarAngle = 0.08;
  controls.maxPolarAngle = Math.PI - 0.08;
  controls.rotateSpeed = 0.65;
  controls.target.set(0, variant === 'workshop' ? 0.2 : 0, 0);
  const distance =
    variant === 'workshop' ? 8.6 : variant === 'print' ? 8.2 : 6.4;
  camera.position.copy(
    new Vector3(4, 3, 5)
      .normalize()
      .multiplyScalar(distance)
      .add(controls.target)
  );
  controls.update();
  controls.saveState();
  // Vertical touch drags scroll the page; horizontal drags turn the model.
  // Mouse and keyboard can freely orbit above and below it.
  canvas.style.touchAction = 'pan-y';
  let content = new Group();
  scene.add(content);
  let bead: Mesh | undefined;
  let frames: ReplayFrame[] | undefined;
  let started = performance.now();
  let raf = 0;
  let disposed = false;
  let detailed = false;
  const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  const draw = (now: number) => {
    raf = 0;
    if (disposed) return;
    if (bead && frames?.length) {
      const duration = frames.at(-1)?.time ?? 0;
      const time = reducedMotion
        ? duration
        : ((now - started) / 1000) % (duration + 1.2);
      const frame = frames.find((item) => item.time >= time) ?? frames.at(-1);
      if (frame) bead.position.set(...frame.position);
    }
    renderer.render(scene, camera);
    if (frames?.length && !reducedMotion && !document.hidden)
      raf = requestAnimationFrame(draw);
  };
  const invalidate = () => {
    if (!raf && !disposed) raf = requestAnimationFrame(draw);
  };
  controls.addEventListener('change', invalidate);
  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(Math.round(width), Math.round(height), false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    invalidate();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  document.addEventListener('visibilitychange', invalidate);
  const keyboardTarget = canvas.closest('button') ?? canvas;
  const keydown = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (
      !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(
        event.key
      )
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Home') controls.reset();
    else {
      const orbit = new Spherical().setFromVector3(
        camera.position.clone().sub(controls.target)
      );
      if (event.key === 'ArrowLeft') orbit.theta -= 0.15;
      if (event.key === 'ArrowRight') orbit.theta += 0.15;
      if (event.key === 'ArrowUp') orbit.phi = Math.max(0.08, orbit.phi - 0.15);
      if (event.key === 'ArrowDown')
        orbit.phi = Math.min(Math.PI - 0.08, orbit.phi + 0.15);
      camera.position.copy(
        new Vector3().setFromSpherical(orbit).add(controls.target)
      );
      controls.update();
    }
    invalidate();
  };
  keyboardTarget.addEventListener('keydown', keydown);
  const contextLost = (event: Event) => {
    event.preventDefault();
    onFailure();
  };
  canvas.addEventListener('webglcontextlost', contextLost);
  resize();
  return {
    update(next) {
      const nextDetailed = Boolean(next.blueprint?.object);
      if (nextDetailed !== detailed) {
        detailed = nextDetailed;
        const nextDistance = detailed
          ? variant === 'workshop'
            ? 5.2
            : 3.5
          : distance;
        camera.position
          .sub(controls.target)
          .normalize()
          .multiplyScalar(nextDistance)
          .add(controls.target);
        controls.update();
        controls.saveState();
      }
      scene.remove(content);
      disposeModel(content);
      const model = buildModel(
        next.input,
        next.blueprint,
        variant === 'workshop'
      );
      content = model.group;
      bead = model.bead;
      scene.add(content);
      frames = next.frames;
      started = performance.now();
      invalidate();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', invalidate);
      keyboardTarget.removeEventListener('keydown', keydown);
      canvas.removeEventListener('webglcontextlost', contextLost);
      controls.removeEventListener('change', invalidate);
      controls.dispose();
      disposeModel(content);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export const SpecimenModel = ({
  input,
  blueprint,
  frames,
  replayKey,
  variant,
  label,
}: ModelProps) => {
  const surface = useRef<HTMLSpanElement>(null);
  const view = useRef<ModelView | undefined>(undefined);
  const pointer = useRef({ x: 0, y: 0, dragged: false });
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const host = surface.current;
    if (!host) return;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute(
      'aria-label',
      `${label}. Drag to rotate. Arrow keys rotate; Home resets the view.`
    );
    canvas.title = 'Drag to rotate · Arrow keys turn · Home resets';
    canvas.tabIndex = variant === 'blueprint' ? -1 : 0;
    host.append(canvas);
    try {
      view.current = createModelView(canvas, variant, () => setFailed(true));
    } catch {
      // WebGL support is only known after initializing the mounted canvas.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
    }
    return () => {
      view.current?.dispose();
      view.current = undefined;
      canvas.remove();
    };
  }, [variant, label, attempt]);
  useEffect(() => {
    view.current?.update({ input, blueprint, frames, replayKey });
  }, [input, blueprint, frames, replayKey, variant, label, attempt]);
  return (
    <span
      className={`model-view model-${variant}`}
      style={
        variant === 'workshop'
          ? { backgroundImage: `url(${mountainWorkshop})` }
          : undefined
      }
      onPointerDown={(event) => {
        pointer.current = {
          x: event.clientX,
          y: event.clientY,
          dragged: false,
        };
      }}
      onPointerMove={(event) => {
        if (
          event.buttons &&
          Math.hypot(
            event.clientX - pointer.current.x,
            event.clientY - pointer.current.y
          ) > 5
        )
          pointer.current.dragged = true;
      }}
      onClickCapture={(event) => {
        if (pointer.current.dragged) {
          event.stopPropagation();
          event.preventDefault();
          pointer.current.dragged = false;
        }
      }}
    >
      <span ref={surface} className="model-surface" />
      {variant !== 'blueprint' && !failed && (
        <span className="model-hint" aria-hidden="true">
          Drag to rotate
        </span>
      )}
      {failed && (
        <span className="model-failure" role="alert">
          3D couldn’t load.
          {variant !== 'blueprint' && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setFailed(false);
                setAttempt((value) => value + 1);
              }}
            >
              Retry
            </button>
          )}
        </span>
      )}
    </span>
  );
};
