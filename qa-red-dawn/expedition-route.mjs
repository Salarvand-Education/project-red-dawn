import assert from 'node:assert/strict';
import { BALANCE, EXPEDITION_SITES, EXPEDITIONS, FIELD_JOBS, MACHINES, STAGES, daylightAt } from '../src/gameplay/TerraformBalance.js';
import { RESOURCE_TYPES } from '../src/gameplay/Resources.js';
import { STRUCTURES } from '../src/gameplay/Machines.js';
import { Water } from '../src/world/Water.js';
import { createGame } from './harness.mjs';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';

// Fresh standard inventory, seeded map, actual build payment, machine rates, gate
// logic, resource depletion/respawn and survival. Walking uses straight-line
// sampled positions rather than player physics; no saved state or metric edits.
const g = createGame({ generateTerrain: true });
const water = new Water(g.scene, g.terrain);
g.build.world.isSubmerged = (x, z) => g.visuals.water > 0 && g.terrain.getHeightAt(x, z) <
  water.lowLevel + (water.highLevel - water.lowLevel) * g.visuals.water;
g.build.world.isOxygenOutpostNear = (x, z) => g.build.power.factor >= BALANCE.power.outpostMinFactor && g.build.buildings.some(
  b => b.kind === 'oxygen_outpost' && !g.build.lockReason(b.kind) && Math.hypot(x - b.x, z - b.z) <= BALANCE.survival.outpostRadius + (g.expedition?.perks.outpost ?? 0));
const routeProfile = process.argv.includes('--alternate') ? 1 : 0;
const routes = new Map(EXPEDITIONS.map(route => [route.id, route]));
const siteById = new Map(EXPEDITION_SITES.map(site => [site.id, site]));
const er = g.expedition = new ExpeditionManager(g.bus, {
  inventory: g.inventory, buildSystem: g.build, getPlayerPosition: () => g.camera.position,
  getDaylight: () => g.environment.daylight, getStage: () => g.terra.stage, getVitals: () => g.stats.getSnapshot(),
});
g.terra.options.expeditions = er;
g.build.world.getExpeditionPerks = () => er.perks;
const config = [
  { wind_turbine: 3, drill_t1: 2, heater_t1: 2 },
  { wind_turbine: 4, solar_panel: 2, climate_array: 3 },
  { thermal_generator: 2, condenser: 4 },
  { thermal_generator: 2, oxygen_outpost: 1, vegetube_t1: 6 },
  { thermal_generator: 3, ecosystem_array: 4 },
];
const t = { walk: 0, mining: 0, build: 0, recover: 0, fieldJobs: 0, expeditionActions: 0, expeditionTravel: 0, survey: 0, forcedWait: 0 };
const snapshots = [];
const collect = {};
let meters = 0;
let deaths = 0;
let maxWait = 0;
let jobsLogged = 0;
const routesDone = [];
const stepKinds = new Set();
const branches = [];
g.bus.on('expedition:completed', ({ id, stage }) => routesDone.push({ id, stage, seconds: g.elapsed }));
const includeJobs = process.argv.includes('--jobs');
let consecutiveWait = 0;
let states = [];
let blockedByIdle = false;
const respectIdle = process.argv.includes('--respect-idle');
const maxStep = Number(process.env.RED_DAWN_STEP ?? 1);
assert.ok(maxStep > 0 && maxStep <= 1);
g.bus.on('stats:died', () => { deaths++; g.stats.revive(); g.pose(0, 0); });
g.bus.on('terraform:stage', ({ stage, name }) => {
  const prev = snapshots.at(-1)?.elapsedSeconds ?? 0;
  snapshots.push({ stage, name, elapsedSeconds: g.elapsed, sinceLastStage: g.elapsed - prev, ...t,
    fleet: Object.fromEntries(Object.keys(MACHINES).map(kind => [kind, g.build.buildings.filter(b => b.kind === kind).length]).filter(([, n]) => n)),
    unlocks: [...Object.entries(MACHINES).filter(([, v]) => v.stage === stage).map(([id]) => id),
      ...Object.keys(RESOURCE_TYPES).filter(id => RESOURCE_TYPES[id].stage === stage)],
  });
});
g.bus.on('terraform:stats', value => { states[value.stage] = value; });

