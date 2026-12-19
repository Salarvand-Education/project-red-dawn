import { BALANCE, MACHINES, STAGES } from './TerraformBalance.js';
import { OXYGEN_TANKS } from '../player/OxygenEquipment.js';
import { GRID_BATTERY } from './GridBattery.js';
import { REFINED_SUPPLY_RECIPES } from './RefinedRecipes.js';

export const STRUCTURE_ORDER = Object.keys(MACHINES);
export const STRUCTURE_COSTS = Object.fromEntries(STRUCTURE_ORDER.map((kind) => [kind, MACHINES[kind].cost]));

export const CRAFT_RECIPES = {
  ...REFINED_SUPPLY_RECIPES,
  oxygen_capsule: {
    id: 'oxygen_capsule',
    name: 'Oxygen Capsule',
    output: 'oxygen_capsule',
    qty: 1,
    cost: BALANCE.recipeCosts.oxygen_capsule,
    station: true,
    desc: `Restores ${BALANCE.survival.capsuleEffect}% oxygen when used.`,
  },
  field_oxygen_capsule: {
    id: 'field_oxygen_capsule', name: 'Field Oxygen Capsule', output: 'oxygen_capsule', qty: 1,
    cost: { cobalt: 1, silicon: 1 }, station: true,
    desc: 'Makes one standard capsule using a silicon shell and less cobalt.',
  },
  water_bottle: {
    id: 'water_bottle',
    name: 'Water Bottle',
    output: 'water_bottle',
    qty: 1,
    cost: BALANCE.recipeCosts.water_bottle,
    station: true,
    desc: `Restores ${BALANCE.survival.flaskEffect}% hydration when used.`,
  },
  desalinate_brine: {
    id: 'desalinate_brine',
    name: 'Desalinate Brine',
    output: 'water_bottle',
    qty: 2,
    cost: { brine: 2 },
    station: true,
    desc: 'Make two Water Bottles from Brine Salts, found during Clouds & Rain and later.',
  },
  grid_battery: {
    id:'grid_battery', name:'Grid Battery', cost:GRID_BATTERY.cost, gridBattery:true, unique:true, station:true,
    desc:'Store spare grid power. Adds up to 5 kW during a shortfall, for up to 60 seconds at full discharge.',
  },
  jetpack_upgrade: {
    id: 'jetpack_upgrade',
    name: 'Jetpack Upgrade',
    output: 'jetpack',
    qty: 1,
    cost: BALANCE.recipeCosts.jetpack_upgrade,
    station: true,
    unique: true,
    desc: 'Hold Space / JUMP in the air to fly. Fuel refills on the ground.',
  },
};

for (const tank of OXYGEN_TANKS) {
  const id = `oxygen_tank_mk${tank.tier}`;
  CRAFT_RECIPES[id] = {
    id,
    name: tank.name,
    cost: tank.cost,
    station: true,
    unique: true,
    oxygenTankTier: tank.tier,
    desc: `Holds ${BALANCE.survival.vitalsMax + tank.extra} oxygen units. Fit at the station, then refill before leaving.`,
  };
}

export const CRAFT_ORDER = ['oxygen_capsule', 'water_bottle', 'desalinate_brine', 'oxygen_tank_mk1', 'oxygen_tank_mk2', 'grid_battery', 'jetpack_upgrade',
  'filter_mesh', 'oxygen_batch', 'filtered_water_batch'];

export function recipeStageLock(id, stage) {
  if (!Object.hasOwn(CRAFT_RECIPES,id)) return 'Unknown recipe';
  const required = CRAFT_RECIPES[id].minStage ?? 0;
  return required && (!Number.isInteger(stage) || stage < required) ? `Unlocks at ${STAGES[required].name}` : '';
}

export function craftSupplies(inventory, id, {stage=0,dryRun=false} = {}) {
  if (!Object.hasOwn(CRAFT_RECIPES, id)) return { ok: false, reason: 'unknown_recipe' };
  const recipe = CRAFT_RECIPES[id];
  if (recipe.unique) return { ok: false, reason: 'requires_install' };
  if (recipeStageLock(id,stage)) return { ok:false,reason:'stage_locked' };
  return inventory.exchange({ debit: recipe.cost, credit: { [recipe.output]: recipe.qty } }, {dryRun});
}
