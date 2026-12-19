import test from 'node:test';
import assert from 'node:assert/strict';
import { fitOxygenTank } from '../src/player/OxygenEquipment.js';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';
import { createGame } from './harness.mjs';

const legacy = { oxygen:75, hydration:62, health:85 };

test('real v4 suit stats keep old saves unmodified and preserve fitted tank, fill and original vitals', () => {
  const game = createGame();
  game.stats.restore(legacy);
  assert.deepEqual(game.stats.serialize(),legacy);
  assert(fitOxygenTank(game.inventory,game.stats,1,0).ok);
  assert.equal(game.stats.oxygen,75);
  game.pose(0,0);
  game.stats.update(10,0,game.camera);
  assert.equal(game.stats.oxygen,140);
  const upgraded = JSON.parse(JSON.stringify(game.stats.serialize()));
  assert.equal(upgraded.oxygenTankTier,1);
  const restore = createGame();
  restore.stats.restore(upgraded);
  assert.equal(restore.stats.oxygenCapacity,140);
  assert.equal(restore.stats.oxygen,140);
  assert.deepEqual(restore.stats.serialize(),upgraded);
  restore.stats.revive();
  assert.equal(restore.stats.oxygenTankTier,1);
  assert.equal(restore.stats.oxygen,BALANCE.survival.revive.oxygen);
  restore.stats.reset();
  assert.deepEqual(restore.stats.serialize(),{oxygen:100,hydration:100,health:100});
  restore.stats.restore({...upgraded,oxygenTankTier:65});
  assert.equal(restore.stats.oxygenCapacity,100);
  assert.equal(restore.stats.oxygen,100);
});

test('tank leaves drain, health and hydration rules alone, while capsule still delivers 40 percent', () => {
  const game = createGame();
  const pilot = game.stats;
  pilot.restore({oxygen:70,hydration:80,health:80,oxygenTankTier:2});
  game.pose(21,20);
  pilot.update(10,0,game.camera);
  assert(Math.abs(pilot.oxygen - (70-10*BALANCE.survival.oxygenOutside)) < 1e-6);
  assert.equal(pilot.oxygenCapacity,190);
  const before = pilot.oxygen;
  assert(game.inventory.use('oxygen_capsule'));
  assert.equal(pilot.oxygen, before + 0.4*190);
  assert.equal(pilot.hydration,80 - 10*BALANCE.survival.waterDrain);
});
