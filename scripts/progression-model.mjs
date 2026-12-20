import * as THREE from 'three';
import { BuildSystem } from '../src/gameplay/BuildSystem.js';
import { Water } from '../src/world/Water.js';
import { Terrain } from '../src/world/Terrain.js';
import { EventBus } from '../src/core/EventBus.js';
import { MACHINES, STAGES, FIELD_JOBS, EXPEDITIONS, EXPEDITION_SITES, BALANCE, daylightAt } from '../src/gameplay/TerraformBalance.js';
import { computePower } from '../src/gameplay/Machines.js';
import { Resources } from '../src/gameplay/Resources.js';
import { Inventory } from '../src/player/Inventory.js';
import { Stats } from '../src/player/Stats.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { Terraforming } from '../src/gameplay/Terraforming.js';
import { createPacingActivity } from './pacing-activity.mjs';

const visual = { setTerraformTarget() {}, setCloudTarget() {}, setTarget() {}, setFloraTarget() {} };
const counts = (...pairs) => Object.fromEntries(pairs);
export const profiles = {
  // Each row commissions *additional* equipment; turbines and machines stay in service.
  balanced: { routes: ['mast-baseline','ravine-air','catchment-line','nursery-trial','seed-bank'], workSpeed: 3.4, buildSeconds: 13, refillBelow: 44, startDelay: 35, routeGap: 22, plans: [
    counts(['wind_turbine', 3], ['drill_t1', 2], ['heater_t1', 2], ['crafting_station', 1]),
    counts(['wind_turbine', 1], ['solar_panel', 2], ['climate_array', 2]),
    counts(['thermal_generator', 2], ['condenser', 3]),
    counts(['thermal_generator', 1], ['vegetube_t1', 5], ['oxygen_outpost', 1]),
    counts(['thermal_generator', 2], ['ecosystem_array', 3]),
  ] },
  solarHeavy: { routes: ['shelf-core','ravine-air','catchment-line','oxygen-link','seed-bank'], workSpeed: 2.65, buildSeconds: 20, refillBelow: 53, startDelay: 60, routeGap: 30, plans: [
    counts(['wind_turbine', 3], ['drill_t1', 2], ['heater_t1', 2], ['crafting_station', 1]),
    counts(['solar_panel', 4], ['climate_array', 2]),
    counts(['thermal_generator', 1], ['solar_panel', 3], ['condenser', 3]),
    counts(['thermal_generator', 1], ['solar_panel', 2], ['vegetube_t1', 5], ['oxygen_outpost', 1]),
    counts(['thermal_generator', 1], ['solar_panel', 3], ['ecosystem_array', 3]),
  ] },
  expanded: { routes: ['shelf-core','ridge-calibration','storm-reserve','oxygen-link','habitat-link'], workSpeed: 4.25, buildSeconds: 9, refillBelow: 37, startDelay: 20, routeGap: 16, plans: [
    counts(['wind_turbine', 5], ['drill_t1', 3], ['heater_t1', 3], ['crafting_station', 1]),
    counts(['wind_turbine', 2], ['solar_panel', 2], ['climate_array', 4]),
    counts(['thermal_generator', 4], ['condenser', 4]),
    counts(['thermal_generator', 2], ['vegetube_t1', 7], ['oxygen_outpost', 2]),
    counts(['thermal_generator', 3], ['ecosystem_array', 4]),
  ] },
};

