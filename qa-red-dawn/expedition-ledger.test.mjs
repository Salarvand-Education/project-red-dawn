import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeReplay } from './expedition-ledger.mjs';

test('separates executed task time, unproven motion, recovery and passive wait', () => {
  const result = summarizeReplay([
    { phase: 0, category: 'build', seconds: 12, evidence: 'paid 4 Iron and 1 Silicon, added exactly one wind turbine', milestone: 'commission first grid' },
    { phase: 0, category: 'passive', seconds: 8100 },
    { phase: 0, category: 'passive', seconds: 3600 },
    { phase: 0, category: 'goal-travel', seconds: 900 }, // no causal evidence: do not count
    { phase: 0, category: 'recovery', seconds: 88 },
    { phase: 0, category: 'site-action', seconds: 91, evidence: 'diagnostic A through D installed and consumed, site state advanced', milestone: 'site commissioned', branch: 'power-first' },
  ]);
  assert.equal(result.activeSeconds, 103);
  assert.equal(result.breakdownSeconds.unclassified, 900);
  assert.equal(result.breakdownSeconds.recovery, 88);
  assert.equal(result.largestEmptyStretch, 11700);
  assert.ok(result.elapsedSeconds / 3600 > 3 && !result.activeInTarget);
  assert.deepEqual(result.branches, { 0: ['power-first'] });
  assert.equal(result.milestones.length, 2);
});
