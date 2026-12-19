import test from 'node:test';
import assert from 'node:assert/strict';
import { OXYGEN_TANKS, fitOxygenTank, tankCapacity, tankTier } from '../src/player/OxygenEquipment.js';
import { CRAFT_RECIPES, craftSupplies } from '../src/gameplay/Recipes.js';
import { createGame } from './harness.mjs';

test('tank tiers are explicit, sanitized and add 40/90 units without a free refill', () => {
  assert.deepEqual([0,1,2].map(tier => tankCapacity(100,tier)),[100,140,190]);
  for (const invalid of ['2', NaN, Infinity, 3, -1, 1.5, null]) assert.equal(tankTier(invalid),0);
  const game = createGame();
  const suit = { oxygen:52, oxygenTankTier:0 };
  const before = game.inventory.serialize();
  assert.deepEqual(fitOxygenTank(game.inventory,suit,1,0),{ok:true});
  assert.deepEqual(suit,{ oxygen:52, oxygenTankTier:1 });
  for (const [item,units] of Object.entries(OXYGEN_TANKS[0].cost)) assert.equal(game.inventory.count(item),before.items[item]-units);
  const fitted = game.inventory.serialize();
  assert.equal(fitOxygenTank(game.inventory,suit,1,1).reason,'Already fitted');
  assert.deepEqual(game.inventory.serialize(),fitted);
});

test('Mk II cannot skip Mk I, use a future phase, or consume partial fees', () => {
  const game = createGame();
  const suit = { oxygen:52, oxygenTankTier:0 };
  game.inventory.restore({items:{silicate:2,magnesium:2,cobalt:1}});
  const stash = game.inventory.serialize();
  assert.equal(fitOxygenTank(game.inventory,suit,2,1).reason,'Fit Oxygen Tank Mk I first');
  suit.oxygenTankTier = 1;
  assert.equal(fitOxygenTank(game.inventory,suit,2,0).reason,'Unlocks at Blue Sky');
  assert.equal(fitOxygenTank(game.inventory,suit,2,1).reason,'Not enough materials.');
  assert.deepEqual(game.inventory.serialize(),stash);
  game.inventory.add('cobalt');
  assert.deepEqual(fitOxygenTank(game.inventory,suit,2,1),{ok:true});
  assert.equal(suit.oxygenTankTier,2);
  assert.equal(suit.oxygen,52);
  assert.equal(fitOxygenTank(game.inventory,suit,1,1).reason,'A higher-tier tank is fitted');
  assert.deepEqual(game.inventory.serialize(),{items:{}});
});

test('equipment recipes are installs, not inventory outputs or repeatable supply exchanges', () => {
  const game = createGame();
  for (const tier of [1,2]) {
    const id = `oxygen_tank_mk${tier}`;
    assert.equal(CRAFT_RECIPES[id].oxygenTankTier,tier);
    assert.equal(craftSupplies(game.inventory,id).reason,'requires_install');
  }
});
