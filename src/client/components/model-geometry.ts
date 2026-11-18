import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type {
  Blueprint,
  ExperimentInput,
  ScanInput,
  Vec3,
} from '../../shared/api.ts';
import {
  direction,
  magnetPosition,
  scanBasis,
  SCAN_EXTENT,
} from '../../shared/geometry.ts';
import { buildObjectModel } from './object-geometry.ts';

export const scanTransform = (input: ScanInput) => {
  const basis = scanBasis(input);
  return {
    position: new Vector3(...basis.origin),
    rotation: new Quaternion().setFromRotationMatrix(
      new Matrix4().makeBasis(
        new Vector3(...basis.u),
        new Vector3(...basis.v),
        new Vector3(...basis.normal)
      )
    ),
  };
};

function material(color: string, opacity = 1) {
  return new MeshStandardMaterial({
    color,
    roughness: 0.8,
    metalness: 0.08,
    flatShading: true,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity === 1,
  });
}
function box(size: Vec3, position: Vec3, color: string, opacity = 1) {
  const mesh = new Mesh(new BoxGeometry(...size), material(color, opacity));
  mesh.position.set(...position);
  return mesh;
}
function outline(geometry: BufferGeometry, color: string) {
  return new LineSegments(
    new EdgesGeometry(geometry),
    new LineBasicMaterial({ color })
  );
}
export function trackTube(a: Vec3, b: Vec3, radius: number) {
  const start = new Vector3(...a),
    end = new Vector3(...b);
  const delta = end.clone().sub(start);
  const mesh = new Mesh(
    new CylinderGeometry(radius, radius, delta.length(), 8),
    material('#8b62b6')
  );
  mesh.position.copy(start.add(end).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
  return mesh;
}

export function buildModel(
  input?: ExperimentInput,
  blueprint?: Blueprint,
  workshop = false
) {
  const group = new Group();
  if (blueprint?.object) {
    group.add(buildObjectModel(blueprint.object));
    return { group, bead: undefined };
  }
  const transparent = !!blueprint || input?.tool === 'scan';
  const cube = box(
    [2, 2, 2],
    [0, 0, 0],
    '#a07acb',
    blueprint ? 0.035 : workshop ? 1 : transparent ? 0.4 : 1
  );
  group.add(cube, outline(cube.geometry, blueprint ? '#b9a4cf' : '#785395'));
  if (!blueprint) {
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [-1, 1])
          group.add(box([0.13, 0.13, 0.13], [x, y, z], '#f6cb74'));
    if (workshop) {
      for (const y of [-0.7, 0.7]) {
        group.add(
          box([2.02, 0.035, 2.02], [0, y, 0], '#9c7bbb', transparent ? 0.2 : 1)
        );
      }
      group.add(box([0.22, 0.28, 0.06], [0, 0, 1.04], '#ffdc85'));
    }
  }
  let bead: Mesh<SphereGeometry, MeshStandardMaterial> | undefined;
  if (blueprint) {
    const nodes = new Map(
      blueprint.nodes.map((node) => [node.id, node.position])
    );
    for (const edge of blueprint.edges) {
      const a = nodes.get(edge.from),
        b = nodes.get(edge.to);
      if (a && b) group.add(trackTube(a, b, edge.radius));
    }
    for (const node of blueprint.nodes) {
      const joint = new Mesh(
        new SphereGeometry(0.085, 8, 6),
        material('#a97dcc')
      );
      joint.position.set(...node.position);
      group.add(joint);
    }
    const home = nodes.get(blueprint.home);
    if (home) {
      bead = new Mesh(new SphereGeometry(0.11, 10, 8), material('#ffc34f'));
      bead.position.set(...home);
      // Keep the bead readable when it travels inside the channel's surface.
      bead.material.depthTest = false;
      bead.renderOrder = 3;
      group.add(bead);
    }
  } else if (input?.tool === 'scan') {
    const transform = scanTransform(input);
    const planeGroup = new Group();
    planeGroup.position.copy(transform.position);
    planeGroup.quaternion.copy(transform.rotation);
    const plane = new Mesh(
      new PlaneGeometry(SCAN_EXTENT * 2, SCAN_EXTENT * 2),
      new MeshBasicMaterial({
        color: '#f6ba52',
        opacity: 0.3,
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
        depthTest: false,
      })
    );
    plane.renderOrder = 5;
    planeGroup.add(plane);
    for (const side of [-SCAN_EXTENT, SCAN_EXTENT]) {
      for (const vertical of [false, true]) {
        const border = new Mesh(
          new BoxGeometry(
            vertical ? 0.025 : SCAN_EXTENT * 2,
            vertical ? SCAN_EXTENT * 2 : 0.025,
            0.025
          ),
          new MeshBasicMaterial({ color: '#ba7624', depthTest: false })
        );
        border.position.set(vertical ? side : 0, vertical ? 0 : side, 0);
        border.renderOrder = 6;
        planeGroup.add(border);
      }
    }
    const corner = box(
      [0.12, 0.12, 0.045],
      [-SCAN_EXTENT, SCAN_EXTENT, 0],
      '#e85b9b'
    );
    corner.material.depthTest = false;
    corner.renderOrder = 7;
    planeGroup.add(corner);
    group.add(planeGroup);
  } else if (input?.tool === 'tilt') {
    const target = direction(input.yaw, input.pitch).map((n) => n * 1.5);
    const end: Vec3 = [target[0] ?? 0, target[1] ?? 0, target[2] ?? 0];
    const arrow = trackTube([0, 0, 0], end, 0.04);
    arrow.material.color.set('#f5af40');
    arrow.renderOrder = 3;
    arrow.material.depthTest = false;
    group.add(arrow);
    const tip = box([0.18, 0.18, 0.18], end, '#ffe58c');
    tip.material.depthTest = false;
    tip.renderOrder = 3;
    group.add(tip);
  } else if (input?.tool === 'magnet') {
    const position = magnetPosition(input);
    const magnet = new Group();
    magnet.position.set(...position);
    const normal = new Vector3(...position).normalize();
    magnet.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), normal);
    magnet.add(box([0.3, 0.1, 0.12], [0, 0.14, 0.05], '#dc6a96'));
    for (const x of [-0.1, 0.1]) {
      magnet.add(box([0.1, 0.25, 0.12], [x, -0.02, 0.05], '#dc6a96'));
      magnet.add(box([0.1, 0.08, 0.12], [x, -0.14, 0.05], '#ffedc7'));
    }
    group.add(magnet);
  }
  return { group, bead };
}

export function disposeModel(group: Group) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<
    MeshStandardMaterial | MeshBasicMaterial | LineBasicMaterial
  >();
  group.traverse((object) => {
    if (object instanceof Mesh || object instanceof LineSegments) {
      geometries.add(object.geometry);
      for (const mat of Array.isArray(object.material)
        ? object.material
        : [object.material])
        materials.add(mat);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((mat) => mat.dispose());
  group.clear();
}
