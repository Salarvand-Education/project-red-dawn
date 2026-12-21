import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from './harness.mjs';

const setup = protectedReward => {
  const game = createGame();
  game.terra.options.protectFieldRewards = () => protectedReward;
  return game;
};

test('field reward overflow blocks the whole claim until all items fit', () => {
  const g = setup(true);
  Object.assign(g.terra.values,{pressure:12,heat:12});
  Object.assign(g.terra.rates,{pressure:1,heat:1});
  g.pose(14,5);
  g.inventory.add('iron',999);
  let report;
  g.bus.on('terraform:stats',next => { report = next.fieldJob; });
  g.terra.publish();
  const inventory = g.inventory.serialize();
  const terra = g.terra.serialize();
  let blocked;
  assert.equal(report.ready,false); assert.equal(report.rewardFull,'iron');
  assert.equal(g.terra.completeFieldJob(item => { blocked = item; }),false);
  assert.equal(blocked,'iron');
  assert.deepEqual(g.inventory.serialize(),inventory); assert.deepEqual(g.terra.serialize(),terra);
  g.inventory.remove('iron',3);
  g.terra.publish();
  assert.equal(report.ready,true); assert.equal(report.rewardFull,undefined);
  assert.equal(g.terra.completeFieldJob(),true);
  assert.equal(g.inventory.count('iron'),999); assert.equal(g.inventory.count('silicon'),(inventory.items.silicon??0)+1);
  assert.deepEqual(g.terra.fieldJobsDone,[0]); assert.ok(g.terra.values.pressure>terra.values.pressure);
  assert.equal(g.terra.completeFieldJob(),false);
});

test('field reward fit counts the deposit against the same stack atomically', () => {
  const g = setup(true);
  g.terra.stage = 3;
  Object.assign(g.terra.values,{oxygen:1200,biomass:850});
  g.pose(28,11);
  g.inventory.add('nutrient',998);
  const initial = g.inventory.serialize();
  let blocked;
  assert.equal(g.terra.completeFieldJob(item => { blocked = item; }),false);
  assert.equal(blocked,'nutrient'); assert.deepEqual(g.inventory.serialize(),initial); assert.deepEqual(g.terra.fieldJobsDone,[]);
  g.inventory.remove('nutrient',1);
  assert.equal(g.terra.completeFieldJob(),true);
  assert.equal(g.inventory.count('nutrient'),999);
  assert.equal(g.inventory.count('silicon'),(initial.items.silicon??0)+3); assert.deepEqual(g.terra.fieldJobsDone,[1]);
});

test('nonlocal mode keeps legacy clamping and completion', () => {
  const g = setup(false);
  Object.assign(g.terra.values,{pressure:12,heat:12});
  g.pose(14,5); g.inventory.add('iron',999);
  assert.equal(g.terra.completeFieldJob(),true);
  assert.equal(g.inventory.count('iron'),999); assert.deepEqual(g.terra.fieldJobsDone,[0]);
});
