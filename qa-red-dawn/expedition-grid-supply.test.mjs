import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';

test('a failed expedition grid check never displays a rounded passing value', () => {
  const buildSystem = { power: { factor: .6499 }, buildings: [
    { kind: 'wind_turbine', x: 20, z: 13 }, { kind: 'drill_t1', x: 20, z: 13 },
  ] };
  let local = true;
  const manager = new ExpeditionManager({ on() {}, emit() {} }, {
    buildSystem, getStage: () => 0, getDaylight: () => 1, localChecklistDetails: () => local,
    getPlayerPosition: () => ({ x: 20, z: 13 }), getVitals: () => ({ oxygen: 100 }),
  });
  manager.restore({ schema: 1, active: 'mast-baseline', progress: { 'mast-baseline': { step: 1 } } });
  const grid = () => manager.status().current.step.checks.find(check => check.id === 'power');
  assert.deepEqual(grid(), { id: 'power', ok: false, label: 'Grid supply just below the 65% requirement' });
  assert.equal(manager.perform(), false);
  local = false;
  assert.deepEqual(grid(), { id: 'power', ok: false, label: 'Grid ≥ 65%' });
  local = true;
  buildSystem.power.factor = .65;
  assert.deepEqual(grid(), { id: 'power', ok: true, label: 'Grid supply 65% / 65% required' });
  assert.equal(manager.perform(), true);
  assert.equal(manager.status().current.stepIndex, 2);
});
