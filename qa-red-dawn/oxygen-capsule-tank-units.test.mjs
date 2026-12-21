import test from 'node:test';
import assert from 'node:assert/strict';
import { Stats } from '../src/player/Stats.js';
import { Inventory, ITEMS } from '../src/player/Inventory.js';
import { oxygenRefillUnits } from '../src/player/OxygenEquipment.js';

test('oxygen capsule restores the fitted tank fraction, capped at tank capacity', () => {
  const bus = { emit() {} };
  for (const [tier, expected] of [[0, 40], [1, 56], [2, 76]]) {
    const stats = new Stats(bus);
    stats.restore({ oxygen: 40, oxygenTankTier: tier });
    const inventory = new Inventory(bus, stats);
    inventory.restore({ items: { oxygen_capsule: 2 } });
    assert.equal(oxygenRefillUnits(stats.oxygenCapacity, ITEMS.oxygen_capsule.amount), expected);
    assert.equal(inventory.use('oxygen_capsule'), true);
    assert.equal(inventory.count('oxygen_capsule'), 1);
    assert.equal(stats.oxygen, 40 + expected);
    stats.oxygen = stats.oxygenCapacity - 3;
    assert.equal(inventory.use('oxygen_capsule'), true);
    assert.equal(stats.oxygen, stats.oxygenCapacity);
    assert.equal(inventory.count('oxygen_capsule'), 0);
  }
});
