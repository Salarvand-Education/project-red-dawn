// Retrofit state lives on the drill's own save row, not its regenerated runtime id.
export const RETROFIT_BENCH = Object.freeze({ kind:'advanced_crafting', stage:1,
  benchRange:8, targetRange:6.5 });
export const DRILL_RETROFITS = Object.freeze({
  eco: Object.freeze({ label:'Eco Drill Mk II', powerDelta:-1, pressureMultiplier:1, cost:Object.freeze({filter_mesh:1,titanium:2,silicate:1}) }),
  high_flow: Object.freeze({ label:'High-flow Drill Mk II', powerDelta:2, pressureMultiplier:1.6, cost:Object.freeze({filter_mesh:1,titanium:3,cobalt:2}) }),
});

export function drillRetrofitMode(kind, mode) {
  return kind === 'drill_t1' && typeof mode === 'string' && Object.hasOwn(DRILL_RETROFITS,mode) ? mode : null;
}

export function projectMachineDefinition(building, base) {
  const mode = drillRetrofitMode(building?.kind,building?.retrofit);
  if (!mode || !Number.isFinite(base?.powerUse) || !Number.isFinite(base?.outputs?.pressure)) return base;
  const mod = DRILL_RETROFITS[mode];
  return { ...base, powerUse: Math.max(0,base.powerUse+mod.powerDelta),
    outputs:{ ...base.outputs, pressure:base.outputs.pressure*mod.pressureMultiplier } };
}

export function retrofitResearchLock(stage, researchComplete) {
  if (!Number.isInteger(stage) || stage < RETROFIT_BENCH.stage) return 'Unlocks at Blue Sky';
  if (researchComplete !== true) return 'Complete a Barren Wasteland expedition to certify the Retrofit Bench.';
  return '';
}

const horizontalDistance = (a,b) => Math.hypot(a?.x-b?.x,a?.z-b?.z);
const distance = (a,b) => Math.hypot(a?.x-b?.x,a?.y-b?.y,a?.z-b?.z);

export function createDrillRetrofits({ build, inventory, playerPosition, researchComplete }) {
  function lock(building) {
    if (building?.kind !== 'drill_t1' || build.byId.get(building.id) !== building)
      return 'Aim at a placed Drill T1.';
    const research = retrofitResearchLock(build.stage,researchComplete());
    if (research) return research;
    const player = playerPosition();
    if (!(distance(player,building) <= RETROFIT_BENCH.targetRange))
      return `Move within ${RETROFIT_BENCH.targetRange} m of the drill.`;
    if (build.world.isSubmerged?.(building.x,building.z)) return 'The drill must be above water.';
    const nearby = build.buildings.some(bench => bench.kind === RETROFIT_BENCH.kind &&
      distance(player,bench) <= RETROFIT_BENCH.benchRange && horizontalDistance(building,bench) <= RETROFIT_BENCH.benchRange &&
      !build.world.isSubmerged?.(bench.x,bench.z));
    return nearby ? '' : `Place a dry Retrofit Bench within ${RETROFIT_BENCH.benchRange} m of you and the drill.`;
  }
  function perform(building, action, {dryRun=false} = {}) {
    const locked = lock(building);
    if (locked) return {ok:false,reason:'locked',message:locked};
    const prior = drillRetrofitMode(building.kind,building.retrofit);
    const removing = action === 'remove';
    const mode = removing ? prior : drillRetrofitMode(building.kind,action);
    if (!mode || (!removing && prior)) return {ok:false,reason:'invalid_action'};
    const exchange = { [removing ? 'credit' : 'debit']:DRILL_RETROFITS[mode].cost };
    if (dryRun) return inventory.exchange(exchange,{dryRun:true});
    // Inventory emits synchronously so menu readers must already see the new target state.
    building.retrofit = removing ? null : mode;
    const result = inventory.exchange(exchange);
    if (!result.ok) building.retrofit = prior;
    return result;
  }
  return { lock, perform };
}
