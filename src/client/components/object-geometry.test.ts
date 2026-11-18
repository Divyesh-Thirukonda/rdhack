/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Matrix4, Mesh, Vector3 } from 'three';
import { buildObjectModel, partGeometry } from './object-geometry.ts';
import { rotationMatrix } from '../../shared/objects.ts';
import type { ObjectPart } from '../../shared/objects.ts';
import { disposeModel } from './model-geometry.ts';

void test('object scan transforms match the high-resolution renderer', () => {
  const part: ObjectPart = {
    shape: 'ellipsoid',
    position: [0.3, -0.2, 0.4],
    scale: [0.4, 0.2, 0.5],
    rotation: [37, -71, 122],
    color: '#aabbcc',
    profile: [],
  };
  const expected = new Matrix4().makeRotationFromEuler(
    new Euler(...part.rotation.map((n) => (n * Math.PI) / 180))
  );
  const actual = rotationMatrix(part.rotation);
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 3; col++)
      assert.ok(
        Math.abs(
          (expected.elements[col * 4 + row] ?? 0) - (actual[row * 3 + col] ?? 0)
        ) < 1e-12
      );
  const group = buildObjectModel({ parts: [part] });
  group.updateMatrixWorld(true);
  const mesh = group.children[0];
  assert.ok(mesh instanceof Mesh);
  assert.ok(mesh.geometry.index.count / 3 > 4000);
  const world = mesh.localToWorld(new Vector3(0, 1, 0));
  const check = new Vector3(0, part.scale[1], 0)
    .applyMatrix4(expected)
    .add(new Vector3(...part.position));
  assert.ok(world.distanceTo(check) < 1e-10);
  disposeModel(group);
});

void test('turned profiles close their surfaces with dense radial geometry', () => {
  const geometry = partGeometry({
    shape: 'lathe',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#ffffff',
    profile: [
      [0.8, -1],
      [1, -0.8],
      [1, 1],
      [0.8, 1],
      [0.8, -0.8],
    ],
  });
  assert.ok(geometry.index && geometry.index.count / 3 >= 900);
  geometry.computeBoundingBox();
  assert.ok(geometry.boundingBox);
  assert.equal(geometry.boundingBox.max.y, 1);
  assert.equal(geometry.boundingBox.min.y, -1);
  geometry.dispose();
});
