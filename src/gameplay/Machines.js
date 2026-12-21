import * as THREE from 'three';
import { BALANCE, MACHINES, machineUnlocked } from './TerraformBalance.js';
import { projectMachineDefinition } from './MachineRetrofits.js';

/**
 * Functional low-poly sci-fi structures built from composed Three.js
 * primitives with emissive accents, plus the power grid calculation.
 */
const structure = (name, desc, radius, blockRadius) => ({ name, desc, radius, blockRadius });
const visuals = {
  wind_turbine: structure('Wind Turbine', 'Day-and-night power.', 1.5, 1),
  solar_panel: structure('Solar Panel', 'High power in daylight; none at night.', 1.4, 0.9),
  drill_t1: structure('Drill T1', 'Builds atmospheric pressure.', 1.4, 0.95),
  heater_t1: structure('Heater T1', 'Raises the temperature.', 1.3, 0.9),
  vegetube_t1: structure('Vegetube T1', 'Produces oxygen and biomass after liquid water.', 1.3, 0.9),
  crafting_station: structure('Crafting Station', 'Craft supplies and upgrades.', 1.7, 1.1),
  climate_array: structure('Climate Array', 'Boosts heat and pressure together.', 1.5, 1),
  condenser: structure('Condenser', 'Condenses moisture after the rains begin.', 1.5, 1),
  thermal_generator: structure('Thermal Generator', 'Reliable power in any weather.', 1.5, 1),
  oxygen_outpost: structure('Oxygen Outpost', 'A refill point when network power is sufficient.', 1.4, 1),
  ecosystem_array: structure('Ecosystem Array', 'Establishes a larger oxygen-and-biomass cycle.', 1.6, 1.1),
  restoration_hub: structure('Restoration Hub', 'A late-game power and resupply hub.', 1.6, 1.1),
  fabricator_t1: structure('Fabricator T1', 'Makes supplies from a linked Field Crate. Uses only spare power.', 1.3, 0.9),
  field_crate: structure('Field Crate', 'Stores 24 units of basic ore. Transfer directly from your suit.', 1.0, 0.72),
  extractor_t1: structure('Extractor T1', 'Mine a basic vein by hand, then build within 8 m. Uses only spare power.', 1.25, 0.86),
  advanced_crafting: structure('Retrofit Bench', 'A manual workstation for nearby drills. Set it within 8 m of the drill, then aim at the drill and choose a Mk II kit.', 1.65, 1.1),
};
export const STRUCTURES = Object.fromEntries(Object.entries(visuals).map(([kind, art]) =>
  [kind, { ...art, ...MACHINES[kind] }]));

let realMats = null;
let ghostMat = null;

function getRealMats() {
  if (realMats) return realMats;
  const std = (name, params) => new THREE.MeshStandardMaterial({ name, flatShading: true, ...params });
  realMats = {
    dark: std('MachineDark', { color: '#2b2e36', roughness: 0.55, metalness: 0.45 }),
    hull: std('MachineHull', { color: '#d6cec0', roughness: 0.66, metalness: 0.2 }),
    accent: std('MachineAccent', { color: '#dc5628', roughness: 0.5, metalness: 0.25 }),
    blade: std('MachineBlade', { color: '#e9e1d3', roughness: 0.6, metalness: 0.15 }),
    cyan: std('MachineCyan', { color: '#0b1a1e', emissive: '#5ce6ff', emissiveIntensity: 1.8, roughness: 0.35 }),
    orange: std('MachineOrange', { color: '#2a1408', emissive: '#ff8a2e', emissiveIntensity: 2.2, roughness: 0.4 }),
    solar: std('MachineSolar', { color: '#13294a', emissive: '#2f6fc4', emissiveIntensity: 0.6, roughness: 0.25, metalness: 0.45 }),
    plant: std('MachinePlant', { color: '#4fa33c', roughness: 0.8, metalness: 0, emissive: '#1d4a14', emissiveIntensity: 0.4 }),
    glass: new THREE.MeshStandardMaterial({
      name: 'MachineGlass',
      color: '#bfe9ff',
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.1,
      depthWrite: false,
    }),
  };
  return realMats;
}

function getGhostMat() {
  if (!ghostMat) {
    ghostMat = new THREE.MeshBasicMaterial({
      name: 'GhostPreview',
      color: 0x3dff8a,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      toneMapped: false,
    });
  }
  return ghostMat;
}

function ghostMats() {
  const g = getGhostMat();
  return {
    dark: g, hull: g, accent: g, blade: g, cyan: g, orange: g, solar: g, plant: g, glass: g,
  };
}

