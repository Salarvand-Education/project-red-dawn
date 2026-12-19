import * as THREE from 'three';
import { BuildSystem } from '../src/gameplay/BuildSystem.js';
import { Terraforming } from '../src/gameplay/Terraforming.js';
import { Resources } from '../src/gameplay/Resources.js';
import { Interaction } from '../src/gameplay/Interaction.js';
import { Terrain } from '../src/world/Terrain.js';
import { Inventory } from '../src/player/Inventory.js';
import { Stats } from '../src/player/Stats.js';
import { EventBus } from '../src/core/EventBus.js';

export function createGame({ generateTerrain = false } = {}) {
  const bus = new EventBus();
  const scene = new THREE.Scene();
  const terrain = generateTerrain ? new Terrain() : { getHeightAt: () => 0, getSurfaceHeightAt: () => 0, getSlopeAt: () => 0 };
  const particles = { burst() {} };
  const visuals = { sky: 0, land: 0, rain: 0, water: 0, flora: 0 };
  const environment = {
    daylight: 1,
    getDaylight() { return this.daylight; },
    setTerraformTarget(sky, land) { Object.assign(visuals, { sky, land }); },
    setCloudTarget(rain) { visuals.rain = rain; },
    getTime() { return { dayTime: this.dayTime ?? 0, dayCount: this.dayCount ?? 1 }; },
  };
  const water = { setTarget(value) { visuals.water = value; } };
  const props = { setFloraTarget(value) { visuals.flora = value; } };
  let terra;
  const world = { getStage: () => terra?.stage ?? 0, getDaylight: () => environment.daylight };
  const stats = new Stats(bus, world);
  const inventory = new Inventory(bus, stats);
  const build = new BuildSystem(scene, bus, terrain, world, inventory, particles);
  let camera;
  terra = new Terraforming(bus, build, environment, water, props, inventory, {
    getPlayerPosition: () => camera?.position, getDaylight: () => environment.daylight,
  });
  const resources = new Resources(scene, bus, terrain);
  bus.on('terraform:stage', ({ stage }) => resources.setStage?.(stage));
  camera = new THREE.PerspectiveCamera();
  const input = {
    held: false, pressed: new Set(),
    consume(key) { return this.pressed.delete(key); },
    isInteractHeld() { return this.held; },
  };
  const hud = { setPrompt() {}, setTargetState() {} };
  const interactions = new Interaction({ bus, camera, input, resources, buildSystem: build, inventory, particles, hud, scene });
  const game = { bus, scene, terrain, stats, inventory, visuals, environment, build, terra, resources, camera, input, interactions, elapsed: 0 };
  game.pose = (x, z, target = null) => {
    camera.position.set(x, terrain.getHeightAt(x, z) + 1.65, z);
    if (target) camera.lookAt(...target);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
  };
  game.tick = (dt = 0.05, { simulateSurvival = true, simulateInteraction = false } = {}) => {
    game.elapsed += dt;
    if (simulateSurvival) stats.update(dt, game.elapsed, camera);
    resources.update(dt, game.elapsed, camera);
    build.update(dt, game.elapsed, camera);
    game.expedition?.update(dt);
    terra.update(dt, game.elapsed, camera);
    if (simulateInteraction) interactions.update(dt, game.elapsed, camera);
  };
  game.advance = (seconds, options, step = 0.05) => {
    const count = Math.ceil(seconds / step - 1e-9);
    for (let i = 0; i < count; i++) game.tick(i + 1 === count ? seconds - step * i : step, options);
  };
  game.place = (kind, x, z) => {
    game.pose(x, z + 4.6, [x, camera.position.y, z]);
    if (!build.startPlacement(kind)) return false;
    game.tick(0.05, { simulateSurvival: false });
    const result = build.confirm();
    if (!result) build.cancelPlacement();
    return result;
  };
  game.pose(0, 0);
  inventory.reset();
  return game;
}

export function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}
