import { STRUCTURES } from './Machines.js';

/**
 * Terraforming engine.
 * Ti = Oxygen (ppq) + Heat (pK) + Pressure (nPa) + Biomass (g).
 * Each metric runs 0..100; Ti is their average as a 0..1 index.
 * Machine outputs drive the values and the visual stage targets.
 */
export const STAGES = [
  { name: 'Barren Wasteland', at: 0 },
  { name: 'Blue Sky', at: 0.12 },
  { name: 'Clouds & Rain', at: 0.38 },
  { name: 'Liquid Water', at: 0.62 },
  { name: 'Moss & Flora', at: 0.86 },
];

export const METRICS = ['oxygen', 'heat', 'pressure', 'biomass'];
const CAP = 100;

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class Terraforming {
  constructor(bus, buildSystem, environment, water, props) {
    this.bus = bus;
    this.buildSystem = buildSystem;
    this.environment = environment;
    this.water = water;
    this.props = props;
    this.priority = 44;

    this.values = { oxygen: 0, heat: 0, pressure: 0, biomass: 0 };
    this.ti = 0;
    this.stage = 0;
    this.debugVisual = null; // 0..1 preview override from the hidden debug slider

    this._emitTimer = 0;
    this._lastAudioT = -1;
    this._rates = { oxygen: 0, heat: 0, pressure: 0, biomass: 0 };

    bus.on('terraform:debug', (value) => {
      const v = Number(value);
      if (Number.isFinite(v)) this.debugVisual = clamp01(v);
    });
    bus.on('terraform:debugreset', () => {
      this.debugVisual = null;
    });
  }

  update(dt) {
    const power = this.buildSystem.power;
    const factor = power.low ? power.factor : 1;

    // --- gather machine rates
    const rates = this._rates;
    rates.oxygen = 0;
    rates.heat = 0;
    rates.pressure = 0;
    rates.biomass = 0;
    const buildings = this.buildSystem.buildings;
    for (let i = 0; i < buildings.length; i++) {
      const def = STRUCTURES[buildings[i].kind];
      if (!def) continue;
      const out = def.outputs;
      for (let m = 0; m < METRICS.length; m++) {
        const key = METRICS[m];
        if (out[key]) rates[key] += out[key];
      }
    }

    // --- accumulate (capped per metric)
    for (let m = 0; m < METRICS.length; m++) {
      const key = METRICS[m];
      if (rates[key] > 0 && this.values[key] < CAP) {
        this.values[key] = Math.min(CAP, this.values[key] + rates[key] * factor * dt);
      }
    }

    const sum = this.values.oxygen + this.values.heat + this.values.pressure + this.values.biomass;
    const ti = sum / (CAP * METRICS.length);
    this.ti = ti;

    // --- stage from the real Ti
    let stage = 0;
    for (let s = STAGES.length - 1; s >= 0; s--) {
      if (ti >= STAGES[s].at) {
        stage = s;
        break;
      }
    }
    if (stage !== this.stage) {
      const prev = this.stage;
      this.stage = stage;
      if (stage > prev) {
        this.bus.emit('terraform:stage', { stage, name: STAGES[stage].name });
        this.bus.emit('audio:stageup');
      }
    }

    // --- visual targets (debug slider previews the same curves)
    const vis = this.debugVisual !== null ? this.debugVisual : ti;
    const envT = 1 - Math.pow(1 - vis, 2.0);
    const terrainT = smoothstep(0.52, 0.92, vis);
    const cloudT = smoothstep(0.34, 0.5, vis);
    const waterT = smoothstep(0.58, 0.88, vis);
    const floraT = smoothstep(0.7, 0.95, vis);

    this.environment.setTerraformTarget(envT, terrainT);
    this.environment.setCloudTarget(cloudT);
    this.water.setTarget(waterT);
    this.props.setFloraTarget(floraT);

    if (Math.abs(envT - this._lastAudioT) > 0.01) {
      this._lastAudioT = envT;
      this.bus.emit('terraform:change', envT);
    }

    // --- HUD payload (10 Hz)
    this._emitTimer += dt;
    if (this._emitTimer >= 0.1) {
      this._emitTimer = 0;
      const current = STAGES[this.stage];
      const next = STAGES[this.stage + 1] || null;
      const nextProgress = next ? clamp01((ti - current.at) / (next.at - current.at)) : 1;
      this.bus.emit('terraform:stats', {
        ti,
        tiPercent: ti * 100,
        values: { ...this.values },
        rates: { ...rates },
        stage: this.stage,
        stageName: current.name,
        nextStage: next ? next.name : null,
        nextProgress,
        debug: this.debugVisual !== null,
        debugVisual: this.debugVisual,
      });
    }
  }

  serialize() {
    return {
      values: { ...this.values },
      stage: this.stage,
    };
  }

  restore(data) {
    if (!data) return;
    const values = data.values || data;
    for (const key of METRICS) {
      const n = Number(values[key]);
      if (Number.isFinite(n)) this.values[key] = Math.min(CAP, Math.max(0, n));
    }
    this.debugVisual = null;
    this._lastAudioT = -1;
  }

  reset() {
    for (const key of METRICS) this.values[key] = 0;
    this.ti = 0;
    this.stage = 0;
    this.debugVisual = null;
    this._lastAudioT = -1;
  }
}
