/**
 * Data-driven crafting and structure costs.
 * Machine stats (power, outputs, radius) live in Machines.js (STRUCTURES).
 */
export const STRUCTURE_COSTS = {
  wind_turbine: { iron: 6, silicon: 2 },
  solar_panel: { iron: 4, silicon: 3, titanium: 1 },
  drill_t1: { iron: 8, titanium: 3, cobalt: 1 },
  heater_t1: { iron: 5, silicon: 2, magnesium: 2 },
  vegetube_t1: { iron: 4, silicon: 3, ice: 2 },
  crafting_station: { iron: 6, silicon: 2, magnesium: 1 },
};

export const STRUCTURE_ORDER = [
  'wind_turbine',
  'solar_panel',
  'drill_t1',
  'heater_t1',
  'vegetube_t1',
  'crafting_station',
];

export const CRAFT_RECIPES = {
  oxygen_capsule: {
    id: 'oxygen_capsule',
    name: 'Oxygen Capsule',
    output: 'oxygen_capsule',
    qty: 1,
    cost: { cobalt: 2 },
    station: true,
    desc: 'Restores 40% oxygen when used.',
  },
  water_bottle: {
    id: 'water_bottle',
    name: 'Water Bottle',
    output: 'water_bottle',
    qty: 1,
    cost: { ice: 1 },
    station: true,
    desc: 'Restores 40% hydration when used.',
  },
  jetpack_upgrade: {
    id: 'jetpack_upgrade',
    name: 'Jetpack Upgrade',
    output: 'jetpack',
    qty: 1,
    cost: { titanium: 4, silicon: 3, magnesium: 3, cobalt: 2 },
    station: true,
    unique: true,
    desc: 'Hold Space / JUMP in the air to fly. Fuel refills on the ground.',
  },
};

export const CRAFT_ORDER = ['oxygen_capsule', 'water_bottle', 'jetpack_upgrade'];
