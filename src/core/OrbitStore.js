import { BALANCE } from '../gameplay/TerraformBalance.js';
import { RESOURCE_IDS, CONSUMABLE_IDS } from '../player/Inventory.js';
import { DESTINATIONS, PRIME_WORLD, WORLDS } from '../world/OrbitDestinations.js';
export { PRIME_WORLD, RELAY_WORLD, VESPER_WORLD, WORLDS } from '../world/OrbitDestinations.js';

export const ORBIT_SAVE_KEY = 'project-red-dawn:campaign:orbit:v1';
export const BAGGAGE = Object.freeze({
  items: Object.freeze([...RESOURCE_IDS, ...CONSUMABLE_IDS]), stackKinds: 6, totalUnits: 24,
});
const STACK_LIMIT = 999; // Must match Inventory; landing must never silently clamp cargo.
const SCHEMA = 1;
const copy = (x) => structuredClone(x);
const record = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const worldId = (x) => WORLDS.includes(x);
const plans = (ids) => Array.isArray(ids) && ids.every(id => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,95}$/.test(id));
const known = (ids) => [...new Set(ids)].sort();
const validCounts = (items) => record(items) && Object.values(items).every(count => Number.isInteger(count) && count >= 0 && count <= STACK_LIMIT);
const validSnapshot = (snapshot) => record(snapshot) && validCounts(snapshot.inventory?.items);
const validRevision = (rev) => Number.isSafeInteger(rev) && rev >= 0;
const validPolicy = (policy) => policy === 'keep' || policy === 'reset';

export class OrbitError extends Error {
  constructor(code, message) { super(message); this.name = 'OrbitError'; this.code = code; }
}
function requireState(ok, code, message) { if (!ok) throw new OrbitError(code, message); }

function validatedCargo(items) {
  requireState(validCounts(items), 'baggage', 'Baggage quantities must be whole stack counts.');
  const entries = Object.entries(items);
  requireState(entries.every(([id, count]) => BAGGAGE.items.includes(id) && count > 0), 'baggage', 'Only registered resources and consumables with positive counts can travel.');
  requireState(entries.length <= BAGGAGE.stackKinds && entries.reduce((n, [, count]) => n + count, 0) <= BAGGAGE.totalUnits,
    'baggage', 'Baggage is limited to 6 kinds and 24 total units.');
  return Object.fromEntries(entries);
}

// Fresh worlds never receive physical goods on arrival.
function newWorld(id) {
  return {
    snapshot: {
      player: { jetpackUnlocked: false, ...(DESTINATIONS[id].arrivalYaw === undefined ? {} : { yaw: DESTINATIONS[id].arrivalYaw }) },
      stats: { oxygen: 100, hydration: 100, health: 100 },
      environment: { dayTime: BALANCE.day.startsAt, dayCount: 1 },
      inventory: { items: {} }, buildings: [], resources: [],
      terraform: { schema: 1, stage: 0, values: {}, surveyDone: false, fieldJobsDone: [] },
      expeditions: { schema: 1, active: null, progress: {} },
    },
    localBlueprints: [], importedBlueprints: [],
  };
}

function credit(world, items) {
  const inventory = world.snapshot.inventory.items;
  for (const [id, count] of Object.entries(items)) {
    const total = (Object.hasOwn(inventory, id) ? inventory[id] : 0) + count;
    requireState(total <= STACK_LIMIT, 'capacity', `There is no room for ${id} at the destination.`);
    inventory[id] = total;
  }
}

function validate(document) {
  const validWorld = (world) => record(world) && validSnapshot(world.snapshot) && plans(world.localBlueprints) && plans(world.importedBlueprints);
  requireState(record(document) && document.schema === SCHEMA && validRevision(document.revision) &&
    record(document.worlds) && Object.keys(document.worlds).every(worldId) &&
    Object.values(document.worlds).every(validWorld) && validWorld(document.worlds[PRIME_WORLD]), 'invalid-save', 'Orbit save is invalid or unsupported.');
  const transfer = document.transfer;
  if (transfer === null) {
    requireState(worldId(document.activeWorld) && validWorld(document.worlds[document.activeWorld]), 'invalid-save', 'Active world is missing.');
  } else {
    requireState(document.activeWorld === null && record(transfer) && transfer.id === document.revision &&
      worldId(transfer.from) && validWorld(document.worlds[transfer.from]) && worldId(transfer.to) && transfer.from !== transfer.to &&
      validPolicy(transfer.blueprintPolicy), 'invalid-save', 'Orbit transfer is invalid.');
    validatedCargo(transfer.cargo);
  }
  return document;
}

