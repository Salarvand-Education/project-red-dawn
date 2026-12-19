import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALANCE, EXPEDITIONS, EXPEDITION_SITES, STAGES } from '../src/gameplay/TerraformBalance.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { createGame } from './harness.mjs';

// These are adversarial setup fixtures and do not count toward pacing tests.
function fixture(startStage = 0) {
  const g = createGame({ generateTerrain: true });
  g.terra.restore({ schema: 1, stage: startStage, values: Object.assign({}, ...STAGES.slice(0, startStage).map(stage => stage.gate)) });
  g.resources.setStage(startStage);
  let observed;
  g.bus.on('expedition:status', value => { observed = value; });
  const expedition = new ExpeditionManager(g.bus, {
    inventory: g.inventory, buildSystem: g.build, getPlayerPosition: () => g.camera.position,
    getDaylight: () => g.environment.daylight, getStage: () => g.terra.stage, getVitals: () => g.stats.getSnapshot(),
  });
  const status = () => { expedition.publish(); return observed; };
  return { g, expedition, status };
}
function siteList() { return Array.isArray(EXPEDITION_SITES) ? EXPEDITION_SITES : Object.values(EXPEDITION_SITES); }

test('ten distinct deterministic operation sites, and exactly two legal choices per active phase', () => {
  const sites = siteList();
  assert.equal(sites.length, 10);
  assert.equal(new Set(sites.map(s => s.id)).size, 10);
  assert.equal(new Set(sites.map(s => `${s.x}:${s.z}`)).size, 10);
  for (const site of sites) assert.ok(site.title && site.kind && site.radius > 0 && Number.isFinite(site.x) && Number.isFinite(site.z));
  const operatingChoices = [];
  for (let phase = 0; phase < STAGES.length - 1; phase++) {
    const { expedition, status } = fixture(phase);
    const report = status();
    assert.equal(report.stage, phase);
    assert.equal(report.available.length, 2);
    assert.ok(report.available.every(x => x.id && x.title && x.summary));
    assert.equal(expedition.qualifies(phase), false);
    operatingChoices.push(...report.available.map(x => x.id));
  }
  assert.equal(new Set(operatingChoices).size, 10);
});

test('a future site and unknown selection cannot start or mint progress, then both legal alternatives activate', () => {
  const first = fixture(0);
  const second = fixture(1);
  const alternatives = first.status().available;
  const locked = second.status().available[0];
  const initialInventory = first.g.inventory.serialize();
  const initialSave = first.expedition.serialize();
  first.expedition.start(locked.id);
  first.expedition.start('unknown-operation-test');
  first.expedition.perform('unknown-choice-test');
  assert.deepEqual(first.expedition.serialize(), initialSave);
  assert.deepEqual(first.g.inventory.serialize(), initialInventory);
  assert.equal(first.expedition.qualifies(0), false);
  for (const { id } of alternatives) {
    first.expedition.start(id);
    const { current } = first.status();
    assert.equal(current.id, id);
    assert.ok(current.totalSteps > 1);
    assert.ok(current.step.title && current.step.kind);
  }
  const checkpoint = first.expedition.serialize();
  const restored = fixture(0);
  restored.expedition.restore(checkpoint);
  assert.equal(restored.status().current.id, alternatives[1].id);
  assert.deepEqual(restored.expedition.serialize(), checkpoint);
  assert.equal(restored.expedition.qualifies(0), false);
});

function routeAndSite(id) {
  const route = EXPEDITIONS.find(route => route.id === id);
  return [route, EXPEDITION_SITES.find(site => site.id === route.steps[0].site)];
}

