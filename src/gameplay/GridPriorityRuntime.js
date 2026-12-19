import { planPriorityGrid } from './GridPriorityPlan.js';
import { TIERS } from './GridPrioritySettings.js';

const FLOAT_MARGIN=1e-7;
export const hasPriorityAllocation=power=>power?.priority?.mode==='priority';
export const factorForLoad=(power,building)=>power?.priority?.byBuilding?.get(building)?.factor??power?.factor??0;

/** Only allocate already committed capacity. No battery object, energy writer, or step simulation. */
export function distributeGridPower(power, loads, settings) {
  if (!settings?.enabled) return power;
  const fallback=()=>({...power,priority:{mode:'fallback'}});
  if (!Array.isArray(loads)) return fallback();
  const unique=new Set();
  const input=[];
  let demand=0;
  for (const {building,kw} of loads) {
    if (!building || !Number.isFinite(kw) || kw<0 || unique.has(building)) return fallback();
    unique.add(building);
    demand+=kw;
    input.push({id:`load-${input.length}`,demand:kw,priority:settings.tierFor(building.kind)});
  }
  if (Math.abs(power.consumed-demand)>FLOAT_MARGIN*Math.max(1,demand)) return fallback();
  // `power.produced` includes only the reserve already offered by BuildSystem's one apply() call.
  // Treat that committed availability as supply; DO NOT pass any battery to the plan.
  const plan=planPriorityGrid({enabled:true,generation:power.produced,seconds:1,loads:input});
  if (!plan.ok) return fallback();
  const byBuilding=new Map();
  const tiers=Object.fromEntries(TIERS.map(name=>[name,{demand:0,served:0}]));
  const groups=new Map();
  for (const {id,demand,served,factor,priority} of plan.allocations) {
    const {building}=loads[Number(id.slice(5))];
    const delivered={demand,served,factor,priority};
    byBuilding.set(building,delivered);
    if (!(demand>0)) continue;
    tiers[priority].demand+=demand; tiers[priority].served+=served;
    const group=groups.get(building.kind)??{demand:0,served:0,count:0};
    group.demand+=demand; group.served+=served; group.count++;
    groups.set(building.kind,group);
  }
  // Preserve aggregate thresholds, reserve info and automation's surplus formula verbatim.
  return {...power,priority:{mode:'priority',byBuilding,tiers,groups}};
}

export function outpostCanRefill(power,buildings,enabled,x,z,radius,minimum) {
  return buildings.some(b=>b.kind==='oxygen_outpost'&&enabled(b)&&
    (b.x-x)**2+(b.z-z)**2<radius**2&&factorForLoad(power,b)>=minimum);
}
