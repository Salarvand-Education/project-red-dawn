import { BALANCE, MACHINES } from './TerraformBalance.js';

export const STRUCTURE_ORDER = Object.keys(MACHINES);
export const STRUCTURE_COSTS = Object.fromEntries(STRUCTURE_ORDER.map((kind) => [kind, MACHINES[kind].cost]));

export const CRAFT_RECIPES = {
  oxygen_capsule: {
    id: 'oxygen_capsule',
    name: 'Oxygen Capsule',
    output: 'oxygen_capsule',
    qty: 1,
    cost: BALANCE.recipeCosts.oxygen_capsule,
    station: true,
    desc: `Restores ${BALANCE.survival.capsuleEffect}% oxygen when used.`,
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

export const CRAFT_ORDER = ['oxygen_capsule', 'water_bottle', 'jetpack_upgrade'];
