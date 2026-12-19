/** All terraforming, expedition and machine balance knobs. Geometry and visual easing are separate. */
export const METRICS = ['oxygen', 'heat', 'pressure', 'biomass', 'water'];
const machine = (stage, cost, powerUse, outputs = {}, powerProduce = 0, powerProduceDay = 0) =>
  ({ stage, cost, powerUse, outputs, powerProduce, powerProduceDay });
export const MACHINES = {
  wind_turbine: machine(0, { iron: 4, silicon: 1 }, 0, {}, 5),
  crafting_station: machine(0, { iron: 4, silicon: 2, magnesium: 1 }, 1),
  drill_t1: machine(0, { iron: 4, titanium: 2, cobalt: 1 }, 3, { pressure: 0.075 }),
  heater_t1: machine(0, { iron: 3, silicon: 2, magnesium: 1 }, 3, { heat: 0.06 }),
  solar_panel: machine(1, { iron: 3, silicon: 2, silicate: 1 }, 0, {}, 0, 12),
  climate_array: machine(1, { titanium: 2, magnesium: 2, silicate: 2 }, 7, { pressure: 0.13, heat: 0.12 }),
  condenser: machine(2, { iron: 4, silicon: 2, brine: 2 }, 8, { water: 0.18 }),
  thermal_generator: machine(2, { titanium: 3, magnesium: 2, brine: 2 }, 0, {}, 20),
  vegetube_t1: machine(3, { iron: 2, silicon: 2, ice: 1, nutrient: 1 }, 5, { oxygen: 0.13, biomass: 0.09 }),
  oxygen_outpost: machine(3, { titanium: 2, cobalt: 2, nutrient: 2 }, 2),
  ecosystem_array: machine(4, { titanium: 3, magnesium: 2, spore: 3 }, 12, { oxygen: 0.32, biomass: 0.26 }),
  restoration_hub: machine(5, { iron: 3, cobalt: 2, crystal: 2 }, 0, {}, 30),
};

// Thresholds are absolute. Each phase can fill only the metrics its next gate
// calls for, and stops at those thresholds. Per-metric ceilings model planetary
// uptake: expanding a weak grid helps, but spam cannot skip the tuning curve.
export const STAGES = [
  { id: 'barren', name: 'Barren Wasteland', goal: 'Build wind power and two drills and heaters. Refill oxygen at the pod.',
    gate: { pressure: 64, heat: 50 }, ceiling: { pressure: 0.17, heat: 0.14 },
    machines: { drill_t1: 2, heater_t1: 2 }, survey: null, sky: 0, cloud: 0, lake: 0, flora: 0 },
  { id: 'blue', name: 'Blue Sky', goal: 'Mine Silicate in the inner survey ring and build Climate Arrays. Mix solar with wind.',
    gate: { pressure: 830, heat: 690 }, ceiling: { pressure: 0.56, heat: 0.50 },
    machines: { climate_array: 2 }, survey: { item: 'silicate', amount: 4 }, sky: 0.72, cloud: 0, lake: 0, flora: 0 },
  { id: 'rain', name: 'Clouds & Rain', goal: 'Find Brine and power Condensers around the clock to fill the basins.',
    gate: { water: 1570 }, ceiling: { water: 0.68 },
    machines: { condenser: 3 }, survey: { item: 'brine', amount: 5 }, sky: 0.86, cloud: 0.80, lake: 0, flora: 0 },
  { id: 'water', name: 'Liquid Water', goal: 'Mine Nutrient Clay, build Vegetubes and use an Oxygen Outpost to extend your range.',
    gate: { oxygen: 2420, biomass: 1690 }, ceiling: { oxygen: 0.78, biomass: 0.56 },
    machines: { vegetube_t1: 5 }, survey: { item: 'nutrient', amount: 5 }, sky: 0.95, cloud: 0.85, lake: 0.90, flora: 0 },
  { id: 'flora', name: 'Moss & Flora', goal: 'Gather Moss Spores and run Ecosystem Arrays to establish a self-sustaining biosphere.',
    gate: { oxygen: 7580, biomass: 5950 }, ceiling: { oxygen: 1.19, biomass: 0.92 },
    machines: { ecosystem_array: 3 }, survey: { item: 'spore', amount: 6 }, sky: 1, cloud: 0.90, lake: 1, flora: 0.65 },
  { id: 'complete', name: 'Living Planet', goal: 'Explore without suit oxygen drain. Mine Bio-crystal for a Restoration Hub.',
    gate: null, ceiling: {}, machines: {}, survey: null, sky: 1, cloud: 0.90, lake: 1, flora: 1 },
];