export function simulate(profile) {
  const bus = new EventBus();
  const scene = new THREE.Scene();
  const terrain = new Terrain();
  const resources = new Resources(scene, bus, terrain);
  let time = 0;
  let previousStageAt = 0;
  let trips = 0;
  let walkMeters = 0;
  let ore = 0;
  let deaths = 0;
  const activityLog = createPacingActivity();
  let assignments = 0;
  let x = 0;
  let z = 0;
  let sunlight = daylightAt(BALANCE.day.startsAt);
  const trace = [];
  const water = new Water(scene, terrain);
  const cfg = BALANCE.survival;
  const inside = (u, v, b) => Math.hypot(u - b.x, v - b.z) <= cfg.outpostRadius + expeditions.perks.outpost;
  const stats = new Stats(bus, {
    getDaylight: () => sunlight,
    getStage: () => terraform.stage,
    getExpeditionPerks: () => expeditions.perks,
    isOxygenOutpostNear: (u, v) => grid.power.factor >= BALANCE.power.outpostMinFactor &&
      buildings.some((b) => b.kind === 'oxygen_outpost' && inside(u, v, b)),
  });
  const inventory = new Inventory(bus, stats);
  const grid = new BuildSystem(scene, bus, terrain, {
    getStage: () => terraform.stage,
    isSubmerged: (u, v) => water.mesh.visible && terrain.getHeightAt(u, v) <= water.getLevel(),
  }, inventory, { burst() {} });
  const buildings = grid.buildings;
  const expeditions = new ExpeditionManager(bus, { buildSystem: grid, inventory,
    getPlayerPosition: () => ({ x, z }), getDaylight: () => sunlight, getVitals: () => stats.getSnapshot(),
    getStage: () => terraform.stage });
  const terraform = new Terraforming(bus, grid, visual, water, visual, inventory,
    { getPlayerPosition: () => ({ x, z }), getDaylight: () => sunlight, expeditions });
  const camera = { position: { x, z } };
  inventory.reset();
  bus.on('stats:died', () => { deaths++; throw new Error(`Modeled surveyor died at ${time}s`); });
  bus.on('terraform:stage', ({ stage, name }) => {
    resources.setStage(stage);
    water.setLevelInstant(STAGES[stage].lake);
    trace.push({ stage, name, seconds: time - previousStageAt, cumulative: time, ...activityLog.finishPhase(),
      machines: Object.fromEntries(Object.keys(MACHINES).map((kind) => [kind, buildings.filter((b) => b.kind === kind).length]).filter(([, n]) => n)) });
    previousStageAt = time;
  });

  function advance(seconds, activity) {
    for (let left = seconds; left > 1e-7;) {
      const dt = Math.min(left, 1);
      time += dt;
      activityLog.record(activity, dt);
      if (time > 60 * 60 * 7) throw new Error(`Profile stalled at ${STAGES[terraform.stage].name}`);
      sunlight = daylightAt((BALANCE.day.startsAt + time / BALANCE.day.length) % 1);
      grid.power = computePower(buildings, sunlight, terraform.stage, expeditions.perks);
      camera.position.x = x;
      camera.position.z = z;
      stats.update(dt, time, camera);
      resources.update(dt, time);
      expeditions.update(dt);
      terraform.update(dt);
      if (terraform.stage === STAGES.length - 1) return;
      left -= dt;
    }
  }

  function move(tx, tz, activity = 'travel') {
    let distance = Math.hypot(tx - x, tz - z);
    walkMeters += distance;
    while (distance > 1e-7 && terraform.stage < STAGES.length - 1) {
      const chunk = Math.min(distance, profile.workSpeed);
      x += (tx - x) * chunk / distance;
      z += (tz - z) * chunk / distance;
      advance(chunk / profile.workSpeed, activity);
      distance -= chunk;
    }
  }

  function refill(force = false) {
    if (!force && stats.oxygen > profile.refillBelow && stats.hydration > 20) return;
    if (stats.hydration < 29 && inventory.count('water_bottle')) inventory.use('water_bottle');
    if (stats.oxygen < 40 && inventory.count('oxygen_capsule')) inventory.use('oxygen_capsule');
    if (force || stats.oxygen <= profile.refillBelow || stats.hydration <= 20) {
      const outposts = grid.power.factor >= BALANCE.power.outpostMinFactor && stats.hydration > 23
        ? buildings.filter((b) => b.kind === 'oxygen_outpost') : [];
      const target = [{ x: 0, z: 0 }, ...outposts].sort((a, b) =>
        Math.hypot(x - a.x, z - a.z) - Math.hypot(x - b.x, z - b.z))[0];
      trips++;
      move(target.x, target.z, 'recovery');
      // Spend only the actual refill time. Return to the pod for emergency hydration.
      const oxygenTime = (cfg.vitalsMax - stats.oxygen) / cfg.oxygenRefill;
      const waterTime = target.x === 0 && target.z === 0 ? Math.max(0, (cfg.waterRecoveryBelow - stats.hydration) / cfg.podWaterRefill) : 0;
      advance(Math.max(oxygenTime, waterTime), 'recovery');
    }
  }

  function acquire(cost) {
    for (const [item, count] of Object.entries(cost)) {
      while (inventory.count(item) < count) {
        refill();
        const hit = resources.nearest(item, x, z);
        if (!hit) { refill(true); advance(profile.routeGap, 'waiting'); continue; }
        const { node } = hit;
        // Actual deposit positions/distances and hold-to-mine cadence. Speed is
        // lower than sprint to budget approaches, detours and looking around.
        move(node.x, node.z);
        advance(profile.routeGap / 4, 'mining');
        while (node.alive && inventory.count(item) < count) {
          advance(BALANCE.mining.interval / (1 + expeditions.perks.mining), 'mining');
          if (!resources.mine(node, time).ok) throw new Error(`Could not mine an unlocked ${item}`);
          inventory.add(item, 1);
          ore++;
        }
      }
    }
  }

  function commission(kind, worksite = null) {
    const { cost, stage } = MACHINES[kind];
    if (stage > terraform.stage) throw new Error(`Attempted early placement: ${kind}`);
    acquire(cost);
    refill();
    // Space the base in an expanding ring, on low-slope dry land; reserve a
    // more distant oxygen site. This is a route estimate, not mouse automation.
    let slot = null;
    const preferredRadius = worksite ? worksite.radius * 0.50 : kind === 'oxygen_outpost' ? 37 : 11 + Math.sqrt(buildings.length) * 3.5;
    for (let i = 0; i < 96 && !slot; i++) {
      const angle = (buildings.length + i) * 2.39996323;
      const r = preferredRadius + Math.floor(i / 24) * (worksite ? 1 : 3);
      const u = (worksite?.x ?? 0) + Math.cos(angle) * r;
      const v = (worksite?.z ?? 0) + Math.sin(angle) * r;
      const standing = { position: { x: u - Math.cos(angle) * BALANCE.build.distance, z: v - Math.sin(angle) * BALANCE.build.distance } };
      if (grid._validate(kind, u, v, standing).valid) slot = { u, v, standing };
    }
    if (!slot) throw new Error(`Could not find legal dry ground for ${kind}`);
    move(slot.standing.position.x, slot.standing.position.z);
    advance(profile.buildSeconds, 'building');
    if (!inventory.pay(cost)) throw new Error(`Could not afford ${kind}`);
    grid.placeAt(kind, slot.u, slot.v);
  }

  function doFieldwork(phase) {
    // Mirror the board's current assignment order; the engine verifies every claim.
    const job = FIELD_JOBS[phase].findLast((job, index) => terraform.phaseProgress() >= job.at && !terraform.fieldJobsDone.includes(index));
    if (!job || (job.daylight !== undefined && sunlight < job.daylight) ||
      (job.darkness !== undefined && sunlight > job.darkness) ||
      (job.power !== undefined && grid.power.factor < job.power)) return false;
    if (job.deposit) acquire(job.deposit);
    if (job.zone) { refill(); move(...job.zone, 'fieldwork'); }
    if (job.nearby) {
      const b = buildings.find(({ kind }) => kind === job.nearby);
      if (!b) return false;
      move(b.x, b.z, 'fieldwork');
    }
    if (terraform.stage !== phase) return false;
    advance(3, 'fieldwork');
    if (terraform.stage !== phase) return false;
    if (terraform.completeFieldJob()) { assignments++; return true; }
    return false;
  }

  function doExpedition(phase) {
    const route = EXPEDITIONS.find(route => route.id === profile.routes[phase]);
    if (!route || !expeditions.start(route.id)) throw new Error(`Cannot start ${route?.id}`);
    for (const step of route.steps) {
      const site = EXPEDITION_SITES.find(site => site.id === step.site);
      if (step.cost) acquire(step.cost);
      if (step.local) for (const [kind, needed] of Object.entries(step.local)) {
        const actual = buildings.filter(b => b.kind === kind && Math.hypot(b.x - site.x, b.z - site.z) <= site.radius).length;
        for (let n = actual; n < needed; n++) commission(kind, site);
      }
      refill();
      move(site.x, site.z, 'expedition');
      if (stats.oxygen < (step.oxygen ?? BALANCE.expedition.minimumOxygen)) {
        refill(true);
        move(site.x, site.z, 'expedition');
      }
      advance(step.kind === 'diagnosis' ? 12 : 4, 'expedition');
      if (!expeditions.perform(step.correct)) {
        if (!expeditions.status().current.step.checks.every(c => c.ok || c.id === 'power')) {
          throw new Error(`Blocked ${route.id}/${step.kind}: ${JSON.stringify(expeditions.status().current.step.checks)}`);
        }
        // Try recovery by improving the actual continuous grid, not setting a power override.
        commission(phase >= 2 ? 'thermal_generator' : 'wind_turbine');
        refill();
        move(site.x, site.z, 'expedition');
        if (!expeditions.perform(step.correct)) throw new Error(`Cannot recover ${route.id}/${step.kind}`);
      }
      if (step.seconds) {
        const starting = expeditions.current().record.elapsed;
        const target = step.seconds;
        while (expeditions.current().record.elapsed < target) {
          refill();
          if (Math.hypot(x, z) > 9) move(0, 7.4, 'recovery');
          advance(12, 'commissionWait');
          if (expeditions.current().record.elapsed === starting && time - lastCommission > BALANCE.day.length) {
            commission(phase >= 2 ? 'thermal_generator' : 'wind_turbine');
            lastCommission = time;
          }
        }
        refill();
        move(site.x, site.z, 'expedition');
        advance(3, 'expedition');
        if (!expeditions.perform()) throw new Error(`Cannot certify ${route.id}: ${JSON.stringify(expeditions.status().current.step.checks)}`);
      }
    }
  }

  let lastCommission = 0;
  advance(profile.startDelay, 'orientation');
  for (let phase = 0; phase < STAGES.length - 1; phase++) {
    if (terraform.stage !== phase) throw new Error(`Unexpected phase ${terraform.stage}`);
    const survey = STAGES[phase].survey;
    for (const [kind, count] of Object.entries(profile.plans[phase])) {
      for (let n = 0; n < count; n++) commission(kind);
    }
    lastCommission = time;
    doExpedition(phase);
    if (survey) acquire({ [survey.item]: survey.amount });
    while (terraform.stage === phase) {
      if (survey) terraform.supplySurvey();
      if (terraform.stage !== phase || doFieldwork(phase)) continue;
      // Count time with no concrete action as waiting, not as active gameplay.
      // Wait on the pod pad so artificially walking in circles never counts.
      if (Math.hypot(x, z) > 7.5) move(0, 7.4);
      advance(profile.routeGap, 'waiting');
    }
  }
  return { seconds: trace.at(-1).cumulative, trace, trips, walkMeters, ore, deaths, ...activityLog.summary(), assignments, completedRoutes: expeditions.status().completed };
}
