import assert from 'node:assert/strict';
import test from 'node:test';
import { craftSupplies } from '../src/gameplay/Recipes.js';
import { createGame } from './harness.mjs';

const counts = (game, values) => game.inventory.restore({ items: values });

test('craft preview and execution reject a full stack without charging input or notifying observers', () => {
  const game = createGame();
  counts(game, { ice: 2, water_bottle: 999 });
  const before = game.inventory.serialize();
  let changes = 0;
  game.bus.on('inventory:changed', () => changes++);
  for (const opts of [{ dryRun: true }, undefined]) {
    assert.deepEqual(craftSupplies(game.inventory, 'water_bottle', opts), { ok: false, reason: 'output_full', item: 'water_bottle' });
  }
  assert.deepEqual(game.inventory.serialize(), before);
  assert.equal(changes, 0);
});

test('valid supply crafting commits one exact exchange; malformed and unpaid deltas do not', () => {
  const game = createGame();
  counts(game, { ice: 1, water_bottle: 998 });
  const snapshots = [];
  game.bus.on('inventory:changed', () => snapshots.push(game.inventory.serialize()));
  assert.deepEqual(craftSupplies(game.inventory, 'water_bottle', { dryRun: true }), { ok: true });
  assert.equal(snapshots.length, 0);
  assert.deepEqual(craftSupplies(game.inventory, 'water_bottle'), { ok: true });
  assert.deepEqual(snapshots, [{ items: { water_bottle: 999 } }]);
  assert.equal(craftSupplies(game.inventory, 'water_bottle').reason, 'insufficient_inputs');
  assert.equal(craftSupplies(game.inventory, 'jetpack_upgrade').reason, 'requires_install');
  assert.equal(game.inventory.exchange({ debit: { iron: -1 } }).reason, 'invalid_amount');
  assert.equal(game.inventory.exchange({ credit: { fake_supply: 1 } }).reason, 'invalid_amount');
  assert.deepEqual(snapshots, [{ items: { water_bottle: 999 } }]);
});

test('alternate Brine Salts water recipe needs two stocks and two output spaces', () => {
  const game = createGame();
  counts(game, { brine: 2, water_bottle: 998 });
  assert.equal(craftSupplies(game.inventory, 'desalinate_brine').reason, 'output_full');
  assert.deepEqual(game.inventory.serialize(), { items: { brine: 2, water_bottle: 998 } });
  game.inventory.remove('water_bottle');
  assert.deepEqual(craftSupplies(game.inventory, 'desalinate_brine'), { ok: true });
  assert.deepEqual(game.inventory.serialize(), { items: { water_bottle: 999 } });
  assert.equal(craftSupplies(game.inventory, 'desalinate_brine').reason, 'insufficient_inputs');
});

test('dismantle keeps a named structure and every refund item when one stack is full', () => {
  const game = createGame();
  counts(game, { iron: 999, silicon: 999 });
  assert(game.place('wind_turbine', 15, 15));
  const [machine] = game.build.buildings;
  // Fill only one stack. A failed refund must not mint the other material.
  game.inventory.add('iron', 4);
  game.tick();
  assert.equal(game.build.power.produced, 5);
  const stock = game.inventory.serialize();
  const snapshot = game.build.serialize();
  const toasts = [];
  game.bus.on('toast', text => toasts.push(text));
  assert.equal(game.build.remove(machine), false);
  assert.deepEqual(game.build.serialize(), snapshot);
  assert.deepEqual(game.inventory.serialize(), stock);
  assert(game.scene.children.includes(machine.group));
  assert.match(toasts.at(-1), /Make room for Iron/);
  game.inventory.remove('iron', 4);
  assert.equal(game.build.remove(machine), true);
  assert.equal(game.build.remove(machine), false);
  assert.deepEqual(game.inventory.serialize(), { items: { iron: 999, silicon: 999 } });
  assert.deepEqual(game.build.serialize(), []);
  game.tick();
  assert.equal(game.build.power.produced, 0);
});

test('legacy save builds, restores, runs and dismantles a real machine without changing stock', () => {
  const source = createGame();
  const legacy = { items: { iron: 20, silicon: 10, ice: 3 } };
  counts(source, legacy.items);
  assert(source.place('wind_turbine', 15, 15));
  const savedWorld = JSON.parse(JSON.stringify({ buildings: source.build.serialize(), inventory: source.inventory.serialize() }));
  const reload = createGame();
  reload.inventory.restore(savedWorld.inventory);
  reload.build.restore(savedWorld.buildings);
  reload.tick();
  assert.equal(reload.build.power.produced, 5);
  const [machine] = reload.build.buildings;
  assert(reload.build.remove(machine));
  assert.deepEqual(reload.inventory.serialize(), legacy);
  assert.equal(reload.build.byId.has(machine.id), false);
});
