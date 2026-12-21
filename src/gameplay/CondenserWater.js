const PERIOD = 60; // Active, fully powered game seconds per bottle.
const CAPACITY = 4;
export { PERIOD as CONDENSER_BOTTLE_SECONDS, CAPACITY as CONDENSER_BOTTLE_CAPACITY };
const KIND = 'condenser';
const EPSILON = 1e-8;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function positionKey(building) {
  return [Math.round(building.x * 100), Math.round(building.z * 100), Math.round(building.rotY * 1000)].join(':');
}

/** Local solo sidecar for the existing condenser. Never feeds planetary water or power. */
export class CondenserWater {
  constructor() { this.states = new Map(); }

  reset() { this.states.clear(); }

  update(dt, buildings, {factor, stage, factorFor}) {
    const active = new Set(buildings.filter(b => b.kind === KIND).map(b => b.id));
    for (const id of this.states.keys()) if (!active.has(id)) this.states.delete(id);
    if (!Number.isFinite(dt) || dt <= 0 || !Number.isInteger(stage) || stage < 2) return;
    for (const b of buildings) {
      if (b.kind !== KIND) continue;
      const delivered = factorFor ? factorFor(b) : factor;
      if (!Number.isFinite(delivered) || delivered <= 0) continue;
      const work = dt * clamp(delivered,0,1);
      const state = this.states.get(b.id) ?? { progress:0, bottles:0 };
      if (state.bottles >= CAPACITY) continue;
      state.progress += work;
      const earned = Math.min(CAPACITY - state.bottles, Math.floor((state.progress + EPSILON)/PERIOD));
      state.bottles += earned;
      state.progress = state.bottles === CAPACITY ? 0 : Math.max(0,state.progress-earned*PERIOD);
      this.states.set(b.id,state);
    }
  }

  inspect(building, {factor, stage}) {
    if (building?.kind !== KIND) return null;
    const { bottles, progress } = this.states.get(building.id) ?? { bottles:0, progress:0 };
    const output = Number.isInteger(stage) && stage >= 2 && Number.isFinite(factor) ? clamp(factor,0,1) : 0;
    const running = output > 0 && bottles < CAPACITY;
    return { bottles, capacity:CAPACITY, percent:Math.min(99,Math.floor(progress/PERIOD*100)),
      running, power:Math.round(output*100),
      secondsUntilBottle:running ? (PERIOD - progress) / output : null };
  }

  draw(building, inventory) {
    const state = building?.kind === KIND ? this.states.get(building.id) : null;
    if (!state?.bottles) return {ok:false,reason:'no_water'};
    state.bottles--;
    const result = inventory.exchange({credit:{water_bottle:1}});
    if (!result.ok) { state.bottles++; return result; }
    return {ok:true};
  }

  serialize(buildings) {
    const entries = buildings.filter(b => b.kind === KIND).flatMap(b => {
      const state = this.states.get(b.id);
      return state && (state.bottles || state.progress > EPSILON) ? [{ key:positionKey(b), ...state }] : [];
    });
    return entries.length ? {schema:1, entries} : undefined;
  }

  restore(data, buildings) {
    this.reset();
    if (data?.schema !== 1 || !Array.isArray(data.entries)) return;
    const byKey = new Map();
    for (const b of buildings) if (b.kind === KIND) {
      const key = positionKey(b);
      byKey.set(key,byKey.has(key) ? null : b);
    }
    const used = new Set();
    for (const row of data.entries) {
      const b = byKey.get(row?.key);
      if (!b || used.has(row.key)) continue;
      if (!Number.isInteger(row.bottles) || row.bottles < 0 || row.bottles > CAPACITY ||
        !Number.isFinite(row.progress) || row.progress < 0 || row.progress >= PERIOD) continue;
      this.states.set(b.id,{bottles:row.bottles, progress:row.bottles === CAPACITY ? 0 : row.progress});
      used.add(row.key);
    }
  }
}
