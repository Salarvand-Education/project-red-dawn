import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene, Vector3 } from 'three';
import { EventBus } from '../src/core/EventBus.js';
import { Resources, RESOURCE_TYPES } from '../src/gameplay/Resources.js';
import { VESPER_ORE, VesperTerrain } from '../src/world/VesperTerrain.js';
import { Terrain } from '../src/world/Terrain.js';
import { LandingPod, POD } from '../src/world/LandingPod.js';
import { Props } from '../src/world/Props.js';
import { createSolidWorld } from '../src/world/SolidWorld.js';

const populate = (terrain, profile = null) => {
  const scene = new Scene();
  const resources = new Resources(scene, new EventBus(), terrain, profile ? { oreProfile: profile } : undefined);
  scene.updateMatrixWorld(true);
  return resources;
};

test('adapter places deterministic, namespaced ore and retains every base resource type', () => {
  const world = new VesperTerrain();
  const vesper = populate(world, VESPER_ORE), next = populate(world, VESPER_ORE), prime = populate(new Terrain());
  for (const [type, anchors] of Object.entries(VESPER_ORE.authoredSites)) {
    const group = vesper.nodes.filter(node => node.type === type);
    assert.equal(group.length, RESOURCE_TYPES[type].count);
    assert.deepEqual(group.slice(0, anchors.length).map(({ x, z }) => ({ x, z })), anchors);
    assert.equal(group[0].id, `vesper:${type}_0`);
    assert.ok(prime.nodes.some(node => node.id === `${type}_0`));
  }
  assert.deepEqual(vesper.nodes.map(({ id, x, z }) => [id, x, z]), next.nodes.map(({ id, x, z }) => [id, x, z]));
  assert.equal(vesper.nodes.filter(node => node.id.startsWith('vesper:')).length, vesper.nodes.length);
});

test('the assembled collision scene has a walkable approach and a reachable mineable ray to Vesper ice', () => {
  const terrain = new VesperTerrain(), ore = populate(terrain, VESPER_ORE), node = ore.nodes.find(n => n.id === 'vesper:ice_0');
  const collision = createSolidWorld(new LandingPod(), new Props(terrain), ore, () => []);
  const start = [POD.spawn.x, Math.round(POD.spawn.z)];
  const queue = [start], visited = new Set([start.join(',')]);
  let found;
  for (let cursor = 0; cursor < queue.length && !found; cursor++) {
    const [x, z] = queue[cursor];
    if (Math.hypot(x - node.x, z - node.z) <= 4.1) {
      const eye = new Vector3(x, terrain.getHeightAt(x, z) + 1.7, z);
      const direction = new Vector3(node.x, node.y + .48, node.z).sub(eye).normalize();
      found = ore.pick(eye, direction)?.node === node ? [x, z] : null;
    }
    for (const [dx, dz] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const nx = x + dx, nz = z + dz, key = `${nx},${nz}`;
      if (nx < -8 || nx > 32 || nz < -46 || nz > 16 || visited.has(key)) continue;
      let pass = true;
      for (let n = 1; n <= 4; n++) {
        const t = n / 4, last = t - .25;
        const px = x + dx * t, pz = z + dz * t;
        if (terrain.getSlopeAt(px, pz) > 1.15 || collision(x + dx * last, z + dz * last, px, pz)) { pass = false; break; }
      }
      if (!pass) continue;
      visited.add(key); queue.push([nx, nz]);
    }
  }
  assert.ok(found, 'the pod has a path through actual collision to a mineable ice node');
  assert.deepEqual(ore.mine(node, 1), { ok: true, depleted: false });
  const save = ore.serialize();
  assert.deepEqual(save, [{ id: 'vesper:ice_0', remaining: node.max - 1 }]);
  const next = populate(terrain, VESPER_ORE), prime = populate(new Terrain());
  next.restore(save); prime.restore(save);
  assert.deepEqual(next.serialize(), save);
  assert.deepEqual(prime.serialize(), []);
});
