import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { BALANCE, MACHINES, METRICS, PHASE_RESOURCES, STAGES } from '../src/gameplay/TerraformBalance.js';
import { createGame } from './harness.mjs';
import { RETROFIT_BENCH } from '../src/gameplay/MachineRetrofits.js';

const legacy = JSON.parse(readFileSync(new URL('./fixtures/legacy-v2.json', import.meta.url), 'utf8'));
const allHistoricalMetrics = Object.assign({}, ...STAGES.map(x => x.gate));
const stageFixture = (stage, fill = true) => ({
  schema: 1, stage, surveyDone: false,
  values: Object.assign({}, ...STAGES.slice(0, stage + Number(fill)).map(x => x.gate)),
});

function assertStageVisuals(g, stage) {
  const p = STAGES[stage];
  assert.deepEqual(g.visuals, { sky: p.sky, land: p.flora, rain: p.cloud, water: p.lake, flora: p.flora });
  if (stage < 1) assert.equal(g.visuals.sky, 0);
  if (stage < 2) assert.equal(g.visuals.rain, 0);
  if (stage < 3) assert.equal(g.visuals.water, 0);
  if (stage < 4) assert.equal(g.visuals.flora, 0);
}

test('stage metadata has a goal and real machine and resource unlocks at each advancement', () => {
  const g = createGame({ generateTerrain: true });
  const status = [];
  g.bus.on('terraform:stats', value => status.push(value));
  for (let stage = 0; stage < STAGES.length; stage++) {
    g.terra.restore(stageFixture(stage, false));
    g.resources.setStage(g.terra.stage);
    assert.equal(g.terra.stage, stage);
    const p = status.at(-1);
    assert.equal(p.stage, stage);
    assert.ok(p.goal.trim());
    assert.equal(p.nextStage, STAGES[stage + 1]?.name ?? null);
    if (stage) {
      assert.ok(Object.values(MACHINES).some(machine => machine.stage === stage));
      assert.ok(Object.values(PHASE_RESOURCES).some(item => item.stage === stage));
    }
    for (const [kind, m] of Object.entries(MACHINES)) assert.equal(Boolean(g.build.lockReason(kind)), m.stage > stage || kind === RETROFIT_BENCH.kind, kind);
    for (const [type, item] of Object.entries(PHASE_RESOURCES)) {
      assert.equal(Boolean(g.resources.nearest(type, 0, 0)), item.stage <= stage, type);
      if (item.stage > stage) {
        const node = g.resources.nodes.find(n => n.type === type);
        assert.ok(node);
        const previous = node.remaining;
        assert.equal(g.resources.mine(node, 10).ok, false, type);
        assert.equal(node.remaining, previous);
      }
    }
    assertStageVisuals(g, stage);
  }
});

test('huge dt and starter energy cannot bypass minimum fleet, nor produce pre-water biomass', () => {
  const g = createGame();
  for (const [i, kind] of ['wind_turbine', 'drill_t1', 'heater_t1', 'vegetube_t1'].entries()) g.build.placeAt(kind, 12 + i * 4, 12);
  assert.ok(g.build.lockReason('vegetube_t1'));
  assert.equal(g.build.startPlacement('vegetube_t1'), false);
  const transitions = [];
  g.bus.on('terraform:stage', ({ stage }) => transitions.push(stage));
  g.tick(9e4, { simulateSurvival: false });
  assert.equal(g.terra.stage, 0);
  assert.deepEqual(transitions, []);
  assert.equal(g.terra.values.biomass, 0);
  assert.equal(g.terra.values.water, 0);
  assertStageVisuals(g, 0);
});

test('each gate needs every metric, sufficient fleet, power and a paid sample; next stage only', () => {
  for (let stage = 0; stage < STAGES.length - 1; stage++) {
    const g = createGame();
    const p = STAGES[stage];
    g.terra.restore(stageFixture(stage));
    assert.equal(g.terra.stage, stage);
    g.build.power.factor = 1;
    g.terra.update(9e4);
    assert.equal(g.terra.stage, stage, 'missing fleet');
    for (const [kind, n] of Object.entries(p.machines)) for (let i = 0; i < n; i++) g.build.placeAt(kind, 20 + i * 4, 20);
    if (p.survey) {
      g.terra.update(9e4);
      assert.equal(g.terra.stage, stage, 'missing survey');
      assert.equal(g.terra.supplySurvey(), false, 'no supplies to pay');
      g.inventory.add(p.survey.item, p.survey.amount);
      assert.equal(g.terra.supplySurvey(), true);
      assert.equal(g.inventory.count(p.survey.item), 0);
      assert.equal(g.terra.supplySurvey(), false, 'do not double-charge');
    }
    for (const [key, threshold] of Object.entries(p.gate)) {
      g.terra.values[key] = threshold - 0.1;
      g.terra.update(0);
      assert.equal(g.terra.stage, stage, `missing ${key}`);
      g.terra.values[key] = threshold;
    }
    g.build.power.factor = 0;
    g.terra.update(9e4);
    assert.equal(g.terra.stage, stage, 'no power');
    assertStageVisuals(g, stage);
    g.build.power.factor = 1;
    g.terra.inactive = true;
    g.terra.update(9e4);
    assert.equal(g.terra.stage, stage, 'inactive');
    g.terra.inactive = false;
    const transitions = [];
    g.bus.on('terraform:stage', ({ stage: reached }) => transitions.push(reached));
    g.terra.update(9e4);
    assert.equal(g.terra.stage, stage + 1);
    assert.deepEqual(transitions, [stage + 1]);
    assertStageVisuals(g, stage + 1);
  }
});

