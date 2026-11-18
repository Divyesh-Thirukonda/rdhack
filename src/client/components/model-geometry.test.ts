/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import {
  scanTransform,
  trackTube,
  buildModel,
  disposeModel,
} from './model-geometry.ts';
import { scanBasis, scanPoint, SCAN_EXTENT } from '../../shared/geometry.ts';
import type { Blueprint } from '../../shared/api.ts';

void test('3D scan corners and normal match the measurement plane at every orientation', () => {
  for (const yaw of [0, 47, 180, 359])
    for (const pitch of [-90, -30, 0, 60, 90])
      for (const offset of [-1, 0, 0.7]) {
        const input = { tool: 'scan', yaw, pitch, offset } satisfies Parameters<
          typeof scanTransform
        >[0];
        const transform = scanTransform(input),
          basis = scanBasis(input);
        for (const u of [-SCAN_EXTENT, SCAN_EXTENT])
          for (const v of [-SCAN_EXTENT, SCAN_EXTENT]) {
            const drawn = new Vector3(u, v, 0)
              .applyQuaternion(transform.rotation)
              .add(transform.position);
            const measured = new Vector3(...scanPoint(basis, u, v));
            assert.ok(drawn.distanceTo(measured) < 1e-10);
          }
        const normal = new Vector3(0, 0, 1).applyQuaternion(transform.rotation);
        assert.ok(normal.distanceTo(new Vector3(...basis.normal)) < 1e-10);
      }
});

void test('3D track tubes meet the exact endpoints used by the puzzle physics', () => {
  const target: Blueprint = {
    id: 'fixture',
    name: 'Fixture',
    home: 'a',
    nodes: [
      { id: 'a', position: [0, 0, -0.6] },
      { id: 'b', position: [0.2, 0.3, 0.1] },
      { id: 'c', position: [-0.4, -0.6, 0.8] },
    ],
    edges: [
      { id: 'ab', from: 'a', to: 'b', radius: 0.085 },
      { id: 'bc', from: 'b', to: 'c', radius: 0.1 },
    ],
  };
  for (const edge of target.edges) {
    const a = target.nodes.find((node) => node.id === edge.from)?.position;
    const b = target.nodes.find((node) => node.id === edge.to)?.position;
    assert.ok(a && b);
    const tube = trackTube(a, b, edge.radius);
    const length = tube.geometry.parameters.height;
    const start = new Vector3(0, -length / 2, 0)
      .applyQuaternion(tube.quaternion)
      .add(tube.position);
    const end = new Vector3(0, length / 2, 0)
      .applyQuaternion(tube.quaternion)
      .add(tube.position);
    assert.ok(start.distanceTo(new Vector3(...a)) < 1e-10);
    assert.ok(end.distanceTo(new Vector3(...b)) < 1e-10);
    assert.equal(tube.geometry.parameters.radiusTop, edge.radius);
    tube.geometry.dispose();
    tube.material.dispose();
  }
  const sealed = buildModel({ tool: 'scan', yaw: 0, pitch: 0, offset: 0.4 });
  assert.equal(sealed.bead, undefined);
  const revealed = buildModel(undefined, target);
  assert.ok(revealed.bead);
  disposeModel(sealed.group);
  disposeModel(revealed.group);
});
