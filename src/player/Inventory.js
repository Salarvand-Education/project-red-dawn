import { BALANCE, PHASE_RESOURCES } from '../gameplay/TerraformBalance.js';

/**
 * Item stacks, resource counts, consumable use and hotbar definitions.
 */
export const ITEMS = {
  iron: { name: 'Iron', kind: 'resource', color: '#b9c0c9' },
  titanium: { name: 'Titanium', kind: 'resource', color: '#7f9cc4' },
  silicon: { name: 'Silicon', kind: 'resource', color: '#e8a23a' },
  ice: { name: 'Ice', kind: 'resource', color: '#aeeaff' },
  cobalt: { name: 'Cobalt', kind: 'resource', color: '#4f82ff' },
  magnesium: { name: 'Magnesium', kind: 'resource', color: '#f1d7dc' },

  oxygen_capsule: {
    name: 'Oxygen Capsule',
    kind: 'consumable',
    color: '#c9f4ff',
    effect: 'oxygen',
    amount: BALANCE.survival.capsuleEffect,
    desc: `Restores ${BALANCE.survival.capsuleEffect}% oxygen.`,
  },
  water_bottle: {
    name: 'Water Bottle',
    kind: 'consumable',
    color: '#6fd2ff',
    effect: 'hydration',
    amount: BALANCE.survival.flaskEffect,
    desc: `Restores ${BALANCE.survival.flaskEffect}% hydration.`,
  },
  filter_mesh: { name: 'Filter Mesh', kind: 'component', color: '#99d0c5', desc: 'A refined part used to make larger batches of oxygen capsules or water.' },
  sprout_seed: { name: 'Sprout Seed', kind: 'crop_seed', color: '#adcc8b', desc: 'Plant it in the station grow tray. One seed keeps producing.' },
  field_ration: { name: 'Field Ration', kind: 'consumable', color: '#e0af72', effect: 'health', amount: 22, desc: 'Restores up to 22 health. Does not replace water or oxygen.' },
  jetpack: { name: 'Jetpack Upgrade', kind: 'upgrade', color: '#ffb066' },
};

for (const [id, { name, color }] of Object.entries(PHASE_RESOURCES)) ITEMS[id] = { name, color, kind: 'resource' };
export const RESOURCE_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].kind === 'resource');
export const CONSUMABLE_IDS = ['oxygen_capsule', 'water_bottle', 'field_ration'];
export const HOTBAR_SLOTS = ['oxygen_capsule', 'water_bottle', 'field_ration', null, null];

const MAX_STACK = 999;

export class Inventory {
  constructor(bus, stats) {
    this.bus = bus;
    this.stats = stats;
    this.items = {};
    this.slots = HOTBAR_SLOTS.slice();
  }

  _emit() {
    this.bus.emit('inventory:changed');
  }

  count(id) {
    return this.items[id] || 0;
  }

  capacityFor(id) { return Object.hasOwn(ITEMS, id) ? MAX_STACK - this.count(id) : 0; }

  add(id, amount = 1) {
    if (!Object.hasOwn(ITEMS, id) || amount <= 0) return 0;
    const before = this.count(id);
    this.items[id] = Math.min(MAX_STACK, before + amount);
    const added = this.items[id] - before;
    if (added > 0) this._emit();
    return added;
  }

  remove(id, amount = 1) {
    const have = this.count(id);
    if (have < amount) return false;
    const left = have - amount;
    if (left <= 0) delete this.items[id];
    else this.items[id] = left;
    this._emit();
    return true;
  }

  canAfford(cost) {
    for (const id in cost) {
      if (this.count(id) < cost[id]) return false;
    }
    return true;
  }

  missingFor(cost) {
    const missing = [];
    for (const id in cost) {
      const need = cost[id] - this.count(id);
      if (need > 0) missing.push({ id, need });
    }
    return missing;
  }

  pay(cost) {
    if (!this.canAfford(cost)) return false;
    for (const id in cost) this.items[id] -= cost[id];
    for (const id in cost) {
      if (this.items[id] <= 0) delete this.items[id];
    }
    this._emit();
    return true;
  }

  /** Apply exact inputs and outputs together. A failed exchange has no effects. */
  exchange({ debit = {}, credit = {} } = {}, { dryRun = false } = {}) {
    const costs = Object.entries(debit);
    const yields = Object.entries(credit);
    const valid = ([id, units]) => Object.hasOwn(ITEMS, id) && Number.isSafeInteger(units) && units > 0;
    if (![...costs, ...yields].every(valid)) return { ok: false, reason: 'invalid_amount' };
    if (costs.some(([id, units]) => this.count(id) < units)) return { ok: false, reason: 'insufficient_inputs' };
    const amounts = new Map(costs.map(([id, units]) => [id, this.count(id) - units]));
    for (const [id, units] of yields) amounts.set(id, (amounts.get(id) ?? this.count(id)) + units);
    for (const [id, units] of amounts) if (units > MAX_STACK) return { ok: false, reason: 'output_full', item: id };
    if (!dryRun && amounts.size) {
      for (const [id, units] of amounts) {
        if (units > 0) this.items[id] = units;
        else delete this.items[id];
      }
      this._emit();
    }
    return { ok: true };
  }

  refund(cost) {
    for (const id in cost) this.addQuiet(id, cost[id]);
    this._emit();
  }

  addQuiet(id, amount) {
    if (!Object.hasOwn(ITEMS, id)) return;
    this.items[id] = Math.min(MAX_STACK, this.count(id) + amount);
  }

  /** Consume a consumable or apply an upgrade item. Returns true on success. */
  use(id) {
    const item = ITEMS[id];
    if (!item) return false;

    if (item.kind === 'consumable') {
      if (this.count(id) <= 0) return false;
      if (item.effect === 'oxygen') this.stats.addOxygen(item.amount);
      else if (item.effect === 'hydration') this.stats.addHydration(item.amount);
      else if (item.effect === 'health') {
        const accepted = this.stats.eatRation?.(item.amount) ?? this.stats.addHealth?.(item.amount);
        if (!accepted) return false;
      }
      this.items[id] -= 1;
      if (this.items[id] <= 0) delete this.items[id];
      this._emit();
      return true;
    }
    return false;
  }

  useSlot(index) {
    const id = this.slots[index];
    if (!id || (id === 'field_ration' && !this.count(id))) return { ok: false, empty: true, id: null };
    const ok = this.use(id);
    return { ok, empty: false, id };
  }

  getHotbar() {
    return this.slots.map((id) => ({
      id: id === 'field_ration' && !this.count(id) ? null : id,
      count: id ? this.count(id) : 0,
      name: id ? ITEMS[id].name : '',
    }));
  }

  reset() {
    this.items = { ...BALANCE.startingItems };
    this._emit();
  }

  serialize() {
    return { items: { ...this.items } };
  }

  restore(data) {
    this.items = {};
    const items = data && data.items ? data.items : {};
    for (const id of Object.keys(ITEMS)) {
      const n = Math.floor(Number(items[id]) || 0);
      if (n > 0) this.items[id] = Math.min(MAX_STACK, n);
    }
    this._emit();
  }
}
