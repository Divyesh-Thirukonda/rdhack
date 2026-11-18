import {
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { ObjectModel, ObjectPart } from '../../shared/objects.ts';

export function partGeometry(part: ObjectPart) {
  if (part.shape === 'ellipsoid') return new SphereGeometry(1, 64, 40);
  if (part.shape === 'cylinder') return new CylinderGeometry(1, 1, 2, 96, 1);
  if (part.shape === 'torus') return new TorusGeometry(0.72, 0.28, 24, 96);
  if (part.shape === 'lathe') {
    const profile = part.profile.map((p) => new Vector2(...p));
    if (profile[0]) profile.push(profile[0].clone());
    return new LatheGeometry(profile, 96);
  }
  return new RoundedBoxGeometry(2, 2, 2, 3, 0.12);
}

export function buildObjectModel(model: ObjectModel) {
  const group = new Group();
  const materials = new Map<string, MeshStandardMaterial>();
  for (const part of model.parts) {
    let material = materials.get(part.color);
    if (!material) {
      material = new MeshStandardMaterial({
        color: part.color,
        roughness: 0.52,
        metalness: 0.16,
      });
      materials.set(part.color, material);
    }
    const mesh = new Mesh(partGeometry(part), material);
    mesh.position.set(...part.position);
    mesh.rotation.set(
      (part.rotation[0] * Math.PI) / 180,
      (part.rotation[1] * Math.PI) / 180,
      (part.rotation[2] * Math.PI) / 180
    );
    mesh.scale.set(...part.scale);
    group.add(mesh);
  }
  return group;
}
