import './ui/hud.css';
import { EventBus } from './core/EventBus.js';
import { Engine } from './core/Engine.js';
import { InputManager } from './core/InputManager.js';
import { AudioManager } from './core/AudioManager.js';
import { ParticlePool } from './core/Particles.js';
import { SaveManager } from './core/SaveManager.js';
import { createSoloRecovery, decodeRecovery, PRIMARY_SOLO_KEY, RECOVERY_SOLO_KEY } from './core/SoloRecovery.js';
import { Terrain } from './world/Terrain.js';
import { LandingPod, POD } from './world/LandingPod.js';
import { Environment, formatClock } from './world/Environment.js';
import { Water } from './world/Water.js';
import { Props } from './world/Props.js';
import { createSolidWorld } from './world/SolidWorld.js';
import { expeditionFootprints } from './world/ExpeditionCollision.js';
import { clampCameraPitch, createCameraCollision } from './world/CameraCollision.js';
import { mountFlashlight } from './world/SuitFlashlight.js';
import { ExpeditionSites } from './world/ExpeditionSites.js';
import { Player } from './player/Player.js';
import { Stats } from './player/Stats.js';
import { Inventory, ITEMS } from './player/Inventory.js';
import { Resources, RESOURCE_TYPES } from './gameplay/Resources.js';
import { BuildSystem } from './gameplay/BuildSystem.js';
import { computePower } from './gameplay/Machines.js';
import { CRAFT_RECIPES, craftSupplies } from './gameplay/Recipes.js';
import { Terraforming } from './gameplay/Terraforming.js';
import { ExpeditionManager } from './gameplay/ExpeditionManager.js';
import { Interaction } from './gameplay/Interaction.js';
import { BALANCE, EXPEDITION_SITES, daylightAt, machineUnlocked } from './gameplay/TerraformBalance.js';
import { Hud } from './ui/Hud.js';
import { createOrbitPreview, readOrbitSceneContext } from './ui/OrbitPreview.js';
import { PRIME_WORLD, VESPER_WORLD } from './world/OrbitDestinations.js';
import { VesperTerrain, VESPER_ORE } from './world/VesperTerrain.js';
import { VesperEnvironment } from './world/VesperEnvironment.js';
import { SoloAutomation, isAutomationStructure } from './gameplay/SoloAutomation.js';
import { automationRows } from './gameplay/AutomationPanel.js';

const element = id => document.getElementById(id);
const finite = n => typeof n === 'number' && Number.isFinite(n);
const circle = (x, z, qx, qz, radius) => (x - qx) ** 2 + (z - qz) ** 2 < radius ** 2;

function attachTouch(input, canvas) {
  const portrait = window.matchMedia('(orientation: portrait)');
  const isRotated = () => document.documentElement.classList.contains('phone-landscape') && portrait.matches;
  let looking = null;
  const release = (node, pointer, callback) => {
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      node.addEventListener(type, event => { if (pointer(event.pointerId)) callback(); });
    }
  };
  canvas.addEventListener('pointerdown', event => {
    if (!input.active || !input.touchUI || looking) return;
    looking = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!looking || looking.id !== event.pointerId) return;
    const dx = event.clientX - looking.x;
    const dy = event.clientY - looking.y;
    if (isRotated()) input.addLookDelta(dy, -dx);
    else input.addLookDelta(dx, dy);
    looking.x = event.clientX;
    looking.y = event.clientY;
  });
  release(canvas, id => looking?.id === id, () => { looking = null; });

  const stick = element('joystick');
  const thumb = stick.firstElementChild;
  let moving = null;
  const joystick = event => {
    const rect = stick.getBoundingClientRect();
    const radius = rect.width * 0.36;
    const dx = (event.clientX - rect.left - rect.width / 2) / radius;
    const dy = (event.clientY - rect.top - rect.height / 2) / radius;
    const rotated = isRotated();
    const x = rotated ? dy : dx;
    const y = rotated ? -dx : dy;
    const len = Math.max(1, Math.hypot(x, y));
    input.setJoystick(x / len, -y / len);
    thumb.style.transform = `translate(${radius * x / len}px, ${radius * y / len}px)`;
  };
  stick.addEventListener('pointerdown', event => {
    if (!input.active || moving !== null) return;
    moving = event.pointerId;
    stick.setPointerCapture(moving);
    joystick(event);
  });
  stick.addEventListener('pointermove', event => { if (event.pointerId === moving) joystick(event); });
  release(stick, id => moving === id, () => {
    moving = null;
    input.setJoystick(0, 0);
    thumb.style.transform = '';
  });

  for (const [id, action, held] of [
    ['touch-interact', 'interact', value => input.setInteractHeld(value)],
    ['touch-jump', 'jump', value => input.setJumpHeld(value)],
    ['touch-deconstruct', 'deconstruct', () => {}],
  ]) {
    const button = element(id);
    let down = null;
    button.addEventListener('pointerdown', event => {
      if (!input.active || down !== null) return;
      down = event.pointerId;
      button.setPointerCapture(down);
      held(true);
      input.trigger(action);
    });
    button.addEventListener('click', event => {
      // Keyboard and assistive-technology activations lack a pointerdown.
      if (event.detail === 0 && input.active) input.trigger(action);
    });
    release(button, pid => down === pid, () => { down = null; held(false); });
  }
}