test('mine-to-supply branch denies distant/depleted action, preserves payment on switch/load, and awards only once', () => {
  const f = fixture(0);
  const { g, expedition, status } = f;
  const [route, site] = routeAndSite('shelf-core');
  const other = status().available.find(x => x.id !== route.id);
  assert.ok(expedition.start(route.id));
  assert.ok(!expedition.perform(), 'cannot advance from outside the site');
  g.pose(site.x, site.z);
  g.stats.oxygen = 0;
  assert.ok(!expedition.perform(), 'cannot work with empty suit');
  g.stats.oxygen = 100;
  assert.ok(expedition.perform(), 'survey on site');
  const supplied = route.steps[1].cost;
  const stock = g.inventory.serialize();
  const [item, amount] = Object.entries(supplied)[0];
  const have = g.inventory.count(item);
  g.inventory.remove(item, have - amount + 1);
  assert.ok(!expedition.perform(), 'cannot deliver with a shortfall');
  g.inventory.restore(stock);
  assert.ok(expedition.perform());
  for (const [item, amount] of Object.entries(supplied)) assert.equal(g.inventory.count(item), stock.items[item] - amount);
  assert.equal(status().current.stepIndex, 2);
  assert.ok(expedition.start(other.id));
  assert.ok(expedition.start(route.id));
  assert.equal(status().current.stepIndex, 2, 'switch did not charge twice or discard step');
  const snapshot = expedition.serialize();
  const restored = fixture(0);
  restored.g.inventory.restore(g.inventory.serialize());
  restored.expedition.restore(snapshot);
  restored.g.pose(site.x, site.z);
  const diagnosis = route.steps[2];
  const wrong = diagnosis.options.find(item => item.id !== diagnosis.correct).id;
  assert.ok(!restored.expedition.perform(wrong));
  assert.equal(restored.status().current.stepIndex, 2);
  assert.deepEqual(restored.g.inventory.serialize(), g.inventory.serialize());
  assert.ok(restored.expedition.perform(diagnosis.correct));
  assert.ok(restored.expedition.perform());
  const commissioning = route.steps[3];
  restored.expedition.update(commissioning.seconds);
  assert.ok(restored.expedition.perform());
  assert.ok(restored.expedition.qualifies(0));
  assert.ok(restored.expedition.acceleration(0) > 1);
  for (const [item, amount] of Object.entries(route.reward)) assert.equal(restored.g.inventory.count(item), g.inventory.count(item) + amount);
  assert.ok(!restored.expedition.start(route.id));
  assert.ok(!restored.expedition.perform());
});

test('night commissioning preserves partial time through save; power, darkness and local fleet must hold', () => {
  const f = fixture(2);
  const { expedition, g, status } = f;
  const [route, site] = routeAndSite('storm-reserve');
  assert.ok(expedition.start(route.id));
  g.pose(site.x, site.z);
  assert.ok(expedition.perform());
  const tooFar = g.build.placeAt('thermal_generator', site.x + site.radius + 0.2, site.z);
  assert.ok(!expedition.perform(), 'outside-radius generator cannot qualify');
  g.build.remove(tooFar, { refund: false });
  const generator = g.build.placeAt('thermal_generator', site.x + 2, site.z);
  assert.ok(expedition.perform());
  assert.ok(expedition.perform(route.steps[2].correct));
  const step = route.steps[3];
  g.build.power.factor = step.grid - 0.01;
  assert.ok(!expedition.perform(), 'brownout prevents starting the test');
  g.build.power.factor = 1;
  g.environment.daylight = 1;
  assert.ok(expedition.perform(), 'daytime can queue the test');
  expedition.update(step.seconds * 2);
  assert.equal(status().current.step.elapsed, 0, 'daytime must not count');
  g.environment.daylight = 0;
  expedition.update(step.seconds / 3);
  assert.equal(status().current.step.elapsed, step.seconds / 3);
  g.build.remove(generator, { refund: false });
  expedition.update(step.seconds);
  assert.equal(status().current.step.elapsed, step.seconds / 3, 'removed local component pauses without erasing work');
  const snapshot = expedition.serialize();
  const r = fixture(2);
  r.expedition.restore(snapshot);
  assert.deepEqual(r.expedition.serialize(), snapshot);
  assert.equal(r.status().current.step.elapsed, step.seconds / 3);
  const replacement = r.g.build.placeAt('thermal_generator', site.x + 2, site.z);
  assert.ok(replacement);
  r.g.environment.daylight = 0;
  r.g.build.power.factor = step.grid - 0.01;
  r.expedition.update(step.seconds);
  assert.equal(r.status().current.step.elapsed, step.seconds / 3, 'brownout pauses without erasing work');
  r.g.build.power.factor = 1;
  r.expedition.update(step.seconds);
  assert.equal(r.status().current.step.elapsed, step.seconds);
  assert.ok(!r.expedition.perform(), 'must return in person to verify');
  r.g.pose(site.x, site.z);
  r.g.stats.oxygen = BALANCE.expedition.minimumOxygen + 1;
  assert.ok(r.expedition.perform());
  assert.equal(r.status().current, null);
  assert.ok(r.expedition.qualifies(2));
});

test('integrated terraforming gate cannot skip site operation even with pollution/heat targets and fleet', () => {
  const { g, expedition } = fixture(0);
  g.terra.options.expeditions = expedition;
  const [route, site] = routeAndSite('shelf-core');
  for (const [kind, n] of Object.entries(STAGES[0].machines)) for (let i = 0; i < n; i++) g.build.placeAt(kind, 20 + i * 4, 20);
  g.build.power.factor = 1;
  g.terra.update(90000);
  for (const [key, threshold] of Object.entries(STAGES[0].gate)) assert.equal(g.terra.values[key], threshold);
  assert.equal(g.terra.stage, 0);
  assert.equal(g.visuals.sky, 0);
  assert.ok(expedition.start(route.id));
  g.pose(site.x, site.z);
  assert.ok(expedition.perform());
  assert.ok(expedition.perform());
  assert.ok(expedition.perform(route.steps[2].correct));
  assert.ok(expedition.perform());
  expedition.update(route.steps[3].seconds);
  assert.ok(expedition.perform());
  assert.ok(expedition.qualifies(0));
  g.terra.update(0);
  assert.equal(g.terra.stage, 1);
  assert.ok(g.visuals.sky > 0);
  assert.equal(g.visuals.rain, 0);
});