// Each transition commits one whole document. Web Locks serializes revision checks and writes across tabs.
// The old solo slot is never mutated; this is an opt-in campaign until the game adapter is wired.
export class OrbitStore {
  constructor({ storage = globalThis.localStorage, locks = globalThis.navigator?.locks } = {}) {
    requireState(storage && typeof locks?.request === 'function', 'storage-unavailable', 'Orbit requires writable browser storage and Web Locks.');
    this.storage = storage;
    this.locks = locks;
  }

  read() {
    return this.locks.request(ORBIT_SAVE_KEY, () => this.#load());
  }

  #load() {
    const raw = this.storage.getItem(ORBIT_SAVE_KEY);
    if (raw === null) return null;
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { throw new OrbitError('invalid-save', 'Orbit save is not valid JSON.'); }
    return validate(parsed);
  }

  #write(document) {
    const raw = JSON.stringify(document);
    const persisted = validate(JSON.parse(raw));
    this.storage.setItem(ORBIT_SAVE_KEY, raw);
    return persisted;
  }

  create(primeSnapshot, { learnedBlueprints = [] } = {}) {
    const snapshot = copy(primeSnapshot);
    const learned = copy(learnedBlueprints);
    return this.locks.request(ORBIT_SAVE_KEY, () => {
      requireState(this.#load() === null, 'already-exists', 'An orbit campaign already exists.');
      requireState(validSnapshot(snapshot) && plans(learned), 'invalid-snapshot', 'Prime needs a complete snapshot with valid item stacks.');
      return this.#write({ schema: SCHEMA, revision: 0, activeWorld: PRIME_WORLD, transfer: null,
        worlds: { [PRIME_WORLD]: { snapshot, localBlueprints: known(learned), importedBlueprints: [] } } });
    });
  }

  #change(revision, update) {
    return this.locks.request(ORBIT_SAVE_KEY, () => {
      const document = this.#load();
      requireState(document && document.revision === revision, 'stale', 'The campaign changed. Reload it before taking another action.');
      requireState(revision < Number.MAX_SAFE_INTEGER, 'invalid-save', 'Orbit revision limit reached.');
      document.revision++;
      update(document);
      return this.#write(document);
    });
  }

  #capture(document, world, snapshot, learned) {
    requireState(document.transfer === null && document.activeWorld === world, 'not-active', 'Only the landed world can be saved.');
    requireState(validSnapshot(snapshot) && plans(learned), 'invalid-snapshot', 'The active world snapshot is incomplete.');
    const state = document.worlds[world];
    state.snapshot = snapshot;
    state.localBlueprints = known([...state.localBlueprints, ...learned]);
    state.importedBlueprints = state.importedBlueprints.filter(id => !state.localBlueprints.includes(id));
    return state;
  }

  saveWorld({ revision, world, snapshot, learnedBlueprints = [] }) {
    const nextSnapshot = copy(snapshot), learned = copy(learnedBlueprints);
    return this.#change(revision, document => this.#capture(document, world, nextSnapshot, learned));
  }

  launch({ revision, from, to, snapshot, cargo = {}, blueprintPolicy = 'keep', learnedBlueprints = [] }) {
    const nextSnapshot = copy(snapshot), packed = copy(cargo), learned = copy(learnedBlueprints);
    return this.#change(revision, document => {
      requireState(worldId(to) && to !== from, 'invalid-destination', 'Choose a different registered destination.');
      requireState(validPolicy(blueprintPolicy), 'blueprints', 'Choose keep or reset for imported blueprints.');
      const source = this.#capture(document, from, nextSnapshot, learned);
      const items = validatedCargo(packed);
      credit(copy(document.worlds[to] ?? newWorld(to)), items); // Capacity preflight before debit.
      for (const [id, count] of Object.entries(items)) {
        const own = source.snapshot.inventory.items;
        requireState(Object.hasOwn(own, id) && own[id] >= count, 'baggage', `There is not enough ${id} to pack.`);
        own[id] -= count;
        if (own[id] === 0) delete own[id];
      }
      document.activeWorld = null;
      document.transfer = { id: document.revision, from, to, cargo: items, blueprintPolicy };
    });
  }

  settle({ revision, transferId, action }) {
    return this.#change(revision, document => {
      const trip = document.transfer;
      requireState(trip && trip.id === transferId, 'wrong-transfer', 'The selected orbit transfer is no longer open.');
      requireState(action === 'land' || action === 'abort', 'invalid-action', 'Choose land or abort.');
      const source = document.worlds[trip.from];
      const destination = action === 'land' ? trip.to : trip.from;
      const world = document.worlds[destination] ?? newWorld(destination);
      credit(world, trip.cargo);
      if (action === 'land') {
        world.importedBlueprints = trip.blueprintPolicy === 'keep'
          ? known([...world.importedBlueprints, ...source.localBlueprints, ...source.importedBlueprints])
            .filter(id => !world.localBlueprints.includes(id)) : [];
      }
      document.worlds[destination] = world;
      document.activeWorld = destination;
      document.transfer = null;
    });
  }
}
