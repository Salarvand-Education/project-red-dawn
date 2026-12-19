import './orbit-preview.css';
import { BAGGAGE, OrbitStore, PRIME_WORLD, RELAY_WORLD, VESPER_WORLD } from '../core/OrbitStore.js';
import { DESTINATIONS, routesFrom } from '../world/OrbitDestinations.js';
import { OrbitSession } from '../core/OrbitSession.js';
import { ITEMS } from '../player/Inventory.js';

const ARRIVAL_KEY = 'project-red-dawn:orbit-scene-arrival:v1';
const name = id => DESTINATIONS[id]?.name ?? 'Unknown world';
const isReview = () => new URL(location.href).searchParams.get('orbit') === 'review';
const el = (tag, text, attrs = {}) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};
const button = (label, test, action, primary = false) => {
  const item = el('button', label, { type: 'button', 'data-testid': test });
  if (primary) item.classList.add('primary');
  item.addEventListener('click', action);
  return item;
};
const actions = (...buttons) => {
  const container = el('div', null, { class: 'orbit-actions' });
  container.append(...buttons);
  return container;
};

/** Separate review route. Regular solo save and start actions do not use this controller. */
export class OrbitPreview {
  constructor(host, store, sceneContext = null) {
    this.host = host;
    this.sceneContext = sceneContext;
    this.session = store ? new OrbitSession(store) : null;
    this.dialog = el('dialog', null, { class: 'orbit-dialog', 'aria-labelledby': 'orbit-dialog-title', 'data-testid': 'orbit-dialog' });
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!this.busy && this.dock) this.closeDock();
    });
    document.body.append(this.dialog);
    this.deploy = document.getElementById('deploy');
    this.continue = document.getElementById('continue');
    this.pause = document.getElementById('pause-actions');
    this.label = el('div', 'ORBIT CAMPAIGN PREVIEW', { class: 'orbit-world-badge', 'data-testid': 'orbit-world-badge' });
    this.pause.prepend(this.label, button('Open orbit console', 'open-orbit-console', () => void this.openDock()));
    this.deploy.textContent = 'Start orbit campaign';
    this.continue.textContent = 'Continue orbit campaign';
    const explanation = el('div', sceneContext
      ? 'Orbit preview uses a separate save. Survey the cold impact hollow at Vesper Basin.'
      : 'Orbit preview uses a separate save. Relay 01 reuses the Red Dawn map as a placeholder.', { class: 'orbit-preview-label' });
    const regular = new URL(location.href);
    regular.searchParams.delete('orbit');
    explanation.append(' ', el('a', 'Return to regular solo', { href: regular.href }));
    this.deploy.parentElement.after(explanation);
    this.deploy.disabled = this.continue.disabled = true;
  }

  get canPlay() { return Boolean(this.session?.canPlay && !this.dialog.open); }

  async boot() {
    if (!this.session) {
      this.host.failure('Orbit preview needs browser storage and Web Locks. Regular solo mode is unchanged.');
      return;
    }
    try {
      const state = await this.session.read();
      this.host.setSaved(Boolean(state?.activeWorld));
      this.deploy.hidden = Boolean(state);
      this.deploy.disabled = this.continue.disabled = false;
      if (state?.transfer) this.renderTransfer();
      else if (state?.activeWorld === VESPER_WORLD && !this.sceneContext) {
        this.host.failure('Vesper Basin needs the authored terrain adapter. The campaign has not been changed.');
      } else if (state && this.sceneContext?.arrival?.revision === state.revision && this.sceneContext.arrival.world === state.activeWorld) {
        this.showCommitted();
      }
    } catch (error) {
      this.host.failure(this.errorMessage(error));
    }
  }

  updateBadge() {
    const world = this.session.state?.activeWorld;
    this.label.textContent = world === RELAY_WORLD ? 'RELAY 01 · ORIGINAL REVIEW SITE' : world === VESPER_WORLD
      ? 'VESPER BASIN · LANDING BENCH / FROST BASIN / GALE RIM' : 'RED DAWN · ORBIT CAMPAIGN';
    this.label.dataset.world = world ?? '';
  }

  async start(fromSave) {
    if (this.busy || !this.session) return;
    this.busy = true;
    this.deploy.disabled = this.continue.disabled = true;
    try {
      if (!fromSave) {
        this.host.reset();
        await this.session.create(this.host.capture());
      } else {
        await this.session.read();
      }
      this.showCommitted();
    } catch (error) {
      this.showRecovery(error);
    } finally {
      this.busy = false;
      this.deploy.disabled = this.continue.disabled = false;
    }
  }

  async save(manual) {
    if (!this.session?.canPlay || this.busy) return;
    try {
      await this.session.save(this.host.capture());
      this.host.setSaved(true);
      if (manual) this.host.note('Saved to the orbit campaign.');
    } catch (error) {
      this.showRecovery(error);
    }
  }

  showCommitted() {
    const state = this.session.state;
    if (!state) {
      this.dialog.close();
      this.host.title();
      this.host.setSaved(false);
      this.deploy.hidden = false;
      return;
    }
    if (state.transfer) { this.renderTransfer(); return; }
    if (state.activeWorld === VESPER_WORLD && !this.sceneContext) throw new Error('Authored terrain adapter not available');
    if (this.sceneContext && state.activeWorld !== this.sceneContext.world) {
      this.host.park();
      switchOrbitScene(state);
      return;
    }
    if (this.dialog.open) this.dialog.close();
    this.dock = false;
    this.updateBadge();
    this.host.setSaved(true);
    this.host.land(state.worlds[state.activeWorld].snapshot, name(state.activeWorld));
  }

  #mount(title, contents, dock = false) {
    this.dock = dock;
    this.host.park();
    this.dialog.replaceChildren(el('div', 'EXPEDITION CONTROL / ORBIT', { class: 'panel-kicker' }),
      el('h2', title, { id: 'orbit-dialog-title' }), ...contents);
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.querySelector('h2').tabIndex = -1;
    this.dialog.querySelector('h2').focus();
  }

  closeDock() {
    if (this.busy || !this.dock) return;
    this.dock = false;
    this.dialog.close();
    this.host.pause();
  }

  async openDock() {
    if (this.busy || !this.session?.canPlay) return;
    // The underlying game is already paused; finish any queued autosave first.
    await this.session.idle();
    if (!this.session.canPlay || this.busy || !this.host.atPause()) return;
    const from = this.session.state.activeWorld;
    const destinations = this.sceneContext ? routesFrom(this.session.state) : [from === PRIME_WORLD ? RELAY_WORLD : PRIME_WORLD];
    let to = destinations[0];
    const destination = el('select', null, { 'data-testid': 'orbit-destination' });
    destination.append(...destinations.map(id => el('option', name(id), { value: id })));
    const where = el('label', 'Destination', { class: 'orbit-policy' });
    where.append(destination);
    const route = el('div', `${name(from)} → ${name(to)}`, { class: 'orbit-route' });
    const destinationNote = el('p', DESTINATIONS[to].description);
    const snapshot = this.host.capture();
    const cargoInputs = [];
    const list = el('div', null, { class: 'orbit-cargo-list' });
    for (const id of BAGGAGE.items) {
      const stock = snapshot.inventory.items[id] ?? 0;
      if (!stock) continue;
      const row = el('label');
      const label = el('span', ITEMS[id].name);
      label.append(el('small', `${stock} in backpack`));
      const control = el('input', null, { type: 'number', min: 0, max: Math.min(stock, BAGGAGE.totalUnits),
        step: 1, value: 0, inputmode: 'numeric', 'aria-label': ITEMS[id].name, 'data-testid': `orbit-bag-${id}` });
      row.append(label, control);
      list.append(row);
      cargoInputs.push([id, control]);
    }
    const baggage = el('fieldset');
    const summary = el('p', null, { role: 'status', 'data-testid': 'orbit-baggage-summary' });
    baggage.append(el('legend', 'Pack baggage'), cargoInputs.length ? list : el('p', 'No eligible items in the backpack.'), summary);
    const policy = el('label', 'Blueprints on arrival', { class: 'orbit-policy' });
    const select = el('select', null, { 'data-testid': 'orbit-blueprint-policy' });
    select.append(el('option', 'Keep access to carried plans', { value: 'keep' }), el('option', 'Reset to destination plans only', { value: 'reset' }));
    policy.append(select);
    const error = el('p', null, { class: 'orbit-error', role: 'alert' });
    const collect = () => Object.fromEntries(cargoInputs.filter(([, control]) => Number(control.value) > 0)
      .map(([id, control]) => [id, Number(control.value)]));
    const review = () => {
      const quantities = Object.values(collect());
      const total = quantities.reduce((n, qty) => n + qty, 0);
      const over = quantities.length > BAGGAGE.stackKinds || total > BAGGAGE.totalUnits;
      const invalid = cargoInputs.some(([, control]) => !control.validity.valid);
      summary.textContent = `${quantities.length}/${BAGGAGE.stackKinds} item kinds · ${total}/${BAGGAGE.totalUnits} units${over ? ' (over limit)' : ''}`;
      for (const [, control] of cargoInputs) control.setAttribute('aria-invalid', String(!control.validity.valid));
      launch.disabled = invalid || over;
    };
    const back = button('Back to pause', 'orbit-back', () => this.closeDock());
    const launch = button(`Launch for ${name(to)}`, 'orbit-launch', async () => {
      if (launch.disabled || this.busy) return;
      this.busy = launch.disabled = back.disabled = true;
      try {
        await this.session.launch({ snapshot, cargo: collect(), blueprintPolicy: select.value, to });
        this.renderTransfer();
      } catch (failure) {
        if (this.session.requiresRead) this.showRecovery(failure);
        else { error.textContent = this.errorMessage(failure); launch.disabled = back.disabled = false; }
      } finally {
        this.busy = false;
      }
    }, true);
    destination.addEventListener('change', () => {
      to = destination.value;
      route.textContent = `${name(from)} → ${name(to)}`;
      launch.textContent = `Launch for ${name(to)}`;
      destinationNote.textContent = DESTINATIONS[to].description;
    });
    for (const [, field] of cargoInputs) field.addEventListener('input', review);
    review();
    this.#mount('Plan orbital transfer', [
      route, ...(destinations.length > 1 ? [where] : []), destinationNote,
      el('p', 'Unpacked items, installed upgrades, terrain and world progress stay behind.'), baggage, policy,
      el('p', 'Blueprint reset clears imported plans only. World progression and locally learned plans are unchanged.'),
      error, actions(back, launch),
    ], true);
  }

  renderTransfer() {
    const trip = this.session.state.transfer;
    const land = button(`Land on ${name(trip.to)}`, 'orbit-land', () => void settle('land'), true);
    const abort = button(`Abort to ${name(trip.from)}`, 'orbit-abort', () => void settle('abort'));
    const cannotLand = trip.to === VESPER_WORLD && !this.sceneContext;
    const cannotAbort = trip.from === VESPER_WORLD && !this.sceneContext;
    const needsAdapter = cannotLand || cannotAbort;
    land.disabled = cannotLand; abort.disabled = cannotAbort;
    const error = el('p', needsAdapter ? 'Vesper Basin requires the authored terrain adapter.' : null, { class: 'orbit-error', role: 'alert' });
    const settle = async action => {
      if (this.busy) return;
      this.busy = land.disabled = abort.disabled = true;
      try {
        await this.session.settle(action);
        this.showCommitted();
      } catch (failure) {
        if (this.session.requiresRead) this.showRecovery(failure);
        else { error.textContent = this.errorMessage(failure); land.disabled = cannotLand; abort.disabled = cannotAbort; }
      } finally { this.busy = false; }
    };
    const list = el('ul', null, { 'data-testid': 'orbit-manifest', 'aria-label': 'Baggage in transit' });
    for (const [id, amount] of Object.entries(trip.cargo)) list.append(el('li', `${ITEMS[id].name} × ${amount}`));
    this.#mount('In orbit', [
      el('div', `${name(trip.from)} → ${name(trip.to)}`, { class: 'orbit-route' }),
      el('p', 'Your transfer is saved. You can close this tab and resume the transfer later.'),
      el('p', trip.blueprintPolicy === 'keep' ? 'Carry blueprint access forward.' : 'Land with destination plans only.'),
      list.children.length ? list : el('p', 'No baggage in transit.', { 'data-testid': 'orbit-manifest' }),
      error, actions(abort, land),
    ]);
  }

  showRecovery(error) {
    const status = el('p', this.errorMessage(error), { class: 'orbit-error', role: 'alert' });
    const reload = button('Open committed campaign', 'orbit-recover', async () => {
      reload.disabled = true;
      this.busy = true;
      try { await this.session.read(); this.showCommitted(); }
      catch (failure) { status.textContent = this.errorMessage(failure); reload.disabled = false; }
      finally { this.busy = false; }
    }, true);
    this.#mount('Campaign paused', [status,
      el('p', 'Open the last committed state to resume. Progress not yet saved in this tab will not be loaded.'), actions(reload)]);
  }

  errorMessage(error) {
    if (error?.code === 'stale' || error?.code === 'recovery-required') return 'This campaign changed in another tab or during the last save. Read the committed state before continuing.';
    if (typeof error?.code === 'string') return error.message;
    return 'Campaign storage could not confirm the operation. Your regular solo save was not changed.';
  }
}

