import { advanceAquatic,aquaticRead,aquaticSurface,freshAquatic,planAquatic,restoreAquatic } from './AquaticBasin.js';
import { SHELF, advancePollination, freshPollination, habitatStatus, planPollination, restorePollination, shelfNear } from './PollinatorLink.js';

// Local-only Red Dawn ecology pilot. Pure state and shared spatial/action rules.
export const BASIN = Object.freeze({ id:'southwest-basin', stageId:'rain', x:-26, z:-22,
  waterRadius:8, actionRadius:14, waterY:-5.6, buildDepth:0.025, growthSeconds:0.5 });
const SCHEMA = 3;
const integer = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
const near = (x,z,r) => (x-BASIN.x)**2 + (z-BASIN.z)**2 < r*r;
export const freshBasin = () => ({ schema:SCHEMA, zoneId:BASIN.id, stageId:BASIN.stageId,
  wet:false, growth:0, seeded:false, harvested:false, reserve:0, accumulator:0, pollination:freshPollination(), aquatic:freshAquatic() });
// Snapshot payload is the same shape irrespective of when the reader joins. No client-side catch-up.
export function decodeBasin(data) {
  if (!data || (![1,2,SCHEMA].includes(data.schema)) || data.zoneId !== BASIN.id || data.stageId !== BASIN.stageId ||
      typeof data.wet !== 'boolean' || typeof data.seeded !== 'boolean' || typeof data.harvested !== 'boolean' ||
      !integer(data.growth,4) || !integer(data.reserve,2) ||
      !Number.isFinite(data.accumulator) || data.accumulator < 0 || data.accumulator >= BASIN.growthSeconds ||
      (!data.wet && (data.seeded || data.reserve)) || (!data.seeded && data.growth) || (data.harvested && data.growth !== 4) ||
      ((!data.seeded || data.growth === 4) && data.accumulator !== 0)) return freshBasin();
  return { schema:SCHEMA, zoneId:BASIN.id, stageId:BASIN.stageId, wet:data.wet, growth:data.growth, seeded:data.seeded,
    harvested:data.harvested, reserve:data.reserve, accumulator:data.accumulator,
    pollination:restorePollination(data.schema>=2?data.pollination:null,data.growth===4),
    aquatic:restoreAquatic(data.schema===SCHEMA?data.aquatic:null,data.wet) };
}
export function advanceBasin(state, dt, stageId) {
  if (stageId !== BASIN.stageId || !Number.isFinite(dt) || dt <= 0) return state;
  let next=state;
  if(state.seeded && state.growth<4){
    const accumulated = state.accumulator + dt;
    const growth = Math.min(4, state.growth + Math.floor(accumulated / BASIN.growthSeconds));
    next={ ...state,growth,accumulator:growth===4?0:accumulated % BASIN.growthSeconds };
  }
  const pollination=advancePollination(state.pollination,dt);
  if(pollination!==state.pollination)next={...next,pollination};
  const aquatic=advanceAquatic(state.aquatic,dt,aquaticInput(next));
  return aquatic===state.aquatic?next:{...next,aquatic};
}
const aquaticInput=state=>({ plant:state.growth,insect:Math.min(100,20+Math.floor(state.pollination.pollinators*.8)) });
export function readBasin(state, stageId, x, z, getHeight) {
  const active = stageId === BASIN.stageId;
  const atBasin = active && near(x,z,BASIN.actionRadius);
  const atShelf = active && shelfNear(x,z);
  const planted = atBasin && state.growth === 4;
  const surfaceY=state.wet?aquaticSurface(state.aquatic,BASIN.waterY):BASIN.waterY;
  const depth = active && state.wet && near(x,z,BASIN.waterRadius) ? Math.max(0,surfaceY-getHeight(x,z)) : 0;
  return { active, inZone:atBasin||atShelf, zoneId:atBasin?BASIN.id:atShelf?SHELF.id:null,
    habitat:habitatStatus(state.pollination), aquatic:aquaticRead(state.aquatic,aquaticInput(state)),surfaceY,depth, oxygenUseFactor:planted ? 0.65 : 1, appearance:state.growth === 4 ? 'green' : state.wet ? 'wet' : 'dry' };
}
export function planBasinAction(action, state, stageId, { x, z, ice, waterBottles, hydration }) {
  if (stageId !== BASIN.stageId) return null;
  const atBasin=near(x,z,BASIN.actionRadius);
  const coupled=planPollination(action,state.pollination,{basinMature:state.growth===4,atBasin,atShelf:shelfNear(x,z),waterBottles});
  if (coupled) {
    const { pollination,...effects }=coupled;
    return { state:{...state,pollination},...effects };
  }
  const planned=planAquatic(action,state.aquatic,aquaticInput(state),{wet:state.wet,atBasin,ice,waterBottles});
  if(planned){
    const {aquatic,...effects}=planned;
    return {state:{...state,aquatic},...effects};
  }
  if (!atBasin) return null;
  if (action === 'melt' && !state.wet && ice >= 1) return { state:{ ...state, wet:true, reserve:2,aquatic:freshAquatic(true) }, cost:{ice:1} };
  if (action === 'drink' && state.wet && state.reserve > 0 && hydration <= 95) {
    return { state:{ ...state, reserve:state.reserve-1 }, hydration:25 };
  }
  if (action === 'sow' && state.wet && !state.seeded) return { state:{ ...state, seeded:true } };
  if (action === 'harvest' && state.growth === 4 && !state.harvested && waterBottles < 999) {
    return { state:{ ...state, harvested:true }, reward:{water_bottle:1} };
  }
  return null;
}