test('legacy cap preserves bounded early credit; under-qualified modern stage is rejected', () => {
  const g = createGame();
  g.terra.restore(legacy.terraforming);
  assert.equal(g.terra.stage, 0);
  assert.equal(g.terra.values.heat, STAGES[0].gate.heat * BALANCE.legacy.maximumFirstGateCredit);
  assert.equal(g.terra.values.pressure, STAGES[0].gate.pressure * BALANCE.legacy.maximumFirstGateCredit);
  assert.equal(g.terra.values.biomass, 0);
  assert.equal(g.terra.values.oxygen, 0);
  assert.equal(g.terra.values.water, 0);
  assertStageVisuals(g, 0);
  for (let stage = 0; stage < STAGES.length - 1; stage++) {
    for (const [key, threshold] of Object.entries(STAGES[stage].gate)) {
      const values = { ...allHistoricalMetrics, [key]: threshold - 1 };
      g.terra.restore({ schema: 1, stage: 5, values, surveyDone: true });
      assert.ok(g.terra.stage <= stage, `${key} must block stage ${stage + 1}`);
    }
  }
  g.terra.restore({ schema: 1, stage: 900, values: { heat: Number.NaN, pressure: '900', water: null } });
  assert.equal(g.terra.stage, 0);
  for (const key of METRICS) assert.ok(Number.isFinite(g.terra.values[key]));
  g.terra.restore(stageFixture(3, false));
  const checkpoint = g.terra.serialize();
  const restored = createGame();
  restored.terra.restore(checkpoint);
  assert.deepEqual(restored.terra.serialize(), checkpoint);
  assert.deepEqual(restored.visuals, g.visuals);
});

test('brownout has partial output; adding wind increases unlocked machine output', () => {
  const g = createGame();
  for (const [i, kind] of ['wind_turbine', 'drill_t1', 'heater_t1', 'heater_t1'].entries()) g.build.placeAt(kind, 15 + i * 4, 12);
  g.tick(0.1, { simulateSurvival: false });
  const lowPower = g.build.power;
  const low = g.terra.rates.pressure;
  assert.ok(lowPower.low && lowPower.factor > 0 && lowPower.factor < 1);
  assert.ok(low > 0 && low < MACHINES.drill_t1.outputs.pressure);
  g.build.placeAt('wind_turbine', 30, 20);
  g.tick(0.1, { simulateSurvival: false });
  assert.ok(g.build.power.factor > lowPower.factor);
  assert.ok(g.terra.rates.pressure > low);
});

test('travel distance and night lower suit margin; pod hydration recovery prevents a stranded loop', () => {
  function excursion(seconds, daylight) {
    const g = createGame();
    g.pose(55, 10);
    g.environment.daylight = daylight;
    g.advance(seconds);
    return g.stats.getSnapshot();
  }
  assert.ok(excursion(40, 1).oxygen < excursion(20, 1).oxygen);
  assert.ok(excursion(40, 0).oxygen < excursion(40, 1).oxygen);
  const g = createGame();
  g.stats.restore({ hydration: 0, oxygen: 1, health: 20 });
  g.pose(0, 0);
  g.advance(25);
  const v = g.stats.getSnapshot();
  assert.equal(v.hydration, BALANCE.survival.waterRecoveryBelow);
  assert.equal(v.oxygen, BALANCE.survival.vitalsMax);
  assert.ok(v.health > 20);
});

test('optional fieldwork requires phase and position, pays once, bounds progress and saves completion', async () => {
  const { FIELD_JOBS } = await import('../src/gameplay/TerraformBalance.js');
  const g = createGame();
  const job = FIELD_JOBS[0][0];
  let status;
  g.bus.on('terraform:stats', value => { status = value; });
  g.terra.publish();
  assert.equal(status.fieldJob.title, job.title);
  assert.equal(status.fieldJob.ready, false);
  assert.equal(g.terra.completeFieldJob(), false);
  for (const [i, kind] of ['wind_turbine', 'drill_t1', 'heater_t1'].entries()) g.build.placeAt(kind, 12 + i * 4, 12);
  g.advance(125, { simulateSurvival: false }, 1);
  assert.ok(g.terra.phaseProgress() >= job.at);
  assert.equal(g.terra.completeFieldJob(), false, 'cannot log a distant field job from the pod');
  g.pose(...job.zone);
  g.terra.publish();
  assert.equal(status.fieldJob.ready, true);
  const before = g.terra.phaseProgress();
  const beforeItems = g.inventory.serialize().items;
  g.terra.inactive = true;
  assert.equal(g.terra.completeFieldJob(), false);
  g.terra.inactive = false;
  assert.equal(g.terra.completeFieldJob(), true);
  assert.ok(g.terra.phaseProgress() > before && g.terra.phaseProgress() <= before + job.credit + 1e-9);
  for (const [item, amount] of Object.entries(job.reward)) assert.equal(g.inventory.count(item), (beforeItems[item] ?? 0) + amount);
  assert.equal(g.terra.completeFieldJob(), false, 'no repeated reward');
  const checkpoint = g.terra.serialize();
  g.terra.restore(checkpoint);
  assert.deepEqual(g.terra.serialize(), checkpoint);
  assert.equal(g.terra.completeFieldJob(), false, 'no repeated reward after save');
  assertStageVisuals(g, 0);
});
