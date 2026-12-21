import { AUTOMATION } from './SoloAutomation.js';
import { FABRICATOR, FABRICATOR_KIND } from './SoloFabricator.js';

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
  // Flexible consumers do not count against the campaign grid's core power factor.
  ...Object.fromEntries(Object.entries({...AUTOMATION, [FABRICATOR_KIND]: FABRICATOR}).map(([kind, config]) => [kind, {
    ...machine(config.stage, config.cost, 0), automationKw: config.kw,
  }])),
  advanced_crafting: machine(1, { iron: 4, silicon: 2, silicate: 2 }, 0),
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
  survival: { oxygenOutside: 0.32, oxygenNightExtra: 0.07, oxygenRefill: 20, waterDrain: 0.3,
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
  expedition: { interactRadius: 10, primaryAcceleration: 0.14, secondAcceleration: 0.10, minimumOxygen: 18 },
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
    { title: 'Maintain the arrays without solar power', at: 0.49, darkness: 0.16, power: 0.92, noActiveSolar: true, needs: { ecosystem_array: 3 }, reward: { spore: 4, cobalt: 2 }, credit: 0.034 },
    { title: 'Validate the cross-basin habitat', at: 0.74, zone: [48, 28], reward: { titanium: 4, magnesium: 3 }, credit: 0.037 },
  ],
  [],
];

// Expedition assets may decorate these exact usable locations, but never set
// production, locks, costs or mission state. Positive Z is south.
export const EXPEDITION_SITES = [
  { id: 'wind-mast', title: 'Wind Mast', kind: 'mast', x: 20, z: 13, radius: 10 },
  { id: 'core-shelf', title: 'Core Shelf', kind: 'geology', x: -19, z: 26, radius: 10 },
  { id: 'thermal-ridge', title: 'Thermal Ridge', kind: 'thermal', x: 28, z: 11, radius: 11 },
  { id: 'pressure-ravine', title: 'Pressure Ravine', kind: 'pressure', x: -31, z: 15, radius: 11 },
  { id: 'catchment', title: 'High Catchment', kind: 'water', x: 49, z: 28, radius: 12 },
  { id: 'storm-relay', title: 'Storm Relay', kind: 'power', x: -17, z: -51, radius: 12 },
  { id: 'nursery', title: 'Cliff Nursery', kind: 'biology', x: 21, z: 39, radius: 12 },
  { id: 'oxygen-link', title: 'Field Link', kind: 'oxygen', x: 57, z: 9, radius: 12 },
  { id: 'habitat', title: 'Habitat Plateau', kind: 'habitat', x: 48, z: -41, radius: 13 },
  { id: 'seed-reserve', title: 'Seed Reserve', kind: 'flora', x: 45, z: 43, radius: 13 },
];

const walk = (site, title, detail) => ({ kind: 'survey', site, title, detail });
const supply = (site, title, detail, cost) => ({ kind: 'supply', site, title, detail, cost });
const place = (site, title, detail, local, options = {}) => ({ kind: 'infrastructure', site, title, detail, local, ...options });
const diagnosis = (site, title, detail, options, correct, conditions = {}) => ({ kind: 'diagnosis', site, title, detail, options, correct, ...conditions });
const test = (site, title, detail, seconds, conditions) => ({ kind: 'commission', site, title, detail, seconds, ...conditions });
const option = (id, label) => ({ id, label });

