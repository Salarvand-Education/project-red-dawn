import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OrbitStore, PRIME_WORLD, RELAY_WORLD, VESPER_WORLD } from '../src/core/OrbitStore.js';
import { VESPER_LANDMARKS, VESPER_ORE, VesperTerrain } from '../src/world/VesperTerrain.js';
import { Terrain } from '../src/world/Terrain.js';
import { POD } from '../src/world/LandingPod.js';
import { routesFrom } from '../src/world/OrbitDestinations.js';
import { reserveOrbitOre } from '../src/world/OrbitOreLayout.js';
import { RESOURCE_TYPES } from '../src/gameplay/Resources.js';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';
import { memoryStorage } from '../qa-red-dawn/harness.mjs';

const point = (terrain, { x, z }) => terrain.getSurfaceHeightAt(x, z);

test('authored terrain has a flat landing bench, traversable saddle, deep frost floor and a high Gale Rim', () => {
  const world = new VesperTerrain(), prime = new Terrain();
  assert.ok(Math.abs(point(world, POD.spawn)) < .02);
  assert.ok(world.getSlopeAt(POD.spawn.x, POD.spawn.z) < .1);
  assert.ok(point(world, VESPER_LANDMARKS.frostBasin) < -6);
  assert.ok(point(world, VESPER_LANDMARKS.galeRim) > 7);
  assert.ok(Math.abs(point(world, VESPER_LANDMARKS.frostBasin) - point(prime, VESPER_LANDMARKS.frostBasin)) > 4);
  assert.ok(Math.abs(point(world, VESPER_LANDMARKS.galeRim) - point(prime, VESPER_LANDMARKS.galeRim)) > 9);
  const corridor = [[0, 11.5], [8, 4], [11, -14], [12, -23], [16, -28], [18, -35], [26, -36]];
  for (let n = 1; n < corridor.length; n++) {
    const [x0, z0] = corridor[n - 1], [x1, z1] = corridor[n];
    for (let i = 0; i <= 20; i++) {
      const x = x0 + (x1 - x0) * i / 20, z = z0 + (z1 - z0) * i / 20;
      assert.ok(world.getSlopeAt(x, z) < 1.05, `saddle grade near ${x}, ${z}`);
      assert.ok(Math.abs(world.getSurfaceHeightAt(x, z) - world.getHeightAt(x, z)) < .25);
    }
  }
});

test('authored ore reserves its anchors before background placement and has accessible starter ore', () => {
  const terrain = new VesperTerrain();
  const ore = reserveOrbitOre(VESPER_ORE, BALANCE.mining, RESOURCE_TYPES, terrain);
  for (const type of ['iron', 'titanium', 'silicon']) {
    const first = ore.anchor(type, 0);
    assert.ok(Math.hypot(first.x - POD.spawn.x, first.z - POD.spawn.z) < 20);
    assert.equal(ore.permits(first.x, first.z), false);
    assert.ok(terrain.getSlopeAt(first.x, first.z) < .3);
  }
  for (const ice of VESPER_ORE.authoredSites.ice) {
    assert.ok(point(terrain, ice) < -5);
    assert.equal(ore.permits(ice.x, ice.z), false);
  }
  assert.throws(() => reserveOrbitOre({ authoredSites: { iron: [{ x: 0, z: 0 }] } }, BALANCE.mining, RESOURCE_TYPES, terrain), /Invalid authored deposit placement/);
});

test('Vesper gets a new world slot without migrating or overwriting a legacy Relay 01 slot', async () => {
  const storage = memoryStorage(), locks = { request: async (_, cb) => cb() };
  const store = new OrbitStore({ storage, locks });
  const start = await store.create({ inventory: { items: { iron: 3 } } });
  assert.deepEqual(routesFrom(start), [VESPER_WORLD]);
  const legacyTrip = await store.launch({ revision: start.revision, from: PRIME_WORLD, to: RELAY_WORLD, snapshot: start.worlds[PRIME_WORLD].snapshot });
  let state = await store.settle({ revision: legacyTrip.revision, transferId: legacyTrip.transfer.id, action: 'land' });
  const legacyWorld = { ...state.worlds[RELAY_WORLD].snapshot, resources: [{ id: 'ice_0', remaining: 1 }] };
  assert.deepEqual(routesFrom(state), [VESPER_WORLD, PRIME_WORLD]);
  const vesperTrip = await store.launch({ revision: state.revision, from: RELAY_WORLD, to: VESPER_WORLD, snapshot: legacyWorld });
  state = await store.settle({ revision: vesperTrip.revision, transferId: vesperTrip.transfer.id, action: 'land' });
  assert.deepEqual(state.worlds[RELAY_WORLD].snapshot, legacyWorld);
  assert.deepEqual(state.worlds[VESPER_WORLD].snapshot.resources, []);
  assert.deepEqual(state.worlds[VESPER_WORLD].snapshot.inventory.items, {});
  assert.ok(state.worlds[VESPER_WORLD].snapshot.player.yaw < -.5);
  assert.deepEqual(routesFrom(state), [PRIME_WORLD, RELAY_WORLD]);
});
