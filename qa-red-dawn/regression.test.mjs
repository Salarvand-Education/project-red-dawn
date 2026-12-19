import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { SaveManager } from '../src/core/SaveManager.js';
import { STRUCTURE_COSTS } from '../src/gameplay/Recipes.js';
import { RESOURCE_TYPES } from '../src/gameplay/Resources.js';
import { createGame, memoryStorage } from './harness.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/legacy-v2.json', import.meta.url), 'utf8'));

test('station parts and construction spend actual resources; deconstruction refunds', () => {
  const g = createGame();
  const kind = 'wind_turbine';
  const before = g.inventory.serialize();
  assert.equal(g.place(kind, 13, 12), true);
  assert.equal(g.build.buildings.length, 1);
  for (const [item, cost] of Object.entries(STRUCTURE_COSTS[kind])) {
    assert.equal(g.inventory.count(item), before.items[item] - cost);
  }
  assert.equal(g.build.remove(g.build.buildings[0]), true);
  assert.equal(g.build.buildings.length, 0);
  assert.deepEqual(g.inventory.serialize(), before);
});

test('a real mining ray works near a node only; depletion and reset work', () => {
  const g = createGame();
  const node = g.resources.nodes.find(node => node.type === 'iron');
  assert.ok(node);
  const target = [node.x, node.y + 0.55, node.z];
  const item = RESOURCE_TYPES[node.type].item;
  const initial = g.inventory.count(item);
  g.input.held = true;
  g.pose(node.x, node.z + 8, target);
  g.advance(1.2, { simulateSurvival: false, simulateInteraction: true });
  assert.equal(g.inventory.count(item), initial, 'far node must not grant inventory');
  g.pose(node.x, node.z + 2.5, target);
  g.advance(4, { simulateSurvival: false, simulateInteraction: true });
  assert.equal(g.inventory.count(item), initial + node.max, 'mine actual units');
  assert.equal(node.alive, false);
  g.resources.reset();
  assert.equal(node.alive, true);
  assert.equal(node.remaining, node.max);
});

test('oxygen falls away from shelter, refills in shelter, and a capsule still works', () => {
  const g = createGame();
  g.pose(40, 10);
  g.advance(40);
  assert.equal(g.stats.inSafeZone, false);
  const low = g.stats.oxygen;
  assert.ok(low < 100 && low > 0);
  const capsules = g.inventory.count('oxygen_capsule');
  assert.equal(g.inventory.use('oxygen_capsule'), true);
  assert.ok(g.stats.oxygen > low);
  assert.equal(g.inventory.count('oxygen_capsule'), capsules - 1);
  g.pose(0, 0);
  g.advance(15);
  assert.equal(g.stats.inSafeZone, true);
  assert.equal(g.stats.oxygen, 100);
});

test('solar night cuts supply and wind restores the ability to progress', () => {
  const g = createGame();
  // Unlock this test fixture's solar input without changing deployed game state elsewhere.
  const stageFromWorld = g.build.world.getStage;
  g.build.world.getStage = () => Math.max(1, stageFromWorld());
  g.build.placeAt('solar_panel', 12, 12);
  g.build.placeAt('drill_t1', 16, 12);
  g.build.placeAt('heater_t1', 20, 12);
  g.environment.daylight = 1;
  g.advance(3);
  const byDay = { ...g.terra.values };
  assert.ok(byDay.pressure > 0 && byDay.heat > 0);
  g.environment.daylight = 0;
  g.advance(3);
  assert.equal(g.build.power.low, true);
  assert.equal(g.build.power.produced, 0);
  assert.deepEqual(g.terra.values, byDay);
  g.build.placeAt('wind_turbine', 24, 12);
  g.advance(3);
  assert.ok(g.build.power.produced > 0);
  assert.ok(g.terra.values.pressure > byDay.pressure);
  assert.ok(g.terra.values.heat > byDay.heat);
});

test('baseline-shaped legacy data restores known inventory, buildings, survival and depleted resources', () => {
  const g = createGame();
  assert.ok(g.resources.nodes.some(({ id }) => id === 'iron_0'));
  g.inventory.restore(fixture.inventory);
  g.build.restore(fixture.buildings);
  g.stats.restore(fixture.stats);
  g.resources.restore(fixture.resources);
  assert.deepEqual(g.inventory.serialize(), fixture.inventory);
  assert.deepEqual(g.build.serialize(), fixture.buildings);
  assert.deepEqual(g.stats.serialize(), fixture.stats);
  const changed = g.resources.serialize();
  for (const item of fixture.resources) assert.ok(changed.some(entry => entry.id === item.id && entry.remaining === item.remaining));
});

test('local persistence handles a save, settings, clear, and corrupt JSON', () => {
  const previousWindow = globalThis.window;
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  try {
    const saves = new SaveManager();
    assert.equal(saves.has(), false);
    storage.setItem('project-red-dawn:save:v1', '{');
    assert.equal(saves.load(), null);
    assert.equal(saves.save({ inventory: fixture.inventory }), true);
    assert.deepEqual(saves.load().inventory, fixture.inventory);
    assert.equal(saves.saveSettings({ shadows: false }), true);
    assert.deepEqual(saves.loadSettings(), { shadows: false });
    saves.clear();
    assert.equal(saves.has(), false);
    assert.deepEqual(saves.loadSettings(), { shadows: false });
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
