import { profiles, simulate } from './progression-model.mjs';
import { nonWaitSeconds } from './pacing-activity.mjs';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';
const strictActive = process.argv.includes('--strict-active');
const clock = (seconds) => new Date(Math.round(seconds) * 1000).toISOString().slice(11, 19);
console.log('Model: unpaused simulation time; real deposit positions, mining, day/night, power, build costs and suit model. No accelerated game settings or seeded inventory beyond the expedition kit.');
for (const [name, profile] of Object.entries(profiles)) {
  const result = simulate(profile);
  console.log(`\n${name}: ${clock(result.seconds)} · ${result.ore} ore mined · ${result.trips} refill trips · ${result.deaths} deaths · ${result.assignments} field assignments`);
  console.log(`Routes: ${result.completedRoutes.join(', ')}`);
  console.log(Object.entries(result.byActivity).map(([name, seconds]) => `${name} ${clock(seconds)}`).join(' · '));
  console.log(`Longest continuous inactive stretch: ${clock(result.longestInactive)}`);
  console.table(result.trace.map(({ name, seconds, cumulative, byActivity, longestInactive }) => ({
    reached: name, phase: clock(seconds), cumulative: clock(cumulative), 'non-wait': clock(nonWaitSeconds(byActivity)),
    travel: clock(byActivity.travel), recovery: clock(byActivity.recovery),
    'commission wait': clock(byActivity.commissionWait), waiting: clock(byActivity.waiting), 'longest inactive': clock(longestInactive),
  })));
  const nonWait = nonWaitSeconds(result.byActivity);
  const inRange = seconds => seconds >= BALANCE.targetHours[0] * 3600 && seconds <= BALANCE.targetHours[1] * 3600;
  console.log(`Elapsed target: ${inRange(result.seconds) ? 'in range' : 'outside range'}; non-wait: ${clock(nonWait)} (${inRange(nonWait) ? 'in range' : 'outside active target'})`);
  if (strictActive && !inRange(nonWait)) process.exitCode = 1;
}