// ------------------------------------------------------------- builders ---

function makeAdd(group, M, ghost) {
  return (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    if (!ghost) {
      mesh.castShadow = mat !== M.glass;
      mesh.receiveShadow = true;
    }
    group.add(mesh);
    return mesh;
  };
}

const BUILDERS = {
  fabricator_t1(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.BoxGeometry(1.6, 0.28, 1.35), M.dark, 0, 0.14, 0);
    add(new THREE.BoxGeometry(1.45, 1.26, 1.06), M.hull, 0, 0.91, 0);
    add(new THREE.BoxGeometry(1.52, 0.19, 1.11), M.accent, 0, 1.62, 0);
    add(new THREE.BoxGeometry(0.9, 0.48, 0.07), M.dark, 0, 1.17, 0.55);
    add(new THREE.BoxGeometry(0.26, 0.11, 0.08), M.cyan, 0, 1.23, 0.58);
    add(new THREE.BoxGeometry(0.62, 0.22, 0.26), M.dark, 0, 0.55, 0.57);
    return { group: g, refs: {}, tick() {} };
  },

  field_crate(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.BoxGeometry(1.4, 0.82, 1.02), M.dark, 0, 0.41, 0);
    add(new THREE.BoxGeometry(1.45, 0.12, 1.07), M.hull, 0, 0.88, 0);
    for (const x of [-0.53, 0.53]) add(new THREE.BoxGeometry(0.13, 0.76, 0.07), M.hull, x, 0.42, 0.52);
    add(new THREE.BoxGeometry(0.37, 0.13, 0.08), M.accent, 0, 0.64, 0.56);
    return { group: g, refs: {}, tick() {} };
  },

  extractor_t1(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.CylinderGeometry(0.77, 0.88, 0.31, 6), M.dark, 0, 0.15, 0);
    add(new THREE.BoxGeometry(0.74, 1.15, 0.7), M.hull, -0.35, 0.85, 0);
    add(new THREE.BoxGeometry(0.8, 0.26, 0.74), M.accent, -0.35, 1.52, 0);
    add(new THREE.BoxGeometry(0.72, 0.21, 0.47), M.dark, 0.23, 1.25, 0);
    add(new THREE.CylinderGeometry(0.15, 0.18, 0.88, 7), M.hull, 0.50, 0.75, 0);
    add(new THREE.ConeGeometry(0.27, 0.42, 7), M.accent, 0.50, 0.19, 0, Math.PI);
    add(new THREE.BoxGeometry(0.28, 0.2, 0.08), M.cyan, -0.35, 1.10, 0.37);
    return { group: g, refs: {}, tick() {} };
  },

  wind_turbine(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.CylinderGeometry(0.95, 1.2, 0.5, 8), M.dark, 0, 0.25, 0);
    add(new THREE.CylinderGeometry(0.16, 0.26, 5.2, 6), M.hull, 0, 3.0, 0);
    add(new THREE.BoxGeometry(0.6, 0.5, 1.1), M.dark, 0, 5.65, -0.12);
    const rotor = new THREE.Group();
    rotor.position.set(0, 5.65, 0.5);
    g.add(rotor);
    const addRotor = makeAdd(rotor, M, ghost);
    addRotor(new THREE.BoxGeometry(0.34, 0.34, 0.34), M.accent);
    for (let k = 0; k < 3; k++) {
      const blade = addRotor(new THREE.BoxGeometry(0.16, 2.7, 0.07).translate(0, 1.55, 0), M.blade);
      blade.rotation.z = (k * Math.PI * 2) / 3;
    }
    return {
      group: g,
      refs: { rotor },
      tick(refs, dt, elapsed, ctx) {
        refs.rotor.rotation.z -= dt * 2.3 * ctx.speed;
      },
    };
  },

  solar_panel(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.CylinderGeometry(0.42, 0.58, 0.3, 8), M.dark, 0, 0.15, 0);
    add(new THREE.CylinderGeometry(0.09, 0.12, 1.5, 6), M.hull, 0, 1.0, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.95, 0);
    head.rotation.x = -0.62;
    g.add(head);
    const addH = makeAdd(head, M, ghost);
    addH(new THREE.BoxGeometry(2.35, 0.07, 1.6), M.dark, 0, -0.06, 0);
    addH(new THREE.BoxGeometry(2.2, 0.08, 1.46), M.solar, 0, 0, 0);
    for (const z of [-0.45, 0, 0.45]) addH(new THREE.BoxGeometry(2.24, 0.02, 0.05), M.cyan, 0, 0.055, z);
    addH(new THREE.BoxGeometry(0.05, 0.02, 1.46), M.cyan, 0, 0.055, 0);
    return {
      group: g,
      refs: { head },
      tick(refs, dt, elapsed, ctx) {
        // Tilt follows the daylight: flat at night, raised toward the sun by day.
        refs.head.rotation.x = -0.35 - 0.4 * ctx.daylight;
      },
    };
  },

  drill_t1(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.BoxGeometry(1.7, 0.5, 1.7), M.dark, 0, 0.25, 0);
    add(new THREE.BoxGeometry(0.95, 1.5, 0.95), M.hull, 0, 1.25, -0.15);
    add(new THREE.BoxGeometry(1.15, 0.5, 1.15), M.dark, 0, 2.15, -0.15);
    add(new THREE.BoxGeometry(0.5, 0.14, 0.5), M.cyan, 0, 2.47, -0.15);
    const shaft = new THREE.Group();
    shaft.position.set(0, 1.35, 0.72);
    g.add(shaft);
    const addS = makeAdd(shaft, M, ghost);
    addS(new THREE.CylinderGeometry(0.14, 0.14, 1.2, 6), M.dark, 0, -0.6, 0);
    addS(new THREE.ConeGeometry(0.3, 0.55, 6), M.accent, 0, -1.45, 0, Math.PI, 0, 0);
    addS(new THREE.TorusGeometry(0.2, 0.045, 5, 8), M.cyan, 0, 0.05, 0, Math.PI / 2, 0, 0);
    return {
      group: g,
      refs: { shaft },
      tick(refs, dt, elapsed, ctx, phase, pos) {
        const speed = ctx.speed;
        refs.shaft.rotation.y += dt * 10 * speed;
        refs.shaft.position.y = 1.35 + Math.sin(elapsed * 44 + phase) * 0.028 * speed;
        if (ctx.particles && speed > 0.3 && Math.random() < dt * 9 * speed) {
          ctx.particles.burst(
            pos.x + (Math.random() - 0.5) * 0.6,
            pos.y + 0.25,
            pos.z + 0.72 + (Math.random() - 0.5) * 0.5,
            '#e2a173',
            1,
            0.9,
            0.7,
            -0.2,
            0.3
          );
        }
      },
    };
  },

  heater_t1(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.CylinderGeometry(0.95, 1.1, 0.45, 8), M.dark, 0, 0.225, 0);
    const core = add(new THREE.IcosahedronGeometry(0.48, 0), M.orange, 0, 1.15, 0);
    for (const y of [0.72, 1.15, 1.58]) {
      add(new THREE.TorusGeometry(0.64, 0.045, 5, 8), M.dark, 0, y, 0, Math.PI / 2, 0, 0);
    }
    for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      add(new THREE.BoxGeometry(0.08, 1.35, 0.08), M.dark, Math.sin(a) * 0.64, 1.15, Math.cos(a) * 0.64);
    }
    add(new THREE.ConeGeometry(0.8, 0.5, 8), M.hull, 0, 2.05, 0);
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.25, 6), M.dark, 0, 2.38, 0);
    return {
      group: g,
      refs: { core },
      tick(refs, dt, elapsed, ctx, phase, pos) {
        const speed = ctx.speed;
        const s = 1 + 0.07 * Math.sin(elapsed * 5 + phase) * speed;
        refs.core.scale.setScalar(s);
        refs.core.rotation.y += dt * 1.2 * speed;
        if (ctx.particles && speed > 0.3 && Math.random() < dt * 6 * speed) {
          ctx.particles.burst(
            pos.x + (Math.random() - 0.5) * 0.7,
            pos.y + 2.5,
            pos.z + (Math.random() - 0.5) * 0.7,
            '#ffb46b',
            1,
            0.55,
            0.9,
            0.25,
            0.3
          );
        }
      },
    };
  },

  vegetube_t1(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.CylinderGeometry(0.85, 1.0, 0.35, 8), M.dark, 0, 0.175, 0);
    const glass = add(new THREE.CylinderGeometry(0.62, 0.62, 1.7, 10, 1, true), M.glass, 0, 1.2, 0);
    glass.castShadow = false;
    for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      add(new THREE.BoxGeometry(0.1, 1.75, 0.1), M.hull, Math.sin(a) * 0.7, 1.2, Math.cos(a) * 0.7);
    }
    add(new THREE.CylinderGeometry(0.72, 0.8, 0.3, 8), M.hull, 0, 2.2, 0);
    add(new THREE.TorusGeometry(0.74, 0.04, 5, 10), M.cyan, 0, 2.02, 0, Math.PI / 2, 0, 0);
    const plant = new THREE.Group();
    plant.position.y = 0.4;
    g.add(plant);
    const addP = makeAdd(plant, M, ghost);
    addP(new THREE.CylinderGeometry(0.05, 0.07, 0.55, 5), M.plant, 0, 0.28, 0);
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3;
      addP(new THREE.ConeGeometry(0.2, 0.55, 5), M.plant, Math.sin(a) * 0.16, 0.62, Math.cos(a) * 0.16, Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55);
    }
    return {
      group: g,
      refs: { plant },
      tick(refs, dt, elapsed, ctx, phase) {
        const s = 0.84 + 0.16 * ctx.speed + Math.sin(elapsed * 1.6 + phase) * 0.05 * Math.max(0.3, ctx.speed);
        refs.plant.scale.setScalar(s);
        refs.plant.rotation.y = Math.sin(elapsed * 0.5 + phase) * 0.25;
      },
    };
  },

  advanced_crafting(M, ghost) {
    const group = new THREE.Group();
    const add = makeAdd(group, M, ghost);
    add(new THREE.BoxGeometry(2.1,.16,1.15),M.dark,0,.1,0);
    add(new THREE.BoxGeometry(2.25,.2,1.2),M.hull,0,1.08,0);
    for (const x of [-.82,.82]) {
      add(new THREE.BoxGeometry(.34,1.04,1.04),M.dark,x,.55,0);
      add(new THREE.BoxGeometry(.40,.22,.05),M.accent,x,.79,.55);
      add(new THREE.BoxGeometry(.33,.68,.56),M.hull,x,1.43,-.31);
    }
    add(new THREE.BoxGeometry(1.96,.24,.23),M.dark,0,1.78,-.31);
    add(new THREE.BoxGeometry(1.35,.05,.28),M.accent,0,1.22,.15);
    add(new THREE.CylinderGeometry(.23,.23,.45,8),M.dark,0,1.52,-.3);
    add(new THREE.BoxGeometry(.49,.11,.05),M.orange,0,1.80,-.18);
    return { group, refs:{}, tick() {} };
  },
  crafting_station(M, ghost) {
    const g = new THREE.Group();
    const add = makeAdd(g, M, ghost);
    add(new THREE.BoxGeometry(2.1, 0.2, 1.15), M.hull, 0, 1.0, 0);
    for (const x of [-0.9, 0.9]) {
      for (const z of [-0.45, 0.45]) {
        add(new THREE.BoxGeometry(0.14, 0.95, 0.14), M.dark, x, 0.475, z);
      }
    }
    add(new THREE.BoxGeometry(2.1, 1.0, 0.12), M.dark, 0, 1.6, -0.52);
    add(new THREE.BoxGeometry(1.35, 0.55, 0.05), M.cyan, 0, 1.68, -0.45);
    add(new THREE.BoxGeometry(0.34, 0.34, 0.34), M.accent, -0.76, 1.27, 0.2, 0, 0.5, 0);
    add(new THREE.BoxGeometry(0.55, 0.08, 0.42), M.accent, 0.5, 1.14, 0.2);
    const arm = new THREE.Group();
    arm.position.set(0.78, 1.1, -0.32);
    g.add(arm);
    const addA = makeAdd(arm, M, ghost);
    addA(new THREE.BoxGeometry(0.1, 1.0, 0.1), M.dark, 0, 0.5, 0);
    addA(new THREE.BoxGeometry(0.62, 0.08, 0.08), M.dark, -0.26, 1.0, 0);
    addA(new THREE.BoxGeometry(0.14, 0.16, 0.14), M.cyan, -0.56, 0.95, 0);
    return {
      group: g,
      refs: { arm },
      tick(refs, dt, elapsed, ctx, phase) {
        refs.arm.rotation.z = Math.sin(elapsed * 1.8 + phase) * 0.24 * ctx.speed;
      },
    };
  },
};