export async function readOrbitSceneContext() {
  if (!isReview()) return null;
  let store = null, state = null, arrival = null;
  try { store = new OrbitStore(); state = await store.read(); } catch { /* The preview will report an unreadable campaign. */ }
  try {
    arrival = JSON.parse(sessionStorage.getItem(ARRIVAL_KEY));
    sessionStorage.removeItem(ARRIVAL_KEY);
  } catch { /* Without sessionStorage the player can continue from the title. */ }
  return { store, arrival, world: state?.activeWorld ?? state?.transfer?.from ?? PRIME_WORLD };
}

function switchOrbitScene(state) {
  // A committed state selects the next scene. The one-use hint can only bypass
  // the title if the same campaign revision and destination still exist.
  try { sessionStorage.setItem(ARRIVAL_KEY, JSON.stringify({ revision: state.revision, world: state.activeWorld })); }
  catch { /* Reopen at the title if the optional resume hint can't be written. */ }
  location.reload();
}

export function createOrbitPreview(host, sceneContext = null) {
  if (!isReview()) return null;
  let store = sceneContext?.store;
  if (!sceneContext) {
    try { store = new OrbitStore(); } catch { /* The preview reports storage as unavailable. */ }
  }
  return new OrbitPreview(host, store, sceneContext);
}
