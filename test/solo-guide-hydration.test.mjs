import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';
import { Stats } from '../src/player/Stats.js';
import { ITEMS } from '../src/player/Inventory.js';

const { waterRecoveryBelow, flaskEffect, vitalsMax } = BALANCE.survival;
const make = world => new Stats({ emit() {} }, world);
const anywhere = (x, z) => ({ position: { x, z } });

test('Guide hydration advice matches the configured bottle gain and the pod-only refill limit', () => {
  const source = readFileSync(new URL('../src/ui/Hud.js', import.meta.url), 'utf8');
  assert.match(source, /up to \$\{waterRecoveryBelow\}%/);
  assert.match(source, /up to \$\{flaskEffect\} percentage points/);
  assert.equal(ITEMS.water_bottle.amount, flaskEffect);
  const stats = make({ isOxygenOutpostNear: () => true, isHabitatSafe: () => true });
  stats.enabled = true;
  stats.hydration = waterRecoveryBelow - 1;
  stats.update(1, 0, anywhere(0, 3));
  assert.equal(stats.hydration, waterRecoveryBelow);
  stats.update(1, 1, anywhere(0, 3));
  assert.equal(stats.hydration, waterRecoveryBelow);
  stats.update(1, 2, anywhere(30, 21));
  assert.ok(stats.hydration < waterRecoveryBelow);
  stats.hydration = 42;
  stats.addHydration(ITEMS.water_bottle.amount);
  assert.equal(stats.hydration, 42 + flaskEffect);
  stats.addHydration(ITEMS.water_bottle.amount);
  assert.equal(stats.hydration, vitalsMax);
});
