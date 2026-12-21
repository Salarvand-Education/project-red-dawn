import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';
import { Stats } from '../src/player/Stats.js';

const { waterRecoveryBelow: cap } = BALANCE.survival;
const at = (x, z) => ({ position: { x, y: 0, z } });

test('the refill cue follows the pod, not other oxygen safe zones, and stops at the actual cap', () => {
  const stats = new Stats(new EventBus(), { isOxygenOutpostNear: x => x === 30 });
  stats.restore({ oxygen: 70, hydration: cap - 10, health: 100 });
  assert.equal(stats.getSnapshot().podHydrationRefilling, false);
  stats.update(.5, 0, at(30, 20));
  assert.equal(stats.getSnapshot().inSafeZone, true);
  assert.equal(stats.getSnapshot().podHydrationRefilling, false);
  assert.ok(stats.hydration < cap - 10);
  stats.update(.5, 1, at(0, 3));
  assert.equal(stats.getSnapshot().podHydrationRefilling, true);
  assert.ok(stats.hydration > cap - 10);
  assert.equal('podHydrationRefilling' in stats.serialize(), false);
  stats.update(10, 2, at(0, 3));
  assert.equal(stats.hydration, cap);
  assert.equal(stats.getSnapshot().podHydrationRefilling, false);
  stats.restore({ oxygen: 70, hydration: cap - 10, health: 100 });
  assert.equal(stats.getSnapshot().podHydrationRefilling, false);
});