function createGame(hud, bus, engine, orbitScene) {
  const { scene, camera, canvas } = engine;
  const worldId = orbitScene?.world ?? PRIME_WORLD;
  const vesper = worldId === VESPER_WORLD;
  if (orbitScene) canvas.dataset.orbitWorld = worldId;
  if (vesper) element('hud-brand').querySelector('b').textContent = 'VESPER BASIN';
  const input = new InputManager(canvas, bus);
  const audio = new AudioManager(bus);
  const saves = new SaveManager();
  const savedSettings = saves.loadSettings() ?? {};
  const settings = {
    pointerLock: savedSettings.pointerLock !== false,
    mute: savedSettings.mute === true,
    touch: typeof savedSettings.touch === 'boolean' ? savedSettings.touch : null,
    shadows: savedSettings.shadows !== false,
  };
  const terrain = vesper ? new VesperTerrain() : new Terrain();
  const pod = new LandingPod();
  const props = new Props(terrain);
  const environment = vesper ? new VesperEnvironment(scene, bus) : new Environment(scene, bus);
  const water = new Water(scene, terrain);
  environment.bindTerrain(terrain);
  scene.add(terrain.mesh, pod.group, props.group);

  let terraform;
  const world = {
    buildings: [],
    getStage: () => terraform?.stage ?? 0,
    getExpeditionPerks: () => expeditions.perks,
    getDaylight: () => environment.getDaylight(),
    getGroundHeightAt: (x, z) => pod.getFloorHeightAt(x, z, terrain.getHeightAt(x, z)),
    isWallAt: (x, z) => pod.isWallAt(x, z) || world.buildings.some(b => circle(x, z, b.x, b.z, b.blockRadius)),
    isSubmerged: (x, z) => water.mesh.visible && terrain.getHeightAt(x, z) < water.getLevel(),
    isOxygenOutpostNear: (x, z) => build.power.factor >= BALANCE.power.outpostMinFactor &&
      world.buildings.some(b => b.kind === 'oxygen_outpost' && machineUnlocked(b.kind, world.getStage()) &&
        circle(x, z, b.x, b.z, BALANCE.survival.outpostRadius + expeditions.perks.outpost)),
  };
  const player = new Player(camera, input, bus, world);
  const stats = new Stats(bus, world);
  const inventory = new Inventory(bus, stats);
  const particles = new ParticlePool(scene);
  const build = new BuildSystem(scene, bus, terrain, world, inventory, particles);
  const resources = new Resources(scene, bus, terrain, vesper ? { oreProfile: VESPER_ORE } : undefined);
  const automation = new SoloAutomation({ resources, buildings: () => build.buildings, inventory, corePower: () => build.power,
    stage: world.getStage, submerged: world.isSubmerged, names: ITEMS });
  Object.assign(world, {
    isAutomationStructure,
    automationPlacement: (kind, x, z) => isAutomationStructure(kind) ? automation.placement(kind, x, z) : null,
    automationPlaced: (b, vein) => automation.placed(b, vein),
    automationRemoval: b => isAutomationStructure(b.kind) ? automation.removal(b) : null,
    automationRemoved: b => automation.removed(b),
    discoverAutomationVein: node => automation.discover(node),
  });
  world.blocksMove = createSolidWorld(pod, props, resources, () => world.buildings);
  world.resolveCamera = createCameraCollision(terrain, pod, props, resources, () => world.buildings);
  // Resources owns its group in both current and earlier cores; re-adding the same group is harmless.
  if (resources.group.parent !== scene) scene.add(resources.group);
  const expeditions = new ExpeditionManager(bus, {
    inventory,
    buildSystem: build,
    getPlayerPosition: () => player.position,
    getDaylight: () => environment.getDaylight(),
    getStage: () => world.getStage(),
    getVitals: () => stats.getSnapshot(),
  });
  const expeditionSites = new ExpeditionSites(scene, terrain, EXPEDITION_SITES);
  const terrainBlocks = world.blocksMove;
  const landmarksBlock = expeditionFootprints(expeditionSites.sites);
  world.blocksMove = (fx, fz, x, z) => terrainBlocks(fx, fz, x, z) || landmarksBlock(fx, fz, x, z);
  bus.on('expedition:status', () => expeditionSites.setStates(expeditions.siteStates()));
  terraform = new Terraforming(bus, build, environment, water, props, inventory, {
    getPlayerPosition: () => player.position,
    getDaylight: () => environment.getDaylight(),
    expeditions,
  });
  const interaction = new Interaction({ bus, camera, input, resources, buildSystem: build, inventory, particles, hud, scene });
  for (const system of [particles, player, stats, environment, pod, resources, build, expeditions, terraform, water, props, interaction, automation, audio]) engine.addSystem(system);

  let orbit = null;
  let automationTarget = null;
  const recovery = createSoloRecovery(() => window.localStorage);
  let pendingNew = null;
  let recoverySession = null;
  let recoveryAutoPaused = false;
  let temporarySession = false;
  let mode = 'title';
  let saveTime = 0;
  let guideTime = 0;
  const direction = (x, z) => {
    const angle = ((Math.atan2(x, -z) + player.yaw) * 180 / Math.PI + 360) % 360;
    return ['ahead', 'front right', 'right', 'behind right', 'behind', 'behind left', 'left', 'front left'][Math.round(angle / 45) % 8];
  };

  function guide() {
    const heading = ((-player.yaw * 180 / Math.PI) + 360) % 360;
    hud.updateHeading(heading);
    const needed = hud.phase?.survey?.item ?? (terraform.stage === 0 ? 'iron' : null);
    const { x, z } = player.position;
    hud.updateExpeditionPosition?.({ x, z, yaw: player.yaw });
    if (!stats.inSafeZone && stats.oxygen < BALANCE.survival.warningBelow.oxygen) {
      hud.setGuide(`Landing pod · ${Math.round(Math.hypot(x, z))} m ${direction(-x, -z)}`, { urgent: true });
      return;
    }
    const closest = needed && resources.nearest(needed, x, z);
    hud.setGuide(closest ? `Nearest ${RESOURCE_TYPES[needed].name} · ${Math.round(closest.distance)} m ${direction(closest.node.x - x, closest.node.z - z)}` : '');
  }

  const saveData = () => ({
    player: { x: player.position.x, z: player.position.z, yaw: player.yaw, pitch: player.pitch,
      jetpackUnlocked: player.jetpackUnlocked, jetpackFuel: player.jetpackFuel },
    environment: environment.getTime(), stats: stats.serialize(), inventory: inventory.serialize(),
    buildings: build.serialize(), resources: resources.serialize(), terraform: terraform.serialize(),
    expeditions: expeditions.serialize(),
    automation: automation.serialize(),
  });
  const validSave = data => Boolean(data && !Array.isArray(data) && (
    [data.player, data.stats, data.inventory, data.terraform, data.terraforming, data.environment, data.time].some(value => value && typeof value === 'object' && !Array.isArray(value)) ||
    Array.isArray(data.buildings) || Array.isArray(data.resources)));

  function persist(manual = false) {
    if (orbit) { saveTime = 0; void orbit.save(manual); return; }
    if (temporarySession) { if (manual) hud.menuMessage('This temporary expedition does not write any saves.'); return; }
    if (recoverySession) {
      if (!manual && recoveryAutoPaused) return;
      const raw = JSON.stringify({ version:4, savedAt:Date.now(), ...saveData() });
      const result = recoverySession.write(raw);
      recoveryAutoPaused = !result.ok;
      if (result.ok) { hud.setSaved(true); saveTime = 0; }
      const failure = result.reason === 'stale' ? 'Recovery copy changed in another tab. Load that copy before saving again.' : 'Could not save the recovery copy. The main save was not changed.';
      if (manual) hud.menuMessage(result.ok ? 'Saved to the recovery copy. Main save unchanged.' : failure);
      else if (!result.ok) hud.toast(failure);
      return;
    }
    const ok = saves.save(saveData());
    if (ok) { hud.setSaved(true); saveTime = 0; }
    if (manual) hud.menuMessage(ok ? 'Saved to this browser.' : 'Save failed. Browser storage may be full or unavailable.');
  }

  function syncFrame() {
    // Update derived state immediately after load, without running the simulation forward.
    environment.update(0, 0, camera);
    bus.emit('time:change', { ...environment.getTime(), daylight: environment.getDaylight(), label: formatClock(environment.dayTime, environment.dayCount) });
    build.power = computePower(build.buildings, daylightAt(environment.dayTime), terraform.stage, expeditions.perks);
    hud.updatePower(build.power);
    stats.update(0, 0, camera);
    hud.updateVitals(stats.getSnapshot());
    hud.updateFuel(player.jetpackFuel, player.jetpackUnlocked);
    terraform.publish();
    expeditions.publish();
    guide();
  }

  function resetWorld() {
    build.cancelPlacement();
    build.clearAll();
    automation.reset();
    automationTarget = null;
    resources.reset();
    terraform.reset();
    expeditions.reset();
    terraform.applyVisuals({ instant: true });
    resources.setStage(0);
    stats.reset();
    inventory.reset();
    environment.setTime(BALANCE.day.startsAt, 1);
    player.jetpackUnlocked = false;
    player.respawn();
    saveTime = 0;
    syncFrame();
  }

  function restore(data) {
    if (!validSave(data)) return false;
    resetWorld();
    const snapshot = data.player ?? {};
    const limit = BALANCE.build.worldLimit;
    const x = finite(snapshot.x) ? snapshot.x : POD.spawn.x;
    const z = finite(snapshot.z) ? snapshot.z : POD.spawn.z;
    const safePose = Math.hypot(x, z) <= limit && !pod.isWallAt(x, z);
    player.setPose({ x: safePose ? x : POD.spawn.x, z: safePose ? z : POD.spawn.z,
      yaw: finite(snapshot.yaw) ? Math.atan2(Math.sin(snapshot.yaw), Math.cos(snapshot.yaw)) : 0,
      pitch: clampCameraPitch(snapshot.pitch) });
    player.jetpackUnlocked = snapshot.jetpackUnlocked === true;
    if (finite(snapshot.jetpackFuel)) player.jetpackFuel = Math.min(1, Math.max(0, snapshot.jetpackFuel));
    const time = data.environment ?? data.time;
    if (time) environment.setTime(time.dayTime, time.dayCount);
    if (data.stats && ['oxygen', 'hydration', 'health'].every(key => finite(data.stats[key]))) stats.restore(data.stats);
    if (data.inventory?.items && typeof data.inventory.items === 'object') inventory.restore(data.inventory);
    terraform.restore(data.terraform ?? data.terraforming);
    build.restore(data.buildings ?? data.structures);
    resources.setStage(terraform.stage);
    resources.restore(data.resources);
    automation.restore(data.automation);
    expeditions.restore(data.expeditions);
    syncFrame();
    return true;
  }

  function setPreference(field, value) {
    settings[field] = value;
    bus.emit('settings:mute', settings.mute);
    input.setTouchMode(settings.touch === null ? 'auto' : settings.touch ? 'on' : 'off');
    hud.setSettings({ ...settings, touch: input.touchUI });
    engine.setShadowsEnabled(settings.shadows);
    if (field) saves.saveSettings(settings);
  }

  function resume() {
    if (orbit && !orbit.canPlay) return;
    automationTarget = null;
    mode = 'play';
    hud.setMode(mode);
    input.setActive(!document.hidden);
    engine.setPaused(document.hidden);
    audio.unlock();
    audio.setGamePlaying(!document.hidden);
    if (settings.pointerLock && !input.touchUI) input.requestPointerLock();
  }

  function park(modeToShow) {
    mode = modeToShow;
    input.setActive(false);
    engine.setPaused(true);
    input.exitPointerLock();
    audio.setMining(false);
    audio.setGamePlaying(false);
    if (mode !== 'menu') hud.setMode(mode);
  }

  function menu(kind) {
    if (mode === 'title' || (orbit && !orbit.canPlay)) return;
    park('menu');
    hud.setSaved(orbit ? orbit.session.canPlay : !temporarySession && (recoverySession ? recoverySession.hasValid() : Boolean(validSave(saves.load()))));
    hud.openMenu(kind);
    if (!orbit && kind === 'pause' && recoverySession) hud.menuMessage('Recovery copy · Save and Load here do not change your main expedition.');
    if (!orbit && kind === 'pause' && temporarySession) hud.menuMessage('Temporary expedition · No game saves will be written.');
  }

  function refreshTitle() {
    if (mode !== 'title' || orbit) return;
    const state = recovery.snapshot();
    hud.setSaved(Boolean(validSave(saves.load())));
    hud.setRecoveryTitle(Boolean(state.ok && decodeRecovery(state.recovery, validSave)), Boolean(state.ok && state.primary !== null));
  }

  function start(fromSave, temporary = false) {
    if (orbit) { void orbit.start(fromSave); return; }
    if (mode !== 'title') return;
    pendingNew = null;
    if (fromSave) {
      if (!restore(saves.load())) { hud.showSaveNotice('No valid main expedition was found.'); refreshTitle(); return; }
    } else resetWorld();
    recoverySession = null;
    temporarySession = temporary;
    hud.setRecoveryMode(false, temporarySession);
    resume();
    hud.toast(fromSave ? 'Expedition loaded.' : 'Start with wind power. Use B to open the build catalog.');
  }

  function requestNew() {
    if (mode !== 'title') return;
    if (orbit) { start(false); return; }
    const state = recovery.snapshot();
    if (!state.ok) { hud.showSaveNotice('Browser storage is unavailable. You can still play a temporary expedition without saving.', true); return; }
    if (state.primary === null) { start(false); return; }
    pendingNew = state;
    hud.openNewConfirmation(state.recovery !== null && state.recovery !== state.primary);
  }

  function confirmNew() {
    if (mode !== 'title' || orbit || !pendingNew) return;
    const pending = pendingNew;
    pendingNew = null;
    const replaceReviewed = pending.recovery !== null && pending.recovery !== pending.primary;
    const result = recovery.archiveBeforeNew(pending, replaceReviewed);
    if (!result.ok) {
      hud.closeNewConfirmation();
      hud.showSaveNotice(result.reason === 'stale' ? 'A save changed in another tab. Check the saves before starting over.' : 'Could not verify a recovery copy. A new expedition was not started.', result.reason !== 'stale');
      refreshTitle();
      return;
    }
    start(false);
  }

  function startRecovery() {
    if (mode !== 'title' || orbit) return;
    pendingNew = null;
    const session = recovery.open(validSave);
    if (!session || !restore(session.initial)) { hud.showSaveNotice('No playable recovery copy was found.'); refreshTitle(); return; }
    recoverySession = session;
    temporarySession = false;
    recoveryAutoPaused = false;
    hud.setRecoveryMode(true);
    resume();
    hud.toast('Recovery copy loaded. Progress is saved separately.');
  }

  function use(index) {
    if (mode !== 'play') return;
    const result = inventory.useSlot(index);
    if (!result.empty) {
      bus.emit(result.ok ? 'audio:use' : 'audio:denied');
      hud.toast(result.ok ? `Used ${ITEMS[result.id].name}` : `No ${ITEMS[result.id].name} left`);
    }
  }

  function craftLock(id) {
    if (!Object.hasOwn(CRAFT_RECIPES, id)) return 'Unknown recipe';
    const recipe = CRAFT_RECIPES[id];
    if (recipe.unique) return player.jetpackUnlocked ? 'Upgrade already installed' : '';
    const preview = craftSupplies(inventory, id, { dryRun: true });
    return preview.reason === 'output_full' ? `Make room for ${ITEMS[preview.item].name} before crafting.` : '';
  }

  function craft(id) {
    if (mode !== 'menu' || hud.menu !== 'craft' || !Object.hasOwn(CRAFT_RECIPES, id)) return;
    const locked = craftLock(id);
    if (locked) { hud.menuMessage(locked); return; }
    const recipe = CRAFT_RECIPES[id];
    if (recipe.unique) {
      player.jetpackUnlocked = true;
      if (!inventory.pay(recipe.cost)) {
        player.jetpackUnlocked = false;
        hud.menuMessage('Not enough materials.');
        return;
      }
    } else {
      const result = craftSupplies(inventory, id);
      if (!result.ok) {
        hud.menuMessage(result.reason === 'output_full' ? `Make room for ${ITEMS[result.item].name} before crafting.` : 'Not enough materials.');
        return;
      }
    }
    hud.updateFuel(player.jetpackFuel, player.jetpackUnlocked);
    bus.emit('audio:craft');
    hud.menuMessage(recipe.unique ? 'Jetpack installed.' : `Crafted ${recipe.qty} × ${ITEMS[recipe.output].name}.`);
  }

  function survey() {
    if (mode !== 'play') return;
    hud.toast(terraform.supplySurvey() ? 'Survey sample submitted.' : 'Survey needs more progress or materials.');
  }

  function fieldJob() {
    if (mode !== 'play' || !terraform.completeFieldJob) return;
    if (!terraform.completeFieldJob()) hud.toast('Field job requirements not yet met.');
  }

  function startExpedition(id) {
    if (!(mode === 'play' || (mode === 'menu' && hud.menu === 'expedition'))) return false;
    if (!expeditions.start(id)) { hud.toast('That expedition is not available.'); return false; }
    return true;
  }

  function expeditionAction(choiceId) {
    if (!(mode === 'play' || (mode === 'menu' && hud.menu === 'expedition'))) return false;
    if (!expeditions.perform(choiceId)) {
      const message = choiceId === undefined ? 'Check the expedition prerequisites.' : 'That choice did not pass. Recheck the observations and site requirements.';
      if (mode === 'menu') hud.menuMessage(message);
      else hud.toast(message);
      return false;
    }
    return true;
  }

  hud.connect({ inventory, build, settings, actions: {
    start: requestNew, confirmNew, cancelNew: () => { pendingNew = null; hud.closeNewConfirmation(); },
    continue: () => start(true), recover: startRecovery, temporary: () => start(false, true), resume, menu, use, craft, craftLock, survey, fieldJob, startExpedition, expeditionAction,
    automationTitle: () => automationTarget?.api.def.name ?? 'Field storage',
    automationRows: () => automationRows(automation.inspect(automationTarget), (action, item, quantity) => {
      if (mode !== 'menu' || hud.menu !== 'automation' || !automationTarget) return;
      const result = action === 'toggle' ? automation.toggle(automationTarget) : automation.transfer(automationTarget, item, quantity, action);
      hud.renderMenu();
      hud.menuMessage(result.text);
    }),
    save: () => persist(true), setting: setPreference,
    load: () => {
      if (orbit) { void orbit.start(true); return; }
      if (temporarySession) return;
      const data = recoverySession ? recoverySession.loadLatest() : saves.load();
      if (!restore(data)) { hud.menuMessage('No valid saved expedition found.'); return; }
      recoveryAutoPaused = false;
      resume();
      hud.toast(recoverySession ? 'Recovery copy loaded.' : 'Expedition loaded.');
    },
    build: kind => {
      if (build.startPlacement(kind)) resume();
      else hud.menuMessage(build.lockReason(kind) || 'Not enough materials.');
    },
    interact: () => input.trigger('interact'), rotate: () => input.trigger('rotate'), cancel: () => build.cancelPlacement(),
  } });

  bus.on('terraform:stage', ({ name, stage }) => { resources.setStage(stage); hud.toast(`Stage reached: ${name}`); });
  bus.on('stats:died', () => { player.respawn(); stats.revive(); hud.toast('Suit failure. Back at the landing pod.'); });
  bus.on('build:modechange', ({ active }) => hud.setPlacement(active));
  bus.on('build:ghost', ({ valid }) => hud.setPlacement(true, valid));
  bus.on('ui:craftingrequest', () => menu('craft'));
  bus.on('ui:automationrequest', target => {
    if (mode !== 'play' || !automation.inspect(target)) return;
    automationTarget = target;
    menu('automation');
  });
  bus.on('input:touchmode', ({ touchUI }) => hud.setSettings({ ...settings, touch: touchUI }));
  bus.on('input:pointerlocklost', () => { if (mode === 'play' && !input.touchUI) menu('pause'); });
  bus.on('input:pointerlockerror', () => hud.toast('Mouse capture unavailable. Click to retry or hold left mouse and drag.'));
  bus.on('input:canvasclick', () => {
    if (mode === 'play' && settings.pointerLock) input.requestPointerLock();
  });
  bus.on('input:action', action => {
    if (mode !== 'play') return;
    if (action === 'build') { if (build.isPlacing) build.cancelPlacement(); else menu('build'); }
    else if (action === 'inventory') menu('inventory');
    else if (action === 'rotate' && !build.isPlacing) { input.consume('rotate'); player.resetView(); }
    else if (action === 'escape') { if (build.isPlacing && !input.pointerLocked) build.cancelPlacement(); else menu('pause'); }
    else if (/^slot[1-5]$/.test(action)) use(Number(action.at(-1)) - 1);
  });
  window.addEventListener('keydown', event => {
    // Escape opens pause through InputManager; don't also let the new dialog consume that same key.
    if (mode === 'play' && event.code === 'Escape') event.preventDefault();
    // InputManager's Tab game binding must not suppress normal dialog focus traversal.
    if (mode === 'menu' && event.code === 'Tab') event.stopImmediatePropagation();
  }, true);
  window.addEventListener('keydown', event => {
    if (mode !== 'play' || event.repeat) return;
    if (event.code === 'KeyG') survey();
    if (event.code === 'KeyJ') fieldJob();
    if (event.code === 'KeyX') menu('expedition');
    if (event.code === 'KeyC') {
      if (expeditions.current()?.step.options) menu('expedition');
      else expeditionAction();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (mode !== 'play') return;
    if (document.hidden) {
      menu('pause');
      hud.menuMessage('Paused while this tab was hidden.');
    } else {
      input.setActive(true);
      engine.setPaused(false);
      audio.setGamePlaying(true);
    }
  });

  engine.addSystem({ priority: interaction.priority + 0.1, update(dt) {
    saveTime += dt;
    if (BALANCE.autosaveInterval && saveTime >= BALANCE.autosaveInterval) {
      saveTime = 0;
      persist();
    }
    guideTime += dt;
    if (guideTime >= BALANCE.hudInterval) { guideTime = 0; guide(); }
  } });
  // Let BuildSystem validate the current camera pose, then consume placement actions before Interaction.
  engine.addSystem({ priority: build.priority + 0.1, update() {
    if (!build.isPlacing) return;
    if (input.consume('rotate')) build.rotate();
    if (input.consume('interact')) build.confirm();
  } });

  mountFlashlight(engine, scene, camera, () => mode === 'play');
  attachTouch(input, canvas);
  element('touch-reset-view').addEventListener('click', () => { if (mode === 'play' && input.active) player.resetView(); });
  setPreference();
  resetWorld();
  orbit = createOrbitPreview({
    capture: saveData, reset: resetWorld,
    park: () => park('orbit'), title: () => park('title'), pause: () => menu('pause'),
    atPause: () => mode === 'menu' && hud.menu === 'pause',
    setSaved: available => hud.setSaved(available), note: message => hud.menuMessage(message),
    failure: message => hud.setTitleError(message),
    land: (snapshot, worldName) => {
      if (!restore(snapshot)) throw new Error('The saved world could not be restored.');
      resume();
      hud.toast(`Landed on ${worldName}.`);
    },
  }, orbitScene);
  if (orbit) void orbit.boot();
  else refreshTitle();
  window.addEventListener('storage', event => { if ([null, PRIMARY_SOLO_KEY, RECOVERY_SOLO_KEY].includes(event.key)) refreshTitle(); });
  // A title-only viewpoint. New or continued play always restores the real player pose.
  camera.position.set(11.6, 5.6, 16.8);
  camera.lookAt(-3.7, 1.2, -0.5);
  environment.update(0, 0, camera);
  engine.start();
}

const bus = new EventBus();
const hud = new Hud(bus);
async function boot() {
  try {
    const orbitScene = await readOrbitSceneContext();
    createGame(hud, bus, new Engine(element('world'), bus), orbitScene);
  } catch (error) {
    console.error(error);
    hud.setTitleError('Could not start the 3D world. Try a current browser with WebGL 2 and hardware acceleration enabled.');
  }
}
void boot();
