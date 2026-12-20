import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { Resources } from '../src/gameplay/Resources.js';
import { Terrain } from '../src/world/Terrain.js';

test('stack keeps the broad-phase ore pick and exact reusable respawn lifecycle', () => {
  const scene = new Scene();
  const resources = new Resources(scene, {emit(){}}, new Terrain());
  scene.updateMatrixWorld(true);
  const node = resources.nodes.find(n => n.type === 'iron');
  const hull = resources.meshes.find(m => m.userData.nodes.includes(node));
  const start = new Vector3(node.x, node.y + 4, node.z);
  const down = new Vector3(0, -1, 0);
  assert.equal(resources._meshByType.get('iron'), hull);
  assert.ok(resources._matrixScratch);
  // An identity-world pick must use the pruned instance path. The old picker
  // can produce the same answer but would run this full-hull raycast instead.
  for (const mesh of resources.meshes) mesh.raycast = () => assert.fail('unpruned full-hull raycast');
  assert.equal(resources.pick(start, down, 5)?.node, node);
  const sphere = hull.boundingSphere;
  const radius = sphere.radius;
  resources.restore([{id: node.id, remaining: 0}]);
  assert.ok(!node.alive);
  assert.notEqual(resources.pick(start, down, 5)?.node, node);
  resources.update(0, 1e6);
  resources.update(0, 2e6);
  assert.ok(node.alive);
  assert.equal(hull.boundingSphere, sphere);
  assert.equal(hull.boundingSphere.radius, radius);
  assert.equal(resources.pick(start, down, 5)?.node, node);
});
