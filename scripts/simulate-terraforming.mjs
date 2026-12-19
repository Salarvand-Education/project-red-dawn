import { profiles, simulate } from './progression-model.mjs';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';
const clock = (seconds) => new Date(Math.round(seconds) * 1000).toISOString().slice(11, 19);
console.log('Model: unpaused simulation time; real deposit positions, mining, day/night, power, build costs and suit model. No accelerated game settings or seeded inventory beyond the expedition kit.');
for (const [name, profile] of Object.entries(profiles)) {
  const result = simulate(profile);
  console.log(`\n${name}: ${clock(result.seconds)} · ${result.ore} ore mined · ${result.trips} refill trips · ${result.deaths} deaths · ${result.assignments} field assignments`);
  console.log(Object.entries(result.byActivity).map(([name, seconds]) => `${name} ${clock(seconds)}`).join(' · '));
  console.table(result.trace.map((row) => ({ reached: row.name, phase: clock(row.seconds), cumulative: clock(row.cumulative) })));
  if (result.seconds < BALANCE.targetHours[0] * 3600 || result.seconds > BALANCE.targetHours[1] * 3600) process.exitCode = 1;
}