export const PHASE_RESOURCES = {
  silicate: { stage: 1, name: 'Silicate', color: '#ddc47c', yields: 5, count: 10, minRadius: 22, maxRadius: 47 },
  brine: { stage: 2, name: 'Brine Salts', color: '#68dad1', yields: 5, count: 11, minRadius: 29, maxRadius: 59 },
  nutrient: { stage: 3, name: 'Nutrient Clay', color: '#f1a283', yields: 5, count: 11, minRadius: 39, maxRadius: 68 },
  spore: { stage: 4, name: 'Moss Spores', color: '#9adb77', yields: 5, count: 11, minRadius: 47, maxRadius: 76 },
  crystal: { stage: 5, name: 'Bio-crystal', color: '#9bd3ff', yields: 5, count: 9, minRadius: 46, maxRadius: 76 },
};

export const BALANCE = {
  day: { length: 420, startsAt: 0.32, daylightScale: 1.3, rainPeriod: 24, rainStart: 15, rainCloudThreshold: 0.6 },
  power: { epsilon: 0.0001, outpostMinFactor: 0.55 },
  mining: { interval: 0.5, respawn: 120, reach: 4.8, buildReach: 6.5, nodeSeparation: 4.2,
    seed: 0x0c0b417, placementsPerNode: 80, firstNearNodes: 6, nearRing: [13, 35], worldRing: [15, 81],
    podClearance: 12, phaseMinHeight: 0.05,
    deposits: {
      iron: { yields: 5, count: 14, edge: 0.85 }, titanium: { yields: 4, count: 14, edge: 0.9 },
      silicon: { yields: 4, count: 13, edge: 1 }, ice: { yields: 4, count: 13, edge: 0.82 },
      cobalt: { yields: 3, count: 15, edge: 0.78 }, magnesium: { yields: 4, count: 13, edge: 0.9 },
    },
  },
  build: { distance: 4.6, maxSlope: 0.55, worldLimit: 80, podClearance: 7.6, separation: 0.25, playerClearance: 1 },
  player: { walk: 5.4, sprint: 8.8 },
  survival: { oxygenOutside: 0.76, oxygenNightExtra: 0.22, oxygenRefill: 20, waterDrain: 0.3,
    healthRegen: 1.4, oxygenEmptyDamage: 4, waterEmptyDamage: 2.2, safePadding: 1.2,
    outpostRadius: 7, waterRecoveryBelow: 85, podWaterRefill: 5, flaskEffect: 40, capsuleEffect: 40,
    phaseOxygenUse: [1, 0.9, 0.8, 0.66, 0.44, 0],
    vitalsMax: 100, regenerateAbove: { oxygen: 25, hydration: 15 }, warningBelow: { oxygen: 25, health: 30 },
    revive: { oxygen: 75, hydrationFloor: 60, health: 75 },
  },
  startingItems: { iron: 12, titanium: 4, silicon: 5, ice: 2, cobalt: 3, magnesium: 3, oxygen_capsule: 2, water_bottle: 2 },
  recipeCosts: { oxygen_capsule: { cobalt: 2 }, water_bottle: { ice: 1 }, jetpack_upgrade: { titanium: 4, silicon: 3, magnesium: 3, cobalt: 2 } },
  legacy: { cap: 100, maximumFirstGateCredit: 0.85 },
  fieldZoneRadius: 6,
  surveyStartsAt: 0.45,
  idleProductionGrace: 120,
  autosaveInterval: 30,
  hudInterval: 0.15,
  targetHours: [3, 5],
};

