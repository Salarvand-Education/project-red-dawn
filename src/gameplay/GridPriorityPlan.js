import { GRID_BATTERY } from './GridBattery.js';

const ORDER=Object.freeze(['essential','normal','deferred']);
const PRIORITIES=new Set(ORDER);
const finitePositive=value=>Number.isFinite(value) && value>0;
const finiteNonnegative=value=>Number.isFinite(value) && value>=0;
const ratio=(served,demand)=>demand===0?1:served/demand;
const invalid=reason=>({ok:false,reason});

/** Intake-only, side-effect-free dispatch snapshot. No callers in the game. */
export function planPriorityGrid({enabled=false,baseline,loads,generation,battery,seconds}={}) {
  // Off means the existing power object, policy and thresholds win untouched.
  if (enabled!==true) return {ok:true,mode:'legacy',power:baseline};
  if (!finiteNonnegative(generation) || !finitePositive(seconds) || !Array.isArray(loads)) return invalid('invalid_supply');
  if (battery != null && (!finiteNonnegative(battery.energy) || battery.energy>GRID_BATTERY.capacity ||
      (battery.maxDischarge !== undefined && !finiteNonnegative(battery.maxDischarge)))) {
    return invalid('invalid_battery');
  }
  const ids=new Set();
  const ordered=[];
  for (const load of loads) {
    const priority=load?.priority ?? 'normal';
    if (typeof load?.id!=='string' || !load.id.trim() || ids.has(load.id) || !finiteNonnegative(load.demand) || !PRIORITIES.has(priority)) {
      return invalid('invalid_load');
    }
    ids.add(load.id);
    ordered.push({id:load.id,demand:load.demand,priority});
  }
  // The arithmetic order is independent of placement and iteration order.
  ordered.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const tiers=ORDER.map(priority=>ordered.filter(load=>load.priority===priority));
  const demand=ordered.reduce((sum,load)=>sum+load.demand,0);
  if (!Number.isFinite(demand)) return invalid('demand_overflow');
  const deficit=Math.max(0,demand-generation);
  const dischargeOffer=battery ? Math.min(deficit,battery.energy/seconds,GRID_BATTERY.maxTransfer,battery.maxDischarge ?? Infinity) : 0;
  let remaining=Math.min(demand,generation+dischargeOffer);
  const allocations=[];
  for (const tier of tiers) {
    const required=tier.reduce((sum,load)=>sum+load.demand,0);
    const budget=Math.min(required,remaining);
    const fraction=ratio(budget,required);
    let left=budget;
    for (const load of tier) {
      const served=Math.min(left,load.demand*fraction);
      left=Math.max(0,left-served);
      allocations.push({...load,served,factor:ratio(served,load.demand)});
    }
    remaining=Math.max(0,remaining-(budget-left));
  }
  const served=allocations.reduce((sum,load)=>sum+load.served,0);
  const discharging=Math.min(dischargeOffer,Math.max(0,served-generation));
  return {ok:true,mode:'priority',generation,demand,served,unserved:Math.max(0,demand-served),
    available:generation+dischargeOffer,discharging,energyUsed:Math.min(battery?.energy ?? 0,discharging*seconds),allocations};
}
