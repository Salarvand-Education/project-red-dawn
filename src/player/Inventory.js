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
    amount: 40,
    desc: 'Restores 40% oxygen.',
  },
  water_bottle: {
    name: 'Water Bottle',
    kind: 'consumable',
    color: '#6fd2ff',
    effect: 'hydration',
    amount: 40,
    desc: 'Restores 40% hydration.',
  },
  jetpack: { name: 'Jetpack Upgrade', kind: 'upgrade', color: '#ffb066' },
};

export const RESOURCE_IDS = ['iron', 'titanium', 'silicon', 'ice', 'cobalt', 'magnesium'];
export const CONSUMABLE_IDS = ['oxygen_capsule', 'water_bottle'];
export const HOTBAR_SLOTS = ['oxygen_capsule', 'water_bottle', null, null, null];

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

  add(id, amount = 1) {
    if (!ITEMS[id] || amount <= 0) return 0;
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

  refund(cost) {
    for (const id in cost) this.addQuiet(id, cost[id]);
    this._emit();
  }

  addQuiet(id, amount) {
    if (!ITEMS[id]) return;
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
      this.items[id] -= 1;
      if (this.items[id] <= 0) delete this.items[id];
      this._emit();
      return true;
    }
    return false;
  }

  useSlot(index) {
    const id = this.slots[index];
    if (!id) return { ok: false, empty: true, id: null };
    const ok = this.use(id);
    return { ok, empty: false, id };
  }

  getHotbar() {
    return this.slots.map((id) => ({
      id,
      count: id ? this.count(id) : 0,
      name: id ? ITEMS[id].name : '',
    }));
  }

  reset() {
    this.items = { iron: 12, titanium: 4, silicon: 5, ice: 2, cobalt: 3, magnesium: 3, oxygen_capsule: 2, water_bottle: 2 };
    this._emit();
  }

  serialize() {
    return { items: { ...this.items } };
  }

  restore(data) {
    this.items = {};
    const items = data && data.items ? data.items : {};
    const valid = {
      iron: 1, titanium: 1, silicon: 1, ice: 1, cobalt: 1, magnesium: 1,
      oxygen_capsule: 1, water_bottle: 1,
    };
    for (const id in valid) {
      const n = Math.floor(Number(items[id]) || 0);
      if (n > 0) this.items[id] = Math.min(MAX_STACK, n);
    }
    this._emit();
  }
}
