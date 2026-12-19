import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ORBIT_SAVE_KEY, OrbitStore, PRIME_WORLD } from '../src/core/OrbitStore.js';
import { OrbitSession } from '../src/core/OrbitSession.js';
import { memoryStorage } from '../qa-red-dawn/harness.mjs';

const snapshot = (iron = 10) => ({ inventory: { items: { iron } }, terraforming: { stage: 0 } });
function storageRig() {
  const storage = memoryStorage();
  let next = Promise.resolve();
  const locks = { request(_, action) {
    const result = next.then(action); next = result.catch(() => {}); return result;
  } };
  return { storage, locks };
}

test('queued autosaves complete before launch and cannot resume simulation while in orbit', async () => {
  const store = new OrbitStore(storageRig());
  const session = new OrbitSession(store);
  assert.equal(await session.read(), null);
  await session.create(snapshot());
  assert.equal(session.canPlay, true);
  const autosave = session.save(snapshot(11));
  const launch = session.launch({ snapshot: snapshot(12), cargo: { iron: 4 }, blueprintPolicy: 'keep' });
  assert.equal((await autosave).revision, 1);
  const flight = await launch;
  assert.equal(session.canPlay, false);
  assert.equal(flight.revision, 2);
  assert.equal(flight.worlds[PRIME_WORLD].snapshot.inventory.items.iron, 8);
  await session.settle('abort');
  assert.equal(session.canPlay, true);
  assert.equal(session.state.worlds[PRIME_WORLD].snapshot.inventory.items.iron, 12);
});

test('ambiguous launch pauses the session until it reloads the committed transfer', async () => {
  const { storage, locks } = storageRig();
  let fail = false;
  const store = new OrbitStore({ locks, storage: { getItem: storage.getItem, setItem(key, data) {
    storage.setItem(key, data);
    if (fail) { fail = false; throw Error('transport interrupted after commit'); }
  } } });
  const session = new OrbitSession(store);
  await session.create(snapshot());
  fail = true;
  const launch = session.launch({ snapshot: snapshot(), cargo: { iron: 3 } });
  const lateSave = session.save(snapshot());
  await assert.rejects(launch, /after commit/);
  await assert.rejects(lateSave, { code: 'recovery-required' });
  assert.equal(session.requiresRead, true);
  assert.equal(session.canPlay, false);
  const flight = await session.read();
  assert.deepEqual(flight.transfer.cargo, { iron: 3 });
  assert.deepEqual(flight, JSON.parse(storage.getItem(ORBIT_SAVE_KEY)));
  await session.settle('abort');
  assert.equal(session.canPlay, true);
  assert.deepEqual(session.state.worlds[PRIME_WORLD].snapshot, snapshot());
});

test('bad cargo leaves the editable manifest active; a stale write requires a user recovery read', async () => {
  const deps = storageRig(), store = new OrbitStore(deps), writer = new OrbitStore(deps);
  const session = new OrbitSession(store);
  const start = await session.create(snapshot());
  await assert.rejects(session.launch({ snapshot: snapshot(), cargo: { iron: 12 } }), { code: 'baggage' });
  assert.equal(session.requiresRead, false);
  assert.equal(session.canPlay, true);
  const other = await writer.saveWorld({ revision: start.revision, world: PRIME_WORLD, snapshot: snapshot(7) });
  await assert.rejects(session.save(snapshot(30)), { code: 'stale' });
  assert.equal(session.canPlay, false);
  assert.deepEqual(await session.read(), other);
  assert.equal(session.canPlay, true);
});
