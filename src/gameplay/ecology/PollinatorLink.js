// A deterministic local habitat link. Units and short tick are pilot balance, not world simulation rates.
export const SHELF = Object.freeze({ id:'southwest-flower-shelf', x:-43, z:-31.6, radius:4.8 });
export const HABITAT_TICK_MS = 250;
export const POD_TICKS = 3;
const isInt=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
const unit=(n,max)=>Math.max(0,Math.min(max,n));
export const shelfNear=(x,z)=>(x-SHELF.x)**2+(z-SHELF.z)**2<SHELF.radius**2;
export const freshPollination=()=>({ zoneId:SHELF.id,sown:false,corridor:false,flowers:0,pollinators:0,
  podTicks:0,harvested:false,offsetMs:0 });
export function restorePollination(record, basinMature) {
  if(record?.zoneId!==SHELF.id || typeof record.sown!=='boolean' || typeof record.corridor!=='boolean' ||
    typeof record.harvested!=='boolean' || !isInt(record.flowers,100) || !isInt(record.pollinators,100) ||
    !isInt(record.podTicks,POD_TICKS) || !Number.isFinite(record.offsetMs) || record.offsetMs<0 || record.offsetMs>=HABITAT_TICK_MS ||
    (record.sown && record.flowers<16) || (!record.sown&&(record.flowers||record.pollinators||record.podTicks||record.harvested||record.offsetMs)) ||
    (!basinMature&&(record.corridor||record.pollinators||record.podTicks||record.harvested))) return freshPollination();
  return { zoneId:SHELF.id,sown:record.sown,corridor:record.corridor,flowers:record.flowers,pollinators:record.pollinators,
    podTicks:record.podTicks,harvested:record.harvested,offsetMs:record.offsetMs };
}
export function habitatStatus(state) {
  if (!state.sown) return 'bare';
  if (state.harvested) return 'harvested';
  if (!state.corridor) return state.pollinators?'fading':'isolated';
  if (state.podTicks>=POD_TICKS) return 'pods';
  return state.pollinators>=45?'pollinating':'arriving';
}
function tick(state) {
  const { flowers,pollinators }=state;
  const target=state.corridor?Math.min(100,flowers*2):0;
  const nextPollinators=target>pollinators?Math.min(target,pollinators+16):Math.max(target,pollinators-11);
  // Live flowers grow somewhat alone. Pollen from visitors lifts the ceiling and adds seed-set growth.
  const baseline=pollinators>10 ? 100 : 40;
  const nextFlowers=flowers>baseline?Math.max(baseline,flowers-3):Math.min(baseline,flowers+3+Math.floor(pollinators/13));
  const qualifying=state.corridor && nextPollinators>=45 && nextFlowers>=42;
  const podTicks=qualifying?unit(state.podTicks+1,POD_TICKS):Math.max(0,state.podTicks-1);
  if(nextFlowers===flowers && nextPollinators===pollinators && podTicks===state.podTicks) return state;
  return { ...state, flowers:nextFlowers, pollinators:nextPollinators, podTicks };
}
export function advancePollination(state,dt) {
  if(!state.sown || !Number.isFinite(dt) || dt<=0) return state;
  const elapsed=state.offsetMs + Math.min(dt,60)*1000;
  let next=state;
  const count=Math.floor(elapsed/HABITAT_TICK_MS);
  for(let i=0;i<count;i++){
    const updated=tick(next);
    if(updated===next) break;
    next=updated;
  }
  const offsetMs=tick(next)===next?0:elapsed%HABITAT_TICK_MS;
  return next===state && offsetMs===state.offsetMs?state:{ ...next,offsetMs };
}
export function planPollination(action,state,{basinMature,atBasin,atShelf,waterBottles}) {
  if(action==='plant-shelf' && atShelf && !state.sown && waterBottles>=1) {
    return { pollination:{ ...state,sown:true,flowers:16 },cost:{water_bottle:1} };
  }
  if(action==='open-corridor' && atBasin && basinMature && !state.corridor) {
    return { pollination:{ ...state,corridor:true } };
  }
  if(action==='close-corridor' && atBasin && state.corridor) {
    return { pollination:{ ...state,corridor:false } };
  }
  if(action==='harvest-pods' && atShelf && state.corridor && state.podTicks>=POD_TICKS && !state.harvested && waterBottles<=997) {
    return { pollination:{ ...state,harvested:true },reward:{water_bottle:2} };
  }
  return null;
}