export const EXPEDITIONS = [
  { id: 'mast-baseline', stage: 0, title: 'Build the Wind Mast Network', summary: 'Set up wind power outside the landing zone and verify a live pressure reading.', reward: { iron: 5, cobalt: 2, oxygen_capsule: 1 }, perk: { label: 'Wind turbines generate +0.65 kW each', generator: { wind_turbine: 0.65 } }, steps: [
    walk('wind-mast', 'Locate the wind mast', 'Find the mast southeast of the pod, then register it on your map.'),
    place('wind-mast', 'Give the mast a steady supply', 'Place a Wind Turbine and a Drill inside the marked site. Other machinery can stay near the pod.', { wind_turbine: 1, drill_t1: 1 }, { grid: 0.65 }),
    diagnosis('wind-mast', 'Choose the wind baseline', 'The signal stays strong in darkness but drops when the drill starts. Which adjustment measures the baseline without confusing solar input?',
      [option('solar', 'Read the solar reference'), option('wind', 'Use wind and log the load step'), option('bypass', 'Ignore the drill load')], 'wind'),
    test('wind-mast', 'Commission the mast', 'Start the pressure run. Keep the local equipment and supply intact; you can work elsewhere while it runs.', 55, { local: { wind_turbine: 1, drill_t1: 1 }, grid: 0.65 }),
  ] },
  { id: 'shelf-core', stage: 0, title: 'Read the Old Shoreline', summary: 'Haul a mixed core, interpret its layers, then commission a portable survey reader.', reward: { silicon: 4, titanium: 2, water_bottle: 2 }, perk: { label: 'Survey laser mines 20% faster', mining: 0.20 }, steps: [
    walk('core-shelf', 'Find the core shelf', 'Head southwest to the exposed layers. Mind your oxygen reserve on the first long trip.'),
    supply('core-shelf', 'Fit the portable survey reader', 'Bring a magnetic reference and a water-ice sample to the shelf.', { cobalt: 2, ice: 2 }),
    diagnosis('core-shelf', 'Interpret the layers', 'The top layer thaws and leaves coarse opaque grains; the blue lower layer is unchanged. Which reading calls for the heat probe?',
      [option('reference', 'Magnetic reference only'), option('thaw', 'Compare the upper layer before and after thaw'), option('mix', 'Average both layers without distinguishing them')], 'thaw'),
    test('core-shelf', 'Record the sample run', 'Run the portable reader on its own battery. You can take a refill trip while it runs.', 40, {}),
  ] },
  { id: 'ridge-calibration', stage: 1, title: 'Keep a Heater Running After Dusk', summary: 'Set up a heat relay and use the day-to-night change to confirm a reliable range.', reward: { titanium: 4, silicon: 3, water_bottle: 2 }, perk: { label: 'Heaters and climate arrays use 1 kW less each', demand: { heater_t1: 1, climate_array: 1 } }, steps: [
    walk('thermal-ridge', 'Locate the ridge relay', 'Follow the eastern rise to establish a heat reference.'),
    place('thermal-ridge', 'Build the relay load', 'Place a Climate Array and a Heater within the ridge survey radius.', { climate_array: 1, heater_t1: 1 }, { grid: 0.7 }),
    diagnosis('thermal-ridge', 'Read the dusk fault', 'The relay shows a heat drop only when daylight disappears. What should you check before adding another heater?',
      [option('reserve', 'Check continuous power reserve'), option('size', 'Add another heater immediately'), option('pressure', 'Raise the pressure target')], 'reserve'),
    test('thermal-ridge', 'Log the off-solar test', 'A dusk or night result verifies the relay is not depending on solar alone. You can continue other work until the test window.', 62, { local: { climate_array: 1, heater_t1: 1 }, grid: 0.64, darkness: 0.25 }),
  ] },
  { id: 'ravine-air', stage: 1, title: 'Compare the Ravine Air Columns', summary: 'Compare elevations, deliver a sealed calibrant and prove a steady air feed.', reward: { silicate: 4, iron: 4, oxygen_capsule: 2 }, perk: { label: 'Suit oxygen drains 11% slower outside shelter', oxygen: 0.11 }, steps: [
    walk('pressure-ravine', 'Trace the western ravine', 'Locate the ravine station and log its pressure datum.'),
    supply('pressure-ravine', 'Seal a fresh pressure sample', 'Bring silicate seals and a casing from your mining route.', { silicate: 2, iron: 2 }),
    diagnosis('pressure-ravine', 'Explain opposite readings', 'The upper reading and lower reading drift in opposite directions when the relief port opens. Which setting keeps the comparison valid?',
      [option('average', 'Use one averaged height'), option('seal', 'Close the relief port and reread both elevations'), option('full', 'Increase both readouts by the same amount')], 'seal'),
    test('pressure-ravine', 'Commission the air sampler', 'Run the pressure sampler. It can log unattended using its sealed cell.', 60, {}),
  ] },
  { id: 'catchment-line', stage: 2, title: 'Connect the High Catchment', summary: 'Commission collection above rising water and resolve where to retain flow.', reward: { brine: 4, titanium: 3, water_bottle: 3 }, perk: { label: 'Condensers use 1.5 kW less each', demand: { condenser: 1.5 } }, steps: [
    walk('catchment', 'Survey the dry collection shelf', 'Follow the southeast ridge. Build above the eventual water line.'),
    place('catchment', 'Connect a local condenser', 'Install a Condenser near the catchment. It needs a live grid during the flow check.', { condenser: 1 }, { grid: 0.75 }),
    supply('catchment', 'Fit the settling cartridge', 'Bring brine salts for the settling bed and silicon for the flow meter.', { brine: 2, silicon: 2 }),
    diagnosis('catchment', 'Choose an overflow route', 'The lower bed is becoming saturated while the high shelf is still dry. Which route preserves the repair path?',
      [option('lower', 'Send flow across the service path'), option('high', 'Keep the station high and route overflow downhill'), option('stop', 'Keep both outlets closed')], 'high'),
    test('catchment', 'Run the collection test', 'Maintain the condenser while the overflow is logged.', 85, { local: { condenser: 1 }, grid: 0.75 }),
  ] },
  { id: 'storm-reserve', stage: 2, title: 'Verify the Storm Reserve Line', summary: 'Build a continuous generator and prove that the remote station can carry itself through darkness.', reward: { brine: 3, magnesium: 4, oxygen_capsule: 2 }, perk: { label: 'Thermal generators generate +3 kW each', generator: { thermal_generator: 3 } }, steps: [
    walk('storm-relay', 'Find the northwest storm relay', 'Check your return oxygen before heading out. Bring an emergency capsule if needed.'),
    place('storm-relay', 'Add a local reserve', 'Secure a Thermal Generator within the relay site.', { thermal_generator: 1 }),
    diagnosis('storm-relay', 'Wire uninterrupted supply', 'The critical circuit must stay live when the sun goes down. Which circuit goes on the generator?',
      [option('critical', 'Run the critical circuit on thermal; solar supports optional load'), option('light', 'Reserve thermal for indicator lights'), option('solar', 'Move critical loads onto solar alone')], 'critical'),
    test('storm-relay', 'Confirm a nighttime reserve', 'The relay counts nighttime only. If the local generator is removed, the unfinished run pauses.', 72, { local: { thermal_generator: 1 }, grid: 0.68, darkness: 0.18 }),
  ] },
  { id: 'nursery-trial', stage: 3, title: 'Start a Nursery Above the Waterline', summary: 'Build a nursery, compare nutrient treatment and power a vegetation trial.', reward: { nutrient: 4, silicon: 4, water_bottle: 3 }, perk: { label: 'Vegetubes draw 1 kW less each', demand: { vegetube_t1: 1 } }, steps: [
    walk('nursery', 'Read the cliff nursery', 'Reach the dry shoulder above the recovered water before planting.'),
    place('nursery', 'Build two local Vegetubes', 'Keep both Vegetubes on dry ground so the trial has a meaningful control sample.', { vegetube_t1: 2 }, { grid: 0.75 }),
    supply('nursery', 'Split the trial cultures', 'Deliver clay from the newly exposed deposits. The untreated culture acts as the control.', { nutrient: 3 }),
    diagnosis('nursery', 'Isolate the treatment', 'One culture gets clay and the other does not. Which setting lets you tell a nutrient effect from a heat effect?',
      [option('vary', 'Heat the treated plant more'), option('same', 'Hold heat and lighting the same for both'), option('add', 'Add clay to both immediately')], 'same'),
    test('nursery', 'Monitor the nursery trial', 'Maintain the power supply while the cultures are compared.', 95, { local: { vegetube_t1: 2 }, grid: 0.75 }),
  ] },
  { id: 'oxygen-link', stage: 3, title: 'Link the Eastern Refill Route', summary: 'Extend safe exploration across the site, then validate reach and grid supply.', reward: { nutrient: 2, cobalt: 4, oxygen_capsule: 3 }, perk: { label: 'Powered refill stations reach 3.5 m farther', outpost: 3.5 }, steps: [
    walk('oxygen-link', 'Reach the eastern shoulder', 'Scout a refill route on dry ground away from the landing pad.'),
    place('oxygen-link', 'Install a field refill station', 'Build a powered Oxygen Outpost close enough to reach before a return becomes risky.', { oxygen_outpost: 1 }, { grid: 0.70 }),
    diagnosis('oxygen-link', 'Plan a safe return', 'The suit predicts 55 seconds to empty and the pod is 65 seconds away. The powered outpost is 15 seconds away. What is the stable route?',
      [option('direct', 'Head directly to the pod'), option('outpost', 'Refill at the outpost before continuing'), option('wait', 'Wait at the current position')], 'outpost', { oxygen: 55 }),
    test('oxygen-link', 'Commission the refilling circuit', 'Leave the station powered while the circuit verifies a refill.', 90, { local: { oxygen_outpost: 1 }, grid: 0.70 }),
  ] },
  { id: 'habitat-link', stage: 4, title: 'Commission the Plateau Habitat', summary: 'Design a sheltered habitat that keeps its oxygen and biomass running overnight.', reward: { spore: 4, titanium: 5, water_bottle: 4 }, perk: { label: 'Ecosystem arrays use 2 kW less each', demand: { ecosystem_array: 2 } }, steps: [
    walk('habitat', 'Scout the Plateau Habitat', 'Plot the northeast approach and mark a safe return path.'),
    place('habitat', 'Build an independent habitat', 'Put a Thermal Generator and two Ecosystem Arrays within the marked zone.', { ecosystem_array: 2, thermal_generator: 1 }, { grid: 0.8 }),
    supply('habitat', 'Stock the habitat culture', 'Deliver moss spores and a trace mineral for the culture starter.', { spore: 3, magnesium: 2 }),
    diagnosis('habitat', 'Choose reserve priority', 'In darkness the habitat must preserve minimum biology before cosmetic lighting. Which branch stays powered first?',
      [option('lighting', 'Deck illumination'), option('biology', 'Oxygen and culture circulation'), option('both', 'Leave no priority for either branch')], 'biology'),
    test('habitat', 'Prove an overnight habitat circuit', 'The habitat test counts at night while local machines are present and the grid has reserve.', 105, { local: { ecosystem_array: 2, thermal_generator: 1 }, grid: 0.8, darkness: 0.23 }),
  ] },
  { id: 'seed-bank', stage: 4, title: 'Establish a Seed Reserve', summary: 'Protect reserve plots and stabilize an ecosystem array without using the habitat route.', reward: { spore: 3, silicon: 5, oxygen_capsule: 4 }, perk: { label: 'Field restoration improves suit health recovery by 25%', health: 0.25 }, steps: [
    walk('seed-reserve', 'Map the seed reserve', 'Locate the divide above the catchment and commit a dry route.'),
    supply('seed-reserve', 'Separate reserves from the live mix', 'Pack spores and nutrient clay at the reserve for two independent stocks.', { spore: 4, nutrient: 2 }),
    place('seed-reserve', 'Set up the reserve plot', 'Build one Ecosystem Array and one Vegetube in range of the reserve marker.', { ecosystem_array: 1, vegetube_t1: 1 }, { grid: 0.75 }),
    diagnosis('seed-reserve', 'Pick treatment for the live plot', 'A treatment might improve growth but could damage the stock. Which plot should you expose first?',
      [option('all', 'Treat all seed stocks at once'), option('live', 'Trial the live plot, keep the reserve untouched'), option('reserved', 'Treat only the irreplaceable reserve stock')], 'live'),
    test('seed-reserve', 'Validate the reserve study', 'Keep the live plot powered during the follow-up check.', 105, { local: { ecosystem_array: 1, vegetube_t1: 1 }, grid: 0.75 }),
  ] },
];
