import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ORBIT_SAVE_KEY, OrbitStore, PRIME_WORLD, RELAY_WORLD } from '../src/core/OrbitStore.js';
import { createGame, memoryStorage } from '../qa-red-dawn/harness.mjs';

function rig() {
  const storage = memoryStorage();
  let next = Promise.resolve(), fault;
  const locks = { request(key, cb) {
    assert.equal(key, ORBIT_SAVE_KEY);
    const hold = next.then(cb);
    next = hold.catch(() => {});
    return hold;
  } };
  const port = { getItem: storage.getItem, setItem(key, value) {
    const result = fault;
    fault = null;
    if (result === 'before') throw Error('storage write failed');
    storage.setItem(key, value);
    if (result === 'after') throw Error('tab interrupted after durable write');
  } };
  return { storage, reload: () => new OrbitStore({ locks, storage: port }), fail: (kind) => { fault = kind; } };
}
const world = (state, id) => state.worlds[id].snapshot;
function fixture(items) { return { inventory: { items }, terraform: { stage: 0 }, buildings: [] }; }
function totals(state) {
  const inventories = Object.values(state.worlds).map(({ snapshot }) => snapshot.inventory.items);
  inventories.push(state.transfer?.cargo ?? {});
  const result = {};
  for (const items of inventories) for (const [id, count] of Object.entries(items)) result[id] = (result[id] ?? 0) + count;
  return result;
}
const capture = (game) => ({
  player: { x: game.camera.position.x, z: game.camera.position.z, jetpackUnlocked: true },
  environment: game.environment.getTime(), stats: game.stats.serialize(), inventory: game.inventory.serialize(),
  buildings: game.build.serialize(), resources: game.resources.serialize(), terraform: game.terra.serialize(),
  expeditions: { schema: 1, active: null, progress: {} },
});
function restore(snapshot) {
  const game = createGame();
  game.inventory.restore(snapshot.inventory);
  game.build.restore(snapshot.buildings);
  game.resources.restore(snapshot.resources);
  game.terra.restore(snapshot.terraform);
  game.stats.restore(snapshot.stats);
  return game;
}

// Exercises actual serialized world data. The relay is a fresh world, not a renamed copy of Prime.
test('interrupted two-way trip conserves every stack and keeps both worlds detached', async () => {
  const r = rig(), start = r.reload();
  const prime = createGame();
  assert.equal(prime.place('wind_turbine', 13, 12), true);
  prime.build.placeAt('drill_t1', 20, 12);
  prime.advance(10, { simulateSurvival: false });
  prime.environment.dayCount = 3;
  prime.resources.restore([{ id: 'iron_0', remaining: 1 }]);
  assert.ok(prime.terra.values.pressure > 0);
  const original = capture(prime);
  const first = await start.create(original, { learnedBlueprints: ['prime_plan'] });
  const before = totals(first);
  const flight = await start.launch({ revision: first.revision, from: PRIME_WORLD, to: RELAY_WORLD,
    snapshot: original, cargo: { iron: 3, oxygen_capsule: 1 } });
  assert.equal(flight.activeWorld, null);
  assert.equal(flight.worlds[RELAY_WORLD], undefined);
  assert.deepEqual(totals(flight), before);
  const reboot = r.reload();
  assert.deepEqual(await reboot.read(), flight);
  const request = { revision: flight.revision, transferId: flight.transfer.id, action: 'land' };
  const landed = await reboot.settle(request);
  await assert.rejects(start.settle(request), { code: 'stale' });
  assert.deepEqual(totals(landed), before);
  assert.deepEqual(world(landed, RELAY_WORLD).buildings, []);
  assert.deepEqual(landed.worlds[RELAY_WORLD].importedBlueprints, ['prime_plan']);
  assert.equal(world(landed, RELAY_WORLD).player.jetpackUnlocked, false);
  assert.equal(world(landed, RELAY_WORLD).environment.dayCount, 1);
  assert.deepEqual(world(landed, PRIME_WORLD).terraform, original.terraform);
  const relay = restore(world(landed, RELAY_WORLD));
  assert.equal(relay.terra.values.pressure, 0);
  relay.build.placeAt('wind_turbine', -12, -12);
  relay.resources.restore([{ id: 'titanium_0', remaining: 1 }]);
  const relaySave = { ...capture(relay), ...Object.fromEntries(['player', 'expeditions', 'environment'].map(k => [k, world(landed, RELAY_WORLD)[k]])) };
  const back = await reboot.launch({ revision: landed.revision, from: RELAY_WORLD, to: PRIME_WORLD, snapshot: relaySave,
    blueprintPolicy: 'reset', learnedBlueprints: ['relay_plan'], cargo: { iron: 3, oxygen_capsule: 1 } });
  assert.deepEqual(await r.reload().read(), back);
  const home = await r.reload().settle({ revision: back.revision, transferId: back.transfer.id, action: 'land' });
  assert.deepEqual(world(home, PRIME_WORLD), original, 'round-tripped snapshot must match byte for byte after content normalization');
  assert.deepEqual(world(home, RELAY_WORLD), { ...relaySave, inventory: { items: {} } });
  assert.deepEqual(totals(home), before);
  assert.equal(home.activeWorld, PRIME_WORLD);
  assert.deepEqual(home.worlds[PRIME_WORLD].localBlueprints, ['prime_plan']);
  assert.deepEqual(home.worlds[PRIME_WORLD].importedBlueprints, []);
  assert.deepEqual(home.worlds[RELAY_WORLD].localBlueprints, ['relay_plan']);
});

