import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { computePower } from '../src/gameplay/Machines.js';
import { BALANCE, EXPEDITIONS, EXPEDITION_SITES } from '../src/gameplay/TerraformBalance.js';
import { Inventory } from '../src/player/Inventory.js';
import { Stats } from '../src/player/Stats.js';

function fixture() {
  const bus = new EventBus();
  let stage = 0;
  let position;
  const buildSystem = { buildings: [], power: { factor: 1 } };
  const stats = new Stats(bus);
  const inventory = new Inventory(bus, stats);
  inventory.reset();
  const deps = { buildSystem, inventory, getStage: () => stage, getPlayerPosition: () => position,
    getDaylight: () => 0, getVitals: () => stats.getSnapshot() };
  const manager = new ExpeditionManager(bus, deps);
  function move(id) { position = EXPEDITION_SITES.find(site => site.id === id); }
  function go(next) { stage = next; bus.emit('terraform:stage', { stage }); }
  return { bus, stats, inventory, buildSystem, manager, move, go };
}

test('every operation has a distinct permanent upgrade and canonical site metadata', () => {
  const labels = new Set();
  const ids = new Set(EXPEDITION_SITES.map(site => site.id));
  for (const op of EXPEDITIONS) {
    assert.ok(op.perk?.label, op.id);
    labels.add(op.perk.label);
    for (const step of op.steps) assert.ok(ids.has(step.site), step.site);
  }
  assert.equal(labels.size, EXPEDITIONS.length);
  assert.deepEqual(EXPEDITIONS.find(op => op.id === 'mast-baseline').perk.generator, { wind_turbine: 0.65 });
  assert.equal(EXPEDITIONS.find(op => op.id === 'oxygen-link').perk.outpost, 3.5);
});

test('old unfinished site is no longer actionable and exactly its paid stock is refunded', () => {
  const g = fixture();
  g.move('core-shelf');
  assert.ok(g.manager.start('shelf-core'));
  assert.ok(g.manager.perform());
  assert.ok(g.manager.perform());
  assert.equal(g.inventory.count('cobalt'), 1);
  assert.equal(g.inventory.count('ice'), 0);
  g.go(1);
  assert.equal(g.inventory.count('cobalt'), 3);
  assert.equal(g.inventory.count('ice'), 2);
  assert.equal(g.manager.siteStates().find(site => site.id === 'core-shelf').state, 'locked');
  assert.equal(g.manager.start('shelf-core'), false);
  g.go(1);
  assert.equal(g.inventory.count('cobalt'), 3, 'duplicate stage event cannot refund twice');
});

test('completing and restoring the mast changes real wind output once, not outpost range', () => {
  const g = fixture();
  g.move('wind-mast');
  assert.ok(g.manager.start('mast-baseline'));
  assert.ok(g.manager.perform());
  const site = EXPEDITION_SITES[0];
  g.buildSystem.buildings = ['wind_turbine', 'drill_t1'].map(kind => ({ kind, x: site.x, z: site.z }));
  assert.ok(g.manager.perform());
  assert.ok(g.manager.perform('wind'));
  assert.ok(g.manager.perform());
  assert.equal(g.manager.perform(), false, 'commission must run first');
  g.manager.update(60);
  assert.ok(g.manager.perform());
  const output = () => computePower(g.buildSystem.buildings, 0, 0, g.manager.perks).produced;
  assert.equal(output(), 5.65);
  assert.equal(g.manager.perks.outpost, 0);
  assert.equal(g.manager.acceleration(0), 1 + BALANCE.expedition.primaryAcceleration);
  const before = g.inventory.serialize();
  g.manager.restore(g.manager.serialize());
  assert.equal(output(), 5.65);
  assert.deepEqual(g.inventory.serialize(), before);
  assert.equal(g.manager.start('mast-baseline'), false);
});
