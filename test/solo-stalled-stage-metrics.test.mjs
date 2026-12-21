import test from 'node:test';
import assert from 'node:assert/strict';
import { stalledStageMetrics } from '../src/ui/StageMetricOutput.js';

const phase = { nextStage: 'Blue Sky', thresholds: { pressure: 64, heat: 50 },
  values: { pressure: 32, heat: 30, oxygen: 0 }, rates: { pressure: 0, heat: 0, oxygen: 0 } };

test('lists only unmet gate metrics with a known zero delivered rate', () => {
  assert.deepEqual(stalledStageMetrics(phase), ['pressure', 'heat']);
  assert.deepEqual(stalledStageMetrics({ ...phase, rates: { pressure: .01, heat: 0 } }), ['heat']);
  assert.deepEqual(stalledStageMetrics({ ...phase, rates: { pressure: 0, heat: .001 } }), ['pressure']);
  assert.deepEqual(stalledStageMetrics({ ...phase, values: { pressure: 64, heat: 0 } }), ['heat']);
  assert.deepEqual(stalledStageMetrics({ ...phase, values: { pressure: 64, heat: 50 } }), []);
  assert.deepEqual(stalledStageMetrics({ ...phase, values: { pressure: 0 }, rates: { heat: 0 } }), []);
});

test('does not report idle, completion, or unknown rates as missing production', () => {
  for (const state of [{ inactive: true }, { nextStage: null }, { rates: {} }, { thresholds: null }]) {
    assert.deepEqual(stalledStageMetrics({ ...phase, ...state }), []);
  }
});