function spend(seconds, type) {
  let left = seconds;
  while (left > 1e-8) {
    const dt = Math.min(maxStep, left);
    t[type] += dt;
    consecutiveWait = type === 'forcedWait' ? consecutiveWait + dt : 0;
    maxWait = Math.max(maxWait, consecutiveWait);
    g.terra.inactive = respectIdle && consecutiveWait > BALANCE.idleProductionGrace;
    if (g.terra.inactive) blockedByIdle = true;
    g.environment.daylight = daylightAt((BALANCE.day.startsAt + (g.elapsed + dt) / BALANCE.day.length) % 1);
    g.tick(dt);
    left -= dt;
  }
}
function walk(x, z, type = 'walk') {
  const from = g.camera.position.clone();
  const distance = Math.hypot(x - from.x, z - from.z);
  if (distance < 1e-5) return;
  const steps = Math.max(1, Math.ceil(distance / 3));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    g.pose(from.x + (x - from.x) * t, from.z + (z - from.z) * t);
    spend(distance / steps / BALANCE.player.walk, type);
  }
  meters += distance;
}
function recover() {
  if (g.stats.oxygen >= 52 && g.stats.hydration >= 25) return;
  walk(0, 0);
  spend(10, 'recover');
}
function gather(id, required) {
  while (g.inventory.count(id) < required) {
    recover();
    const found = g.resources.nearest(id, g.camera.position.x, g.camera.position.z);
    assert.ok(found, `No alive unlocked ${id} accessible for action`);
    const { node, distance } = found;
    const left = Math.max(0, distance - 2.4);
    if (left > 0) walk(g.camera.position.x + (node.x - g.camera.position.x) * left / distance,
      g.camera.position.z + (node.z - g.camera.position.z) * left / distance);
    while (node.alive && g.inventory.count(id) < required) {
      assert.ok(Math.hypot(node.x - g.camera.position.x, node.z - g.camera.position.z) <= BALANCE.mining.reach);
      spend(BALANCE.mining.interval / (1 + er.perks.mining), 'mining');
      assert.ok(g.resources.mine(node, g.elapsed).ok);
      assert.equal(g.inventory.add(RESOURCE_TYPES[id].item, 1), 1);
      collect[id] = (collect[id] ?? 0) + 1;
    }
  }
}
const sites = [];
for (let r = 12; r <= 56; r += 4.5) {
  const n = Math.floor(r * Math.PI * 2 / 5.5);
  for (let a = 0; a < n; a++) sites.push({ x: Math.sin(a * 2 * Math.PI / n) * r, z: Math.cos(a * 2 * Math.PI / n) * r });
}
function install(kind, n, site = null) {
  for (let i = 0; i < n; i++) {
    const cost = MACHINES[kind].cost;
    for (const [id, amount] of Object.entries(cost)) gather(id, amount);
    recover();
    const padding = BALANCE.build.separation;
    const placements = !site ? sites : Array.from({ length: 7 }, (_, ring) => Array.from({ length: 18 }, (_, i) => {
      const angle = i * Math.PI * 2 / 18;
      const radius = ring / 7 * site.radius;
      return { x: site.x + Math.cos(angle) * radius, z: site.z + Math.sin(angle) * radius };
    })).flat();
    const location = placements.find(({ x, z }) => Math.hypot(x, z) <= BALANCE.build.worldLimit && !g.build.world.isSubmerged(x, z) &&
      g.terrain.getSlopeAt(x, z) <= BALANCE.build.maxSlope &&
      g.build.buildings.every(b => Math.hypot(b.x - x, b.z - z) >= STRUCTURES[kind].radius + b.radius + padding + 0.01));
    assert.ok(location, `no legal site slot for ${kind} at ${site?.id ?? 'base'}`);
    const { x, z } = location;
    walk(x, z + BALANCE.build.distance, site ? 'expeditionTravel' : 'walk');
    spend(3, 'build');
    assert.ok(g.place(kind, x, z), `placement failed: ${kind} ${x} ${z} ${g.build._reason}`);
    t.build += 0.05; // placement's validation tick
  }
}

function attemptFieldJob(stage) {
  const options = FIELD_JOBS[stage];
  const job = options.findLast((j, index) => g.terra.phaseProgress() >= j.at && !g.terra.fieldJobsDone.includes(index));
  if (!job || !g.terra.completeFieldJob || g.terra.stage !== stage) return false;
  if (job.daylight !== undefined && g.environment.daylight < job.daylight) return false;
  if (job.darkness !== undefined && g.environment.daylight > job.darkness) return false;
  if (job.power !== undefined && g.build.power.factor < job.power) return false;
  if (job.generators && g.build.buildings.filter(({ kind }) => MACHINES[kind].stage <= stage && MACHINES[kind].powerProduce > 0).length < job.generators) return false;
  if (Object.entries(job.needs ?? {}).some(([kind, amount]) => g.build.buildings.filter(b => b.kind === kind).length < amount)) return false;
  if (job.zone) {
    recover();
    walk(...job.zone, 'fieldJobs');
  } else if (job.nearby) {
    const building = g.build.buildings.find(b => b.kind === job.nearby);
    if (!building) return false;
    walk(building.x, building.z, 'fieldJobs');
  }
  for (const [id, amount] of Object.entries(job.deposit ?? {})) gather(id, amount);
  if (g.terra.stage !== stage) return false;
  if (!g.terra.completeFieldJob()) return false;
  spend(3, 'fieldJobs');
  jobsLogged++;
  walk(0, 0, 'fieldJobs');
  return true;
}

