import { OrbitError, PRIME_WORLD, RELAY_WORLD } from './OrbitStore.js';

/** Queue requests from the same game, leaving cross-tab conflict detection to OrbitStore. */
export class OrbitSession {
  #state = null;
  #tail = Promise.resolve();
  #requiresRead = false;

  constructor(store) { this.store = store; }
  get state() { return this.#state; }
  get canPlay() { return !this.#requiresRead && Boolean(this.#state?.activeWorld); }
  get requiresRead() { return this.#requiresRead; }

  #run(operation, allowRead = false) {
    const pending = this.#tail.then(async () => {
      if (!allowRead && this.#requiresRead) throw new OrbitError('recovery-required', 'Read the saved campaign before taking another action.');
      try {
        this.#state = await operation(this.#state);
        this.#requiresRead = false;
        return this.#state;
      } catch (error) {
        // A failed response is not proof that the write failed. Require a read
        // instead of replaying against the old state. Policy failures never write.
        this.#requiresRead ||= !['baggage', 'capacity', 'blueprints', 'invalid-destination'].includes(error.code);
        throw error;
      }
    });
    this.#tail = pending.catch(() => {});
    return pending;
  }

  read() { return this.#run(() => this.store.read(), true); }
  idle() { return this.#tail; }
  create(snapshot) { return this.#run(() => this.store.create(snapshot)); }

  save(snapshot) {
    const world = this.#state?.activeWorld;
    return this.#run(state => {
      if (!world || state?.activeWorld !== world) throw new OrbitError('not-active', 'The landed world changed before it could be saved.');
      return this.store.saveWorld({ revision: state.revision, world, snapshot });
    });
  }

  launch({ snapshot, cargo, blueprintPolicy, to }) {
    const from = this.#state?.activeWorld;
    return this.#run(state => {
      if (!from || state?.activeWorld !== from) throw new OrbitError('not-active', 'The selected origin is no longer active.');
      const destination = to ?? (from === PRIME_WORLD ? RELAY_WORLD : PRIME_WORLD);
      return this.store.launch({ revision: state.revision, from, to: destination, snapshot, cargo, blueprintPolicy });
    });
  }

  settle(action) {
    const trip = this.#state?.transfer;
    return this.#run(state => {
      if (!trip || state?.transfer?.id !== trip.id) throw new OrbitError('wrong-transfer', 'This transfer is no longer open.');
      return this.store.settle({ revision: state.revision, transferId: trip.id, action });
    });
  }
}
