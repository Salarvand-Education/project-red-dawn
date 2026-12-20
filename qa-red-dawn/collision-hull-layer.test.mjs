import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import { Resources } from '../src/gameplay/Resources.js';
import { Props } from '../src/world/Props.js';
import { Terrain } from '../src/world/Terrain.js';
import { COLLISION_HULL_LAYER } from '../src/world/CollisionLayers.js';

test('CPU ore and ridge hulls stay out of rendering without hiding their art', () => {
  const scene = new Scene();
  const terrain = new Terrain();
  const props = new Props(terrain);
  const resources = new Resources(scene, {emit(){}}, terrain);
  scene.add(props.group);
  scene.updateMatrixWorld(true);
  const camera = new PerspectiveCamera();
  const ridge = props.group.getObjectByName('DistantRidges');
  for (const hull of [ridge, ...resources.meshes]) {
    assert.equal(hull.layers.test(camera.layers), false, hull.name);
    assert.equal(hull.children.length, 1);
    assert.equal(hull.children[0].layers.test(camera.layers), true, hull.name);
    assert.equal(hull.children[0].instanceMatrix, hull.instanceMatrix);
  }
  const ore = resources.nodes.find(node => node.type === 'iron');
  const origin = new Vector3(ore.x, ore.y + 4, ore.z);
  const direction = new Vector3(0, -1, 0);
  const ray = new Raycaster(origin, direction, 0, 5);
  assert.equal(ray.intersectObjects(resources.meshes.filter(mesh => mesh.visible), false).length, 0);
  ray.layers.set(COLLISION_HULL_LAYER);
  const hit = ray.intersectObjects(resources.meshes.filter(mesh => mesh.visible), false)[0];
  assert.equal(hit.object.userData.nodes[hit.instanceId], ore);
  assert.deepEqual(resources.pick(origin, direction, 5)?.point, hit.point);
});