test('expired uncompleted route locks and refunds exactly its paid supplies without removing machinery', () => {
  const f = fixture(0);
  const { expedition, g } = f;
  g.terra.options.expeditions = expedition;
  const [shelf, shelfSite] = routeAndSite('shelf-core');
  const [mast, mastSite] = routeAndSite('mast-baseline');
  for (const [kind, n] of Object.entries(STAGES[0].machines)) for (let i = 0; i < n; i++) g.build.placeAt(kind, mastSite.x + i * 5, mastSite.z);
  g.build.placeAt('wind_turbine', mastSite.x, mastSite.z + 4);
  g.build.power.factor = 1;
  assert.ok(expedition.start(shelf.id));
  g.pose(shelfSite.x, shelfSite.z);
  assert.ok(expedition.perform());
  const beforeSupplies = g.inventory.serialize();
  assert.ok(expedition.perform());
  assert.ok(expedition.start(mast.id));
  g.pose(mastSite.x, mastSite.z);
  assert.ok(expedition.perform());
  assert.ok(expedition.perform());
  assert.ok(expedition.perform(mast.steps[2].correct));
  assert.ok(expedition.perform());
  expedition.update(mast.steps[3].seconds);
  assert.ok(expedition.perform());
  const fleet = g.build.serialize();
  g.terra.update(90000);
  assert.equal(g.terra.stage, 1);
  for (const [id] of Object.entries(shelf.steps[1].cost)) {
    assert.equal(g.inventory.count(id), (beforeSupplies.items[id] ?? 0) + (mast.reward[id] ?? 0));
  }
  assert.deepEqual(g.build.serialize(), fleet);
  assert.equal(expedition.siteStates().find(x => x.id === shelfSite.id).state, 'locked');
  assert.equal(expedition.siteStates().find(x => x.id === mastSite.id).state, 'complete');
  assert.ok(!expedition.start(shelf.id));
  assert.ok(!expedition.status().available.some(route => route.id === shelf.id));
});

test('alternative route perks are different, displayed, and survive reload in the actual grid/suit model', () => {
  assert.ok(EXPEDITIONS.every(route => typeof route.perk?.label === 'string' && route.perk.label.length));
  const expected = [
    ['mast-baseline', 'generator', 'wind_turbine', 0.65],
    ['shelf-core', 'mining', null, 0.20],
    ['ridge-calibration', 'demand', 'heater_t1', 1],
    ['ravine-air', 'oxygen', null, 0.11],
    ['catchment-line', 'demand', 'condenser', 1.5],
    ['storm-reserve', 'generator', 'thermal_generator', 3],
    ['nursery-trial', 'demand', 'vegetube_t1', 1],
    ['oxygen-link', 'outpost', null, 3.5],
    ['habitat-link', 'demand', 'ecosystem_array', 2],
    ['seed-bank', 'health', null, 0.25],
  ];
  for (const [id, field, kind, expectedValue] of expected) {
    const route = EXPEDITIONS.find(c => c.id === id);
    const { g, expedition } = fixture(route.stage);
    g.build.world.getExpeditionPerks = () => expedition.perks;
    const baseline = createGame();
    baseline.build.world.getStage = () => route.stage;
    expedition.restore({ schema: 1, progress: { [id]: { step: route.steps.length } } });
    assert.equal(kind ? expedition.perks[field][kind] : expedition.perks[field], expectedValue, `${id} effect`);
    if (field === 'generator' || field === 'demand') {
      for (const game of [g, baseline]) {
        game.build.placeAt(kind, 20, 20);
        game.tick(0.05, { simulateSurvival: false });
      }
      const key = field === 'generator' ? 'produced' : 'consumed';
      const actual = g.build.power[key] - baseline.build.power[key];
      assert.ok(Math.abs(actual - expectedValue * (field === 'generator' ? 1 : -1)) < 1e-9);
    }
    if (field === 'oxygen' || field === 'health') {
      for (const game of [g, baseline]) {
        game.pose(24, 22);
        game.stats.health = 50;
        game.advance(5);
      }
      assert.ok(g.stats[field] > baseline.stats[field], `${id} actual survival improvement`);
    }
  }
});