// Reuse existing mesh kits. Distinct proportions identify each new function.
function variant(builder, x, y, z) {
  return (materials, ghost) => {
    const built = builder(materials, ghost);
    built.group.scale.set(x, y, z);
    return built;
  };
}
Object.assign(BUILDERS, {
  climate_array: variant(BUILDERS.drill_t1, 1.1, 1.38, 1.1),
  condenser: variant(BUILDERS.crafting_station, 0.9, 1.35, 1.2),
  thermal_generator: variant(BUILDERS.heater_t1, 1.1, 1.55, 1.1),
  oxygen_outpost: variant(BUILDERS.solar_panel, 0.75, 1.45, 0.75),
  ecosystem_array: variant(BUILDERS.vegetube_t1, 1.22, 1.60, 1.22),
  restoration_hub: variant(BUILDERS.crafting_station, 1.2, 1.2, 1.35),
});

// The built kit is never added to the world. Mesh.clone shares its immutable
// geometries, but each machine still has its own scene nodes and animation.
function structureKit(kind, kits) {
  let kit = kits.get(kind);
  if (kit) return kit;
  const { group, refs, tick } = BUILDERS[kind](getRealMats(), false);
  const paths = Object.entries(refs).map(([key, node]) => {
    const path = [];
    for (let p = node; p !== group; p = p.parent) path.unshift(p.parent.children.indexOf(p));
    return [key, path];
  });
  kit = { group, paths, tick, users: 0 };
  kits.set(kind, kit);
  return kit;
}

