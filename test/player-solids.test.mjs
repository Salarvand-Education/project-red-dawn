import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { Terrain } from '../src/world/Terrain.js';
import { Props } from '../src/world/Props.js';
import { LandingPod } from '../src/world/LandingPod.js';
import { Resources } from '../src/gameplay/Resources.js';
import { createSolidWorld } from '../src/world/SolidWorld.js';
import { EventBus } from '../src/core/EventBus.js';

const terrain = new Terrain();
const props = new Props(terrain);
const pod = new LandingPod();
const createFixture = () => {
  const resources = new Resources(new Scene(), new EventBus(), terrain);
  const buildings = [];
  return { resources, buildings, blocked: createSolidWorld(pod, props, resources, () => buildings) };
};

test('a visible ore blocks; old overlaps can leave; a mined ore stops blocking and respawn reblocks it', () => {
  const { resources, blocked } = createFixture();
  const ore = resources.nodes.find(n => n.id === 'iron_1');
  const { x, z } = ore;
  assert.equal(blocked(x, z + 2, x, z + 1.44), true);
  assert.equal(blocked(x, z + .3, x, z + .7), false);
  assert.equal(blocked(x, z + .7, x, z + .3), true);
  while (ore.alive) resources.mine(ore, 0);
  assert.equal(blocked(x, z + 2, x, z + 1.44), false);
  resources.update(.05, ore.respawnAt + 1);
  assert.equal(blocked(x, z + 2, x, z + 1.44), true);
  const future = resources.meshes.find(m => !m.visible && m.userData.nodes.length);
  const n = future.userData.nodes[0];
  assert.equal(blocked(n.x, n.z + 1.35, n.x, n.z + .6), false);
  resources.setStage(5);
  assert.equal(blocked(n.x, n.z + 1.35, n.x, n.z + .6), true);
});

test('solid pod furniture, lander gear and machine edges; open doorway and removal remain passable', () => {
  const { buildings, blocked } = createFixture();
  assert.equal(blocked(0, 4.52, 0, 4.2), false);
  assert.equal(blocked(0, 3.6, 0, 3.45), false);
  assert.equal(blocked(0, -2.7, 0, -3), true);
  assert.equal(blocked(2.05, -0.65, 2.05, -1.04), true);
  const leg = 5.6 / Math.SQRT2;
  assert.equal(blocked(leg, leg + .85, leg, leg + .5), true);
  buildings.push({ x: 0, z: 9.5, radius: 1.5, blockRadius: 1 });
  assert.equal(blocked(0, 11.6, 0, 11), true);
  buildings.pop();
  assert.equal(blocked(0, 11.6, 0, 11), false);
});

test('a visible large prop blocks without marking nearby terrain solid', () => {
  const { blocked } = createFixture();
  const m = props.group.children.find(p => p.name.startsWith('Rocks_'));
  const a = m.instanceMatrix.array;
  let verified = false;
  for (let i = 0; i < m.count * 16; i += 16) {
    const r = Math.sqrt(Math.hypot(a[i], a[i+1], a[i+2]) * Math.hypot(a[i+8], a[i+9], a[i+10])) * .83;
    if (r < 1 || Math.hypot(a[i+12], a[i+14]) > 74) continue;
    const x = a[i+12], z = a[i+14];
    if (blocked(x, z + r + .9, x, z + r + .6)) continue;
    assert.equal(blocked(x, z + r + .6, x, z + r + .12), true);
    verified = true;
    break;
  }
  assert.ok(verified);
});
