// Mirrored IDs from the pinned v4 relay catalog; this is only a client fence.
// The relay still owns validation, costs, inventory and progress. Never derive this from the solo catalog.
const machines = new Set(["wind_turbine","crafting_station","drill_t1","heater_t1","solar_panel","climate_array","condenser","thermal_generator","vegetube_t1","oxygen_outpost","ecosystem_array","restoration_hub"]);
const crafts = new Set(["oxygen_capsule","water_bottle","jetpack_upgrade"]);
const supplies = new Set(['oxygen_capsule','water_bottle']);
export const roomMachine = id => machines.has(id);
export const roomCraft = id => crafts.has(id);
export const roomSupply = id => supplies.has(id);
export const SOLO_ONLY = 'This is available only in solo expeditions.';