/** Build a live structure instance. Its owner releases it after scene removal. */
export function createStructure(kind, particles, kits = new Map()) {
  const def = STRUCTURES[kind];
  const kit = structureKit(kind, kits);
  const group = kit.group.clone();
  const refs = Object.fromEntries(kit.paths.map(([key, path]) => [key, path.reduce((node, index) => node.children[index], group)]));
  kit.users++;
  group.name = `Structure_${kind}`;
  const phase = Math.random() * Math.PI * 2;
  let released = false;

  return {
    kind,
    def,
    group,
    particleSink: particles,
    update(dt, elapsed, ctx) {
      ctx.particles = particles;
      if (refs.plant) refs.plant.visible = ctx.unlocked;
      kit.tick(refs, dt, elapsed, ctx, phase, group.position);
    },
    dispose() {
      if (released) return;
      released = true;
      if (--kit.users !== 0) return;
      kit.group.traverse(node => { if (node.isMesh) node.geometry.dispose(); });
      kits.delete(kind);
    },
  };
}

/** Build a ghost preview for the placement mode (shared ghost material). */
export function createGhost(kind) {
  const built = BUILDERS[kind](ghostMats(), true);
  built.group.name = `Ghost_${kind}`;
  return built.group;
}

export const generatorOutput = (def, daylight, bonus = 0) => def.powerProduce + def.powerProduceDay * daylight + bonus;