test('failed and ambiguous writes recover by reading the committed state, then abort once', async () => {
  const r = rig(), store = r.reload(), snapshot = fixture({ iron: 17, ice: 3 });
  const first = await store.create(snapshot);
  const launch = { revision: first.revision, from: PRIME_WORLD, to: RELAY_WORLD, snapshot, cargo: { iron: 1 } };
  r.fail('before');
  await assert.rejects(store.launch(launch), /storage write failed/);
  assert.deepEqual(await store.read(), first);
  r.fail('after');
  await assert.rejects(store.launch(launch), /after durable write/);
  const flight = await r.reload().read();
  assert.deepEqual(totals(flight), snapshot.inventory.items);
  await assert.rejects(store.launch(launch), { code: 'stale' });
  const settle = { revision: flight.revision, transferId: flight.transfer.id, action: 'abort' };
  r.fail('before');
  await assert.rejects(store.settle(settle), /storage write failed/);
  assert.deepEqual(await store.read(), flight);
  r.fail('after');
  await assert.rejects(store.settle(settle), /after durable write/);
  const restored = await r.reload().read();
  assert.deepEqual(world(restored, PRIME_WORLD), snapshot);
  assert.equal(restored.activeWorld, PRIME_WORLD);
  assert.equal(restored.transfer, null);
  assert.equal(restored.worlds[RELAY_WORLD], undefined);
  await assert.rejects(store.settle(settle), { code: 'stale' });
});

test('limits, insufficient inventory, overflow and competing saves cannot create or discard cargo', async () => {
  const r = rig(), store = r.reload(), snapshot = fixture({ iron: 999, jetpack: 1, water_bottle: 25 });
  const first = await store.create(snapshot);
  const launch = { revision: first.revision, from: PRIME_WORLD, to: RELAY_WORLD, snapshot };
  for (const cargo of [{ jetpack: 1 }, { water_bottle: 25 }, { ice: 1 }, { iron: 1.2 }, { iron: 0 },
    { iron: 1, ice: 1, cobalt: 1, titanium: 1, silicon: 1, magnesium: 1, water_bottle: 1 }]) {
    await assert.rejects(store.launch({ ...launch, cargo }), { code: 'baggage' });
    assert.deepEqual(await store.read(), first);
  }
  const reserved = await store.launch(launch);
  await assert.rejects(store.saveWorld({ revision: reserved.revision, world: PRIME_WORLD, snapshot }), { code: 'not-active' });
  const landed = await store.settle({ revision: reserved.revision, transferId: reserved.transfer.id, action: 'land' });
  const relay = fixture({ iron: 1 });
  const back = { revision: landed.revision, from: RELAY_WORLD, to: PRIME_WORLD, snapshot: relay };
  await assert.rejects(store.launch({ ...back, cargo: { iron: 1 } }), { code: 'capacity' });
  assert.deepEqual(await store.read(), landed);
  const [one, two] = await Promise.allSettled([
    store.launch(back),
    r.reload().saveWorld({ revision: landed.revision, world: RELAY_WORLD, snapshot: relay }),
  ]);
  assert.equal(one.status, 'fulfilled');
  assert.equal(two.reason.code, 'stale');
});

test('blueprint reset removes only imports on arrival and never rolls back terrain or learned plans', async () => {
  const r = rig(), store = r.reload();
  const snapshot = fixture({ iron: 2 });
  let state = await store.create(snapshot, { learnedBlueprints: ['from_prime'] });
  const fly = async (from, to, blueprintPolicy, learnedBlueprints) => {
    const t = await store.launch({ revision: state.revision, from, to, blueprintPolicy, learnedBlueprints, snapshot: world(state, from) });
    state = await store.settle({ revision: t.revision, transferId: t.transfer.id, action: 'land' });
  };
  await fly(PRIME_WORLD, RELAY_WORLD, 'keep', []);
  assert.deepEqual(state.worlds[RELAY_WORLD].importedBlueprints, ['from_prime']);
  await fly(RELAY_WORLD, PRIME_WORLD, 'keep', ['from_relay']);
  assert.deepEqual(state.worlds[PRIME_WORLD].importedBlueprints, ['from_relay']);
  const relayBefore = world(state, RELAY_WORLD);
  await fly(PRIME_WORLD, RELAY_WORLD, 'reset', []);
  assert.deepEqual(state.worlds[RELAY_WORLD].importedBlueprints, []);
  assert.deepEqual(state.worlds[RELAY_WORLD].localBlueprints, ['from_relay']);
  assert.deepEqual(world(state, RELAY_WORLD), relayBefore);
  assert.deepEqual(state.worlds[PRIME_WORLD].localBlueprints, ['from_prime']);
});

test('legacy save stays untouched, and invalid or newer campaign files fail closed', async () => {
  const { storage, reload } = rig();
  const existing = JSON.stringify(fixture({ iron: 5 }));
  storage.setItem('project-red-dawn:save:v1', existing);
  const store = reload();
  await store.create(JSON.parse(existing));
  assert.equal(storage.getItem('project-red-dawn:save:v1'), existing);
  await assert.rejects(store.create(JSON.parse(existing)), { code: 'already-exists' });
  for (const raw of ['{', '{"schema":9}']) {
    storage.setItem(ORBIT_SAVE_KEY, raw);
    await assert.rejects(store.read(), { code: 'invalid-save' });
    await assert.rejects(store.create(JSON.parse(existing)), { code: 'invalid-save' });
    assert.equal(storage.getItem(ORBIT_SAVE_KEY), raw);
  }
});