function commissionRoute(stage, phase) {
  const selection = er.status().available[routeProfile];
  assert.ok(selection, `no proposed branch for phase ${stage}`);
  const route = routes.get(selection.id);
  branches.push(route.id);
  assert.ok(er.start(route.id));
  while (!er.status().completed.includes(route.id)) {
    const status = er.status();
    const step = route.steps[status.current.stepIndex];
    const site = siteById.get(step.site);
    stepKinds.add(step.kind);
    for (const [kind, qty] of Object.entries(step.local ?? {})) {
      const count = g.build.buildings.filter(b => b.kind === kind && Math.hypot(b.x - site.x, b.z - site.z) <= site.radius).length;
      if (count < qty) install(kind, qty - count, site);
    }
    for (const [id, n] of Object.entries(step.cost ?? {})) gather(id, n);
    const minimum = step.oxygen ?? BALANCE.expedition.minimumOxygen;
    if (g.stats.oxygen < minimum + 25) { walk(0, 0); spend(6, 'recover'); }
    walk(site.x, site.z, 'expeditionTravel');
    if (g.build.power.factor < (step.grid ?? 0)) {
      install(stage >= 2 ? 'thermal_generator' : 'wind_turbine', stage >= 2 ? 1 : 2);
      walk(site.x, site.z, 'expeditionTravel');
    }
    assert.ok(er.status().current.step.ready, `${route.id} ${step.title}: ${JSON.stringify(er.status().current.step.checks)}`);
    assert.ok(er.perform(step.correct));
    spend(3, 'expeditionActions');
    if (step.kind !== 'commission') continue;
    // A commissioning clock is not an active action. Spend it gathering the
    // stage sample or running a real optional field job if possible.
    if (phase.survey) gather(phase.survey.item, phase.survey.amount);
    if (includeJobs) attemptFieldJob(stage);
    walk(0, 0, 'expeditionTravel');
    const cap = g.elapsed + BALANCE.day.length * 3;
    while (er.status().current.step.progress < 1) {
      if (includeJobs && attemptFieldJob(stage)) continue;
      if (phase.survey && !g.terra.surveyDone && g.terra.phaseProgress() >= BALANCE.surveyStartsAt) {
        assert.ok(g.terra.supplySurvey());
        spend(1, 'survey');
      }
      spend(1, 'forcedWait');
      assert.ok(g.elapsed < cap, `${route.id} commissioning stalled`);
    }
    walk(site.x, site.z, 'expeditionTravel');
    assert.ok(er.perform(), `${route.id} commissioning certification`);
    spend(3, 'expeditionActions');
  }
}

for (let stage = 0; stage < STAGES.length - 1; stage++) {
  assert.equal(g.terra.stage, stage);
  const phase = STAGES[stage];
  for (const [kind, n] of Object.entries(config[stage])) install(kind, n);
  if (phase.survey) gather(phase.survey.item, phase.survey.amount);
  commissionRoute(stage, phase);
  if (g.terra.stage !== stage) continue;
  walk(0, 0);
  // Measure nothing-to-do time; do NOT label standing in the pod as active play.
  // Optional --respect-idle shows what happens to this route without simulated
  // player activity once the cutoff applies. It is expected to reveal a stall.
  while (g.terra.stage === stage) {
    if (phase.survey && !g.terra.surveyDone && g.terra.phaseProgress() >= BALANCE.surveyStartsAt) {
      assert.ok(g.terra.supplySurvey(), 'funded field survey accepted');
      spend(1, 'survey');
    }
    if (includeJobs && attemptFieldJob(stage)) continue;
    spend(1, 'forcedWait');
    if (blockedByIdle && consecutiveWait > BALANCE.idleProductionGrace + 5) break;
    if (g.elapsed > 6 * 3600) break;
  }
  if (g.terra.stage === stage) break;
}
const report = { variant: respectIdle ? 'with idle cutoff' : 'unattended production upper bound', includeJobs, jobsLogged, routeProfile, branches, routesDone, stepKinds: [...stepKinds],
  stage: g.terra.stage, completed: g.terra.stage === STAGES.length - 1, elapsedSeconds: g.elapsed,
  simulatedHours: g.elapsed / 3600, measuredMeaningfulSeconds: g.elapsed - t.forcedWait,
  waitingFraction: t.forcedWait / g.elapsed, maxConsecutiveWaitingSeconds: maxWait,
  breakdownSeconds: t, totalMeters: meters, unitsMined: collect, deaths, blockedByIdle, snapshots,
  lastStatus: states[g.terra.stage] };
console.log(JSON.stringify(report, null, 2));
if (!respectIdle) {
  assert.ok(report.completed, 'expected fresh route to complete');
  assert.equal(routesDone.length, STAGES.length - 1, 'one real site qualification per phase');
  assert.equal(deaths, 0, 'ordinary path should be recoverable without forced death');
}
