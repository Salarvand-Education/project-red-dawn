import assert from 'node:assert/strict';
import test from 'node:test';
import { createPacingActivity, nonWaitSeconds } from '../scripts/pacing-activity.mjs';
import { profiles, simulate } from '../scripts/progression-model.mjs';

const add = values => values.reduce((sum, value) => sum + value, 0);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} differs from ${b}`);

test('pacing waits join across wait kinds and phase boundaries, but active work breaks the streak', () => {
  const log = createPacingActivity();
  log.record('travel', 2);
  log.record('waiting', 4);
  log.record('commissionWait', 2.25);
  const first = log.finishPhase();
  log.record('waiting', 3.75);
  log.record('mining', 0);
  log.record('waiting', 1.25);
  log.record('fieldwork', 0.75);
  log.record('commissionWait', 3);
  const second = log.finishPhase();
  assert.equal(first.longestInactive, 6.25);
  assert.equal(second.longestInactive, 5);
  assert.equal(log.summary().longestInactive, 11.25);
  assert.equal(nonWaitSeconds(log.summary().byActivity), 2.75);
  assert.equal(first.byActivity.travel, 2);
  assert.equal(second.byActivity.travel, 0);
  assert.throws(() => log.record('misc', 1), /Unknown pacing activity/);
  assert.throws(() => log.record('waiting', Infinity), /Invalid pacing duration/);
});

test('balanced simulation phase activity accounts for every modeled second', () => {
  const result = simulate(profiles.balanced);
  const totals = result.byActivity;
  close(add(Object.values(totals)), result.seconds);
  for (const phase of result.trace) {
    close(add(Object.values(phase.byActivity)), phase.seconds);
    assert.ok(phase.longestInactive <= phase.byActivity.waiting + phase.byActivity.commissionWait + 1e-6);
  }
  for (const [activity, total] of Object.entries(totals)) {
    close(add(result.trace.map(phase => phase.byActivity[activity])), total);
  }
  assert.ok(result.longestInactive >= Math.max(...result.trace.map(phase => phase.longestInactive)));
  assert.ok(result.longestInactive <= totals.waiting + totals.commissionWait);
});