/** Power grid summary for all built structures. */
export function computePower(buildings, daylight, stage = 0, perks = null, onLoad = null) {
  let produced = 0;
  let consumed = 0;
  for (let i = 0; i < buildings.length; i++) {
    const building = buildings[i];
    const kind = building.kind;
    if (!machineUnlocked(kind, stage)) continue;
    const def = projectMachineDefinition(building, STRUCTURES[kind]);
    produced += generatorOutput(def, daylight, perks?.generator?.[kind] ?? 0);
    const demand = Math.max(0, def.powerUse - (perks?.demand?.[kind] ?? 0));
    consumed += demand;
    onLoad?.(building, demand);
  }
  const { epsilon } = BALANCE.power;
  const factor = consumed <= epsilon ? 1 : Math.min(1, produced / consumed);
  return {
    produced,
    consumed,
    factor,
    low: consumed > epsilon && produced + epsilon < consumed,
  };
}

/** Human-readable machine label, e.g. "+1.00 nPa/s  +0.50 g/s | -1.0 kW". */
export function describeStructure(kind, generatorBonus = 0) {
  const def = STRUCTURES[kind];
  if (!def) return '';
  const parts = [];
  const o = def.outputs;
  if (o.water) parts.push(`+${o.water.toFixed(2)} water/s`);
  if (o.pressure) parts.push(`+${o.pressure.toFixed(2)} nPa/s`);
  if (o.heat) parts.push(`+${o.heat.toFixed(2)} pK/s`);
  if (o.oxygen) parts.push(`+${o.oxygen.toFixed(2)} ppq/s O2`);
  if (o.biomass) parts.push(`+${o.biomass.toFixed(2)} g/s bio`);
  if (def.powerProduce) parts.push(`+${(def.powerProduce + generatorBonus).toFixed(1)} kW`);
  if (def.powerProduceDay) parts.push(`+${def.powerProduceDay.toFixed(1)} kW day`);
  if (def.powerUse) parts.push(`-${def.powerUse.toFixed(1)} kW`);
  if (def.automationKw) parts.push(`${def.automationKw.toFixed(1)} kW spare`);
  return parts.join('  |  ');
}
