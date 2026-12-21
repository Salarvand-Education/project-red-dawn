import assert from 'node:assert/strict';
import test from 'node:test';
import { describeStageProduction } from '../src/ui/StageProductionRates.js';

test('Stage production shows actual positive rates for current stage targets only', () => {
  assert.equal(describeStageProduction({ thresholds: { pressure: 64, heat: 50 },
    rates: { pressure: .0625, heat: 0, oxygen: .5 } }), 'Producing now: Pressure +0.063 nPa/s');
});

test('Stage production distinguishes small positive rates from zero and keeps units per metric', () => {
  assert.equal(describeStageProduction({ thresholds: { heat: 50, water: 1570 }, rates: { heat: .0002, water: .18 } }),
    'Producing now: Heat less than 0.001 pK/s · Water +0.18 water/s');
});

test('Stage production has no readout without positive finite rates and known targets', () => {
  assert.equal(describeStageProduction({ thresholds: null, rates: { pressure: 1 } }), '');
  assert.equal(describeStageProduction({ thresholds: { heat: 50, pressure: 64, unknown: 1 },
    rates: { heat: NaN, pressure: -1, unknown: 2 } }), '');
});