export const clamp01 = (n) => Math.max(0, Math.min(1, n));
export function daylightAt(dayTime) {
  return clamp01(Math.sin((dayTime - 0.25) * Math.PI * 2) * BALANCE.day.daylightScale);
}
export const machineUnlocked = (kind, stage) => Boolean(Object.hasOwn(MACHINES, kind) && MACHINES[kind].stage <= stage);

// Optional, single-use field assignments. Each starts at a different point
// in its phase and has a useful supply reward plus a small calibration credit.
// In-world positions use system axes (north is negative Z).
export const FIELD_JOBS = [
  [
    { title: 'Record the landing transect', at: 0.12, zone: [14, 5], reward: { iron: 3, silicon: 1 }, credit: 0.018 },
    { title: 'Check the first grid under load', at: 0.48, power: 0.95, generators: 3, reward: { cobalt: 2, water_bottle: 1 }, credit: 0.020 },
    { title: 'Compare heat at the eastern rise', at: 0.77, zone: [28, 11], needs: { heater_t1: 2 }, reward: { titanium: 2, magnesium: 2 }, credit: 0.025 },
  ],
  [
    { title: 'Read the clear-sky horizon', at: 0.17, zone: [17, -17], daylight: 0.65, reward: { oxygen_capsule: 2, iron: 2 }, credit: 0.022 },
    { title: 'Calibrate the climate line', at: 0.48, needs: { climate_array: 2 }, power: 0.85, reward: { silicon: 3, magnesium: 2 }, credit: 0.026 },
    { title: 'Survey the cloud basin rim', at: 0.76, zone: [20, 38], reward: { titanium: 3, iron: 3 }, credit: 0.030 },
  ],
  [
    { title: 'Measure condensation above the basin', at: 0.19, zone: [48, 28], needs: { condenser: 2 }, reward: { water_bottle: 3 }, credit: 0.024 },
    { title: 'Prove the nighttime reserve grid', at: 0.47, darkness: 0.16, needs: { thermal_generator: 1 }, power: 0.90, reward: { brine: 3, titanium: 2 }, credit: 0.030 },
    { title: 'Check the downstream water line', at: 0.76, zone: [57, 9], reward: { ice: 4, silicon: 4 }, credit: 0.032 },
  ],
  [
    { title: 'Establish a powered field refill', at: 0.17, nearby: 'oxygen_outpost', power: 0.55, reward: { cobalt: 3, oxygen_capsule: 3 }, credit: 0.025 },
    { title: 'Take a dry shoreline soil sample', at: 0.47, zone: [28, 11], deposit: { nutrient: 2 }, reward: { nutrient: 4, silicon: 3 }, credit: 0.030 },
    { title: 'Compare daytime oxygen output', at: 0.75, daylight: 0.65, needs: { vegetube_t1: 5 }, reward: { titanium: 3, magnesium: 3 }, credit: 0.033 },
  ],
  [
    { title: 'Survey the sheltered biosphere plot', at: 0.18, zone: [41, -51], needs: { ecosystem_array: 1 }, reward: { oxygen_capsule: 3, water_bottle: 2 }, credit: 0.027 },
    { title: 'Maintain the arrays without solar power', at: 0.49, darkness: 0.16, power: 0.92, needs: { ecosystem_array: 3 }, reward: { spore: 4, cobalt: 2 }, credit: 0.034 },
    { title: 'Validate the cross-basin habitat', at: 0.74, zone: [48, 28], reward: { titanium: 4, magnesium: 3 }, credit: 0.037 },
  ],
  [],
];
