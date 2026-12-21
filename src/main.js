import './ui/hud.css';
import './coop/crew.css';
import {mountCrew} from './coop/transport.js';
import {bindCrewWorld} from './coop/world.js';
import {crewAvatar} from './coop/avatar.js';
import {roomMachine,roomCraft,roomSupply,SOLO_ONLY} from './coop/relay-catalog.js';
import {campaignProjection,safeResumePose} from './coop/campaign.js';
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
import { fitOxygenTank, tankLock } from './player/OxygenEquipment.js';
import { Inventory, ITEMS } from './player/Inventory.js';
import { Resources, RESOURCE_TYPES } from './gameplay/Resources.js';
import { operationDepositHints } from './gameplay/OperationDepositHint.js';
import { BuildSystem } from './gameplay/BuildSystem.js';
import { HabitatSite } from './gameplay/HabitatSite.js';
import { EDGE, HABITAT } from './gameplay/HabitatLayout.js';
import { VERTICAL } from './gameplay/HabitatVerticalRuntime.js';
import { CondenserWater } from './gameplay/CondenserWater.js';
import { FieldGrowTray } from './gameplay/FieldGrowTray.js';
import { GridBattery, powerAfterReserve } from './gameplay/GridBattery.js';
import { computePower, STRUCTURES, generatorOutput } from './gameplay/Machines.js';
import { CRAFT_RECIPES, STRUCTURE_COSTS, craftSupplies, recipeStageLock } from './gameplay/Recipes.js';
import { GridPrioritySettings } from './gameplay/GridPrioritySettings.js';
import { distributeGridPower, factorForLoad, hasPriorityAllocation, outpostCanRefill } from './gameplay/GridPriorityRuntime.js';
import { Terraforming } from './gameplay/Terraforming.js';
import { ExpeditionManager } from './gameplay/ExpeditionManager.js';
import { Interaction } from './gameplay/Interaction.js';
import { BALANCE, EXPEDITION_SITES, STAGES, daylightAt, machineUnlocked } from './gameplay/TerraformBalance.js';
import { createDrillRetrofits, DRILL_RETROFITS, drillRetrofitMode } from './gameplay/MachineRetrofits.js';
import { Hud } from './ui/Hud.js';
import { createOrbitPreview, readOrbitSceneContext } from './ui/OrbitPreview.js';
import { PRIME_WORLD, VESPER_WORLD } from './world/OrbitDestinations.js';
import { VesperTerrain, VESPER_ORE } from './world/VesperTerrain.js';
import { VesperEnvironment } from './world/VesperEnvironment.js';
import { SoloAutomation, isAutomationStructure } from './gameplay/SoloAutomation.js';
import { automationRows } from './gameplay/AutomationPanel.js';
import { SoloFabricator, FABRICATOR_KIND } from './gameplay/SoloFabricator.js';
import { fabricatorRows as renderFabricatorRows } from './gameplay/FabricatorPanel.js';
import { hasRuinBlueprint, newRuinState, performRuinAction, restoreRuin, RUIN, ruinBlocksMove, ruinContainsSolid, ruinReservesBuild, ruinTargetAt } from './gameplay/AuthoredRuin.js';
import { createAuthoredRuinView } from './world/AuthoredRuinView.js';
import { initialWreckState, makeSurveyWreck, planWreckAction, restoreWreck, wreckBlocksMove, wreckPointSolid, wreckReservesBuild, wreckTarget } from './gameplay/SurveyWreck.js';
import { createSurveyWreckView } from './world/SurveyWreckView.js';
import { BASIN, advanceBasin, decodeBasin, freshBasin, planBasinAction, readBasin } from './gameplay/ecology/BasinPilot.js';
import { makeBasinView } from './world/BasinPilotView.js';

const localFlags = new URLSearchParams(location.search);
const wreckEnabled = import.meta.env.DEV && localFlags.get('survey-wreck') === '1';
const authoredRuinEnabled = import.meta.env.DEV && (localFlags.get('authored-ruin') === '1' || wreckEnabled);
const wreckSeed = localFlags.get('wreck-seed');
const ecologyEnabled = import.meta.env.DEV && localFlags.get('ecology') === 'basin';
const ecologySlot = ecologyEnabled ? 'project-red-dawn:save:ecology-basin-local:v1' : undefined;
const explorationSlot = wreckEnabled ? 'project-red-dawn:survey-wreck:dev:v1' : authoredRuinEnabled ? 'project-red-dawn:authored-ruin:dev:v1' : undefined;

const previewSlot = explorationSlot ?? ecologySlot;

const element = id => document.getElementById(id);
const finite = n => typeof n === 'number' && Number.isFinite(n);
const circle = (x, z, qx, qz, radius) => (x - qx) ** 2 + (z - qz) ** 2 < radius ** 2;

function attachTouch(input, canvas, isSolo) {
  const portrait = window.matchMedia('(orientation: portrait)');
  const isRotated = () => document.documentElement.classList.contains('phone-landscape') && portrait.matches;
  let looking = null;
  const stopCapturing = (node, id) => {
    if (id !== null && node.hasPointerCapture(id)) node.releasePointerCapture(id);
  };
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
    if (isSolo()) {
      const length = Math.hypot(x, y);
      // Absorb small offsets, then scale smoothly to full speed at the rim.
      const deadZone = Math.min(0.35, Math.max(0.18, 6 / radius));
      const magnitude = Math.min(1, Math.max(0, (length - deadZone) / (1 - deadZone)));
      const scale = length > 0 ? magnitude / length : 0;
      input.setJoystick(x * scale, -y * scale);
      thumb.style.transform = `translate(${radius * x * scale}px, ${radius * y * scale}px)`;
      return;
    }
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
  const centerStick = () => {
    moving = null;
    input.setJoystick(0, 0);
    thumb.style.transform = '';
  };
  release(stick, id => moving === id, centerStick);

  const releaseButtons = [];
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
    const releaseButton = () => {
      const id = down;
      down = null;
      held(false);
      return id;
    };
    release(button, pid => down === pid, releaseButton);
    if (action === 'interact') {
      button.addEventListener('touchend', event => {
        // The end still belongs to Interact if its pointerdown opened a menu.
        // Cancel the synthetic click so it cannot land on the newly visible controls.
        if (event.cancelable && isSolo() && !input.active && element('game-menu').open) event.preventDefault();
      }, { passive: false });
      button.addEventListener('pointermove', event => {
        if (event.pointerId !== down || !isSolo()) return;
        // Allow a little thumb drift, but don't keep mining after a clear drag away.
        const slop = 10;
        const { left, top, right, bottom } = button.getBoundingClientRect();
        if (event.clientX < left - slop || event.clientX > right + slop ||
            event.clientY < top - slop || event.clientY > bottom + slop) {
          stopCapturing(button, releaseButton());
        }
      });
    }
    releaseButtons.push(() => stopCapturing(button, releaseButton()));
  }

  function clearSoloGestures() {
    if (!isSolo()) return;
    const lookId = looking?.id ?? null;
    const moveId = moving;
    looking = null;
    centerStick();
    stopCapturing(canvas, lookId);
    stopCapturing(stick, moveId);
    for (const clear of releaseButtons) clear();
  }
  input.bus.on('input:reset', clearSoloGestures);
  input.bus.on('input:touchmode', ({ touchUI }) => { if (!touchUI) clearSoloGestures(); });
}

function createGame(hud, bus, engine, orbitScene) {
  const { scene, camera, canvas } = engine;
  const defaultPixelRatioCap = engine.maxPixelRatio;
  const worldId = orbitScene?.world ?? PRIME_WORLD;
  const vesper = worldId === VESPER_WORLD;
  if (orbitScene) canvas.dataset.orbitWorld = worldId;
  if (vesper) element('hud-brand').querySelector('b').textContent = 'VESPER BASIN';
  const canRetainLocalSoloFocus = () => !orbitScene && !crew.active && localFlags.get('coop-preview') !== '1' && !previewSlot;
  const reducedPlacementMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const input = new InputManager(canvas, bus, {
    nativeHudTab: target => !orbitScene && !crew.active && target?.matches?.('#game-ui :is(button,summary)'),
    nativeSupplySpace: target => canRetainLocalSoloFocus() && target?.matches?.('#hotbar button:enabled'),
    canUseSprintToggle: canRetainLocalSoloFocus,
  });
  const audio = new AudioManager(bus);
  const saves = new SaveManager({storageKey: previewSlot});
  let exploration = newRuinState();
  let wreck = initialWreckState(wreckSeed);
  let wreckPlan = null, wreckView = null;
  const savedSettings = saves.loadSettings() ?? {};
  const settings = {
    pointerLock: savedSettings.pointerLock !== false,
    mute: savedSettings.mute === true,
    touch: typeof savedSettings.touch === 'boolean' ? savedSettings.touch : null,
    shadows: savedSettings.shadows !== false,
    lowResolution: savedSettings.lowResolution === true,
    tapMining: savedSettings.tapMining === true,
    steadyCamera: typeof savedSettings.steadyCamera === 'boolean' ? savedSettings.steadyCamera : null,
    sprintToggle: savedSettings.sprintToggle === true,
  };
  const steadyCameraAvailable = localFlags.get('coop-preview') !== '1';
  const reducedCameraMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const steadyCameraEnabled = () => steadyCameraAvailable &&
    (settings.steadyCamera ?? (canRetainLocalSoloFocus() && reducedCameraMotion.matches));
  const viewSettings = touch => ({
    ...settings, touch, steadyCamera: steadyCameraEnabled(),
    steadyCameraUsesDevice: canRetainLocalSoloFocus() ? settings.steadyCamera === null : null,
  });
  const reducedMiningMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const terrain = vesper ? new VesperTerrain() : new Terrain();
  const pod = new LandingPod();
  const props = new Props(terrain);
  const environment = vesper ? new VesperEnvironment(scene, bus) : new Environment(scene, bus);
  const water = new Water(scene, terrain);
  environment.bindTerrain(terrain);
  scene.add(terrain.mesh, pod.group, props.group);

  const gridBattery = new GridBattery();
  const gridPriority = new GridPrioritySettings(Object.keys(STRUCTURES).filter(kind => STRUCTURES[kind].powerUse > 0));
  let terraform;
  let basin = freshBasin();
  const stageId = () => STAGES[terraform?.stage ?? 0].id;
  const sampleDrawnTerrain = (x,z) => terrain.getSurfaceHeightAt(x,z);
  const ecologyAt = (x,z) => readBasin(basin,stageId(),x,z,sampleDrawnTerrain);
  const outpostRefillRadius = () => BALANCE.survival.outpostRadius + expeditions.perks.outpost;
  const world = {
    buildings: [],
    detailedRefundAdvice: canRetainLocalSoloFocus,
    showRefundCapacityWarning: message => hud.toast(message, 'refund-capacity'),
    getStage: () => terraform?.stage ?? 0,
    getExpeditionPerks: () => expeditions.perks,
    hasRetrofitResearch: () => expeditions.qualifyCount(0) > 0,
    getDaylight: () => environment.getDaylight(),
    reducePlacementMotion: () => reducedPlacementMotion.matches && canRetainLocalSoloFocus(),
    applyGridReserve: (base,dt) => gridBattery.apply(base,dt),
    gridPriorityEnabled: () => gridPriority.enabled,
    allocateGridPriority: (power, loads) => distributeGridPower(power, loads, gridPriority),
    getGroundHeightAt: (x, z) => pod.getFloorHeightAt(x, z, terrain.getHeightAt(x, z)),
    isWallAt: (x, z) => pod.isWallAt(x, z) || world.buildings.some(b => circle(x, z, b.x, b.z, b.blockRadius)),
    isSubmerged: (x, z) => (water.mesh.visible && terrain.getHeightAt(x, z) < water.getLevel()) ||
      (ecologyEnabled && ecologyAt(x,z).depth > BASIN.buildDepth),
    getEcologyOxygenUseFactor: (x,z) => ecologyEnabled ? ecologyAt(x,z).oxygenUseFactor : 1,
    isOxygenOutpostNear: (x, z) => outpostCanRefill(build.power, world.buildings, b => machineUnlocked(b.kind, world.getStage()),
      x, z, outpostRefillRadius(), BALANCE.power.outpostMinFactor),
  };
  const player = new Player(camera, input, bus, world);
  const stats = new Stats(bus, world);
  const inventory = new Inventory(bus, stats);
  const particles = new ParticlePool(scene);
  const build = new BuildSystem(scene, bus, terrain, world, inventory, particles);
  const resources = new Resources(scene, bus, terrain, vesper ? { oreProfile: VESPER_ORE } : undefined);
  const automation = new SoloAutomation({ resources, buildings: () => build.buildings, inventory, corePower: () => powerAfterReserve(build.power),
    showCrateCapacity: canRetainLocalSoloFocus,
    stage: world.getStage, submerged: world.isSubmerged, names: ITEMS,
    externalHold: (b, item) => fabricator.held(b, item) });
  const fabricator = new SoloFabricator({ buildings: () => build.buildings, stage: world.getStage, submerged: world.isSubmerged,
    showInputShortfall: canRetainLocalSoloFocus,
    readStock: (b, item) => automation.stock(b, item), spendStock: (b, cost) => automation.commitFabricatorStock(b, cost),
    sparePower: () => automation.powerLeft, inventory, recipes: CRAFT_RECIPES, names: ITEMS });
  const fabricatorRows = (view, action) => {
    const localSolo = canRetainLocalSoloFocus();
    return renderFabricatorRows(view, action, localSolo, localSolo, localSolo ? id => inventory.capacityFor(id) : null, localSolo);
  };
  const managedStructure = kind => isAutomationStructure(kind) || kind === FABRICATOR_KIND;
  const inspectStructure = b => {
    if (b?.kind === FABRICATOR_KIND) return fabricator.inspect(b);
    const view = automation.inspect(b);
    if (view?.kind === 'field_crate' && canRetainLocalSoloFocus()) view.explainCrateReservation = true;
    return view;
  };
  Object.assign(world, {
    isAutomationStructure: managedStructure,
    storedCrateUnits: b => b.kind === 'field_crate' && canRetainLocalSoloFocus() ? automation.storedCrateUnits(b) : null,
    readyExtractorOutput: b => b.kind === 'extractor_t1' && canRetainLocalSoloFocus() ? automation.readyExtractorOutputCount(b) : null,
    readyFabricatorOutput: b => b.kind === FABRICATOR_KIND && canRetainLocalSoloFocus() ? fabricator.readyOutputCount(b) : null,
    automationPlacement: (kind, x, z) => managedStructure(kind) ? automation.placement(kind, x, z) : null,
    automationPlaced: (b, vein) => b.kind === FABRICATOR_KIND ? fabricator.placed(b) : automation.placed(b, vein),
    automationRemoval: b => b.kind === FABRICATOR_KIND ? fabricator.removal(b) : isAutomationStructure(b.kind) ? automation.removal(b) : null,
    automationRemoved: b => b.kind === FABRICATOR_KIND ? fabricator.removed(b) : automation.removed(b),
    discoverAutomationVein: node => automation.discover(node),
  });
  world.blocksMove = createSolidWorld(pod, props, resources, () => world.buildings);
  const ruinView = authoredRuinEnabled ? createAuthoredRuinView(scene, terrain) : null;
  if (ruinView || wreckEnabled) world.authoredSiteReserves = (x,z,r) => {
    if (ruinView && ruinReservesBuild(x,z,r)) return 'Keep the Signal Shelter paths clear';
    if (wreckEnabled && wreckReservesBuild(x,z,r)) return 'Keep the Survey Wreck paths clear';
    return '';
  };
  const staticBoxes = [...(ruinView?.bounds ?? [])];
  const authoredBoxes = staticBoxes.length;

  // Resources owns its group in both current and earlier cores; re-adding the same group is harmless.
  if (resources.group.parent !== scene) scene.add(resources.group);
  const expeditions = new ExpeditionManager(bus, {
    showCommissioningHold: canRetainLocalSoloFocus,
    showStableRouteNumbers: canRetainLocalSoloFocus,
    showUpgradedOperationOxygen: canRetainLocalSoloFocus,
    showOperationSupplyCounts: canRetainLocalSoloFocus,
    showExpeditionEmptyStatus: canRetainLocalSoloFocus,
    showEarlierOperationUpgrades: canRetainLocalSoloFocus,
    showCompletedOperationLog: canRetainLocalSoloFocus,
    showBackgroundTests: canRetainLocalSoloFocus,
    inventory,
    buildSystem: build,
    getPlayerPosition: () => player.position,
    getDaylight: () => environment.getDaylight(),
    getStage: () => world.getStage(),
    getVitals: () => stats.getSnapshot(),
    protectRouteRewards: canRetainLocalSoloFocus,
    localChecklistDetails: canRetainLocalSoloFocus,
  });
  const expeditionSites = new ExpeditionSites(scene, terrain, EXPEDITION_SITES);
  const terrainBlocks = world.blocksMove;
  const landmarksBlock = expeditionFootprints(expeditionSites.sites);
  const routeBlocked = (fx, fz, x, z) => terrainBlocks(fx, fz, x, z) || landmarksBlock(fx, fz, x, z) ||
    (authoredRuinEnabled && ruinBlocksMove(fx, fz, x, z)) || (wreckPlan && wreckBlocksMove(wreckPlan,wreck,fx,fz,x,z));
  const habitat = new HabitatSite(scene, {
    height: (x,z) => terrain.getHeightAt(x,z), submerged: world.isSubmerged,
    flooded: (x,y,z) => (water.mesh.visible && water.getLevel() > y) ||
      (ecologyEnabled && ecologyAt(x,z).depth > 0 && ecologyAt(x,z).surfaceY > y),
    upperBlocked:lower => world.resolveCamera?.volumeBlocked?.({
      minX:lower.x-EDGE,maxX:lower.x+EDGE,minZ:lower.z-EDGE,maxZ:lower.z+EDGE,
      minY:lower.y+VERTICAL.lowerRoof,maxY:lower.y+VERTICAL.rise+VERTICAL.upperRoof+.18},lower) ?? false,
    blocked: (x,z,edge) => Boolean(world.authoredSiteReserves?.(x,z,edge)) ||
      build.buildings.some(b => Math.abs(b.x-x)<edge+b.radius && Math.abs(b.z-z)<edge+b.radius) ||
      [0,-edge,edge].some(dx => [0,-edge,edge].some(dz => {
        const px=x+dx, pz=z+dz;
        return routeBlocked(px+3,pz,px,pz);
      })),
  }, inventory);
  const terrainFloor = world.getGroundHeightAt;
  world.getGroundHeightAt = (x,z) => habitat.layout.floorAt(x,z,terrainFloor(x,z));
  world.isHabitatSafe = position => habitat.layout.insideSafe(position,player.position);
  world.usesHabitatHeight = (x,z) => Boolean(habitat.layout.stackAt(x,z));
  world.walkHabitat = (x,z,y) => habitat.layout.stackWalk(x,z,y,world.getGroundHeightAt(x,z));
  world.landHabitat = (x,z,from,to) => habitat.layout.stackLand(x,z,from,to,world.getGroundHeightAt(x,z));
  world.habitatAirClear = (x,z,y) => habitat.layout.stackAirClear(x,z,y);
  world.habitatBlocksPlacement = (x,z,radius) => habitat.layout.overlaps(x,z,radius);
  world.resolveCamera = createCameraCollision(terrain, pod, props, resources, () => [...world.buildings,...habitat.cameraPieces], staticBoxes);
  world.blocksMove = (fx,fz,x,z,feetY) => routeBlocked(fx,fz,x,z) || habitat.layout.blocks(fx,fz,x,z,feetY);
  bus.on('expedition:status', () => expeditionSites.setStates(expeditions.siteStates()));
  terraform = new Terraforming(bus, build, environment, water, props, inventory, {
    requireNoActiveSolarField: canRetainLocalSoloFocus,
    fieldDepositName: id => mode === 'play' && canRetainLocalSoloFocus() ? ITEMS[id]?.name : null,
    showFieldGridReading: () => mode === 'play' && canRetainLocalSoloFocus(),
    fieldMachineName: kind => canRetainLocalSoloFocus() ? STRUCTURES[kind]?.name : null,
    requirePoweredFieldRefill: canRetainLocalSoloFocus,
    getPlayerPosition: () => player.position,
    getDaylight: () => environment.getDaylight(),
    localFieldDetails: canRetainLocalSoloFocus,
    protectFieldRewards: canRetainLocalSoloFocus,
    expeditions,
  });
  const drillRetrofits = createDrillRetrofits({build,inventory,
    playerPosition:() => player.position, researchComplete:world.hasRetrofitResearch});
  const condenserWater = new CondenserWater();
  const growTray = new FieldGrowTray();
  const growConditions = () => {
    const stations = build.buildings.filter(b => (b.kind === 'crafting_station' || b.kind === 'restoration_hub') && machineUnlocked(b.kind, terraform.stage));
    const factor = hasPriorityAllocation(build.power) ? stations.reduce((best,b) => Math.max(best,factorForLoad(build.power,b)),0) : build.power.factor;
    return { factor, stationPresent:stations.length > 0 };
  };
  const condenserConditions = () => ({ factor:build.power.factor, stage:terraform.stage,
    factorFor:hasPriorityAllocation(build.power) ? building => factorForLoad(build.power,building) : null });
  world.structureRemovalGuard = building => condenserWater.inspect(building,condenserConditions())?.bottles
    ? {ok:false,text:'Draw stored water before dismantling.'} : null;
  const condenserCompactScreen = matchMedia('(orientation:landscape) and (440px <= width < 500px) and (240px <= height < 260px), (orientation:portrait) and (440px <= height < 500px) and (240px <= width < 260px)');
  const interaction = new Interaction({
    bus, camera, input, resources, buildSystem: build, inventory, particles, hud, scene,
    showSoloClimateArrayPower: canRetainLocalSoloFocus,
    getReadyRations: () => canRetainLocalSoloFocus() ? growTray.rations : 0,
    getWindBonus: () => canRetainLocalSoloFocus() ? (world.getExpeditionPerks?.().generator?.wind_turbine ?? 0) : 0,
    getSolarOutput: () => canRetainLocalSoloFocus() && machineUnlocked('solar_panel', terraform.stage)
      ? generatorOutput(STRUCTURES.solar_panel, build.reportedDaylight ?? environment.getDaylight(), world.getExpeditionPerks?.()?.generator?.solar_panel)
      : null,
    waterSupply: {
      showSuitRoom: canRetainLocalSoloFocus,
      showCompactStock: () => condenserCompactScreen.matches && canRetainLocalSoloFocus(),
      showRemovalHint: canRetainLocalSoloFocus,
      inspect: building => condenserWater.inspect(building, { factor:factorForLoad(build.power,building), stage:terraform.stage }),
      draw: building => condenserWater.draw(building, inventory),
      showNextBottleEta: canRetainLocalSoloFocus,
    },
    showSoloVegetubePower: canRetainLocalSoloFocus,
  });
  interaction.showLastMiningUnit = canRetainLocalSoloFocus;
  interaction.showMiningSuitCount = canRetainLocalSoloFocus;
  interaction.showMiningCapacityCue = canRetainLocalSoloFocus;
  if (ruinView) interaction.authoredRuin = { target: () => ruinTargetAt(exploration, player.position), claim: claimArchiveAction };
  interaction.reduceMiningMotion = () => reducedMiningMotion.matches && canRetainLocalSoloFocus();
  if (wreckEnabled) interaction.surveyWreck = { target: () => wreckPlan && wreckTarget(wreckPlan,wreck,player.position), claim: claimWreck };
  interaction.tapMiningEnabled = () => settings.tapMining && canRetainLocalSoloFocus();
  for (const system of [particles, player, stats, environment, pod, resources, build, expeditions, terraform, water, props, interaction, automation, fabricator, audio]) engine.addSystem(system);
  interaction.showSoloBenchRanges = canRetainLocalSoloFocus;

  let orbit = null;
  let automationTarget = null;
  const recovery = createSoloRecovery(() => window.localStorage);
  let pendingNew = null;
  let recoverySession = null;
  let recoveryLoadRevision = null;
  let recoveryAutoPaused = false;
  let recoveryPauseStatus = null;
  let temporarySession = false;
  let mode = 'title';
  let gridPreviewLoads = [];
  let openLocker = null;
  let openRetrofit = null;
  const basinContext = () => ({ x:player.position.x, z:player.position.z, ice:inventory.count('ice'),
    waterBottles:inventory.count('water_bottle'), hydration:stats.hydration });
  const basinView = ecologyEnabled ? makeBasinView(scene,terrain,action=>{
    if (mode !== 'play' || temporarySession) return;
    const planned = planBasinAction(action,basin,stageId(),basinContext());
    if (!planned) return;
    if (planned.cost || planned.reward) {
      const exchanged = inventory.exchange({debit:planned.cost,credit:planned.reward});
      if (!exchanged.ok) { if (exchanged.reason==='output_full') hud.toast('Make room in the suit before collecting the basin reward.'); return; }
    }
    basin = planned.state;
    if (planned.hydration) stats.addHydration(planned.hydration);
    drawBasin();
  }) : null;
  const drawBasin = (dt=0,snap=false) => basinView?.draw(basin,stageId(),player.position,mode,basinContext(),dt,snap);
  if (ecologyEnabled) engine.addSystem({ priority:44.5, update(dt) {
    basin = advanceBasin(basin,dt,stageId());
    drawBasin(dt);
  } });
  // The reviewed room adapter is present, but the standalone has no relay or admission.
  // Keep solo paths unmodified when the room is inactive.
  const roomProjection=campaignProjection({bus,build,environment,expeditions,hud,player,resources,stats,terraform});
  const roomWorld=bindCrewWorld({resources,build,inventory,sceneBus:bus,hud,itemTable:ITEMS,buildingTable:STRUCTURES,
    buildCosts:STRUCTURE_COSTS,startItems:BALANCE.startingItems,reach:BALANCE.mining.reach,
    buildingReach:BALANCE.build.distance+2,allowedMachine:roomMachine,applyCampaign:roomProjection.apply});
  const crew=mountCrew({previewOnly:true,previewRequested:!previewSlot&&localFlags.get('coop-preview')==='1',scene,world:roomWorld,buildActor:crewAvatar,
    pose:()=>[player.position.x,player.position.y,player.position.z,player.yaw],
    toast:text=>hud.toast(text),input:enabled=>input.setActive(enabled&&mode==='play'&&!document.hidden),
    start(seat,position,room,expires){
      roomProjection.enter(room,expires);resetWorld();
      if(!safeResumePose(player,pod,position)&&seat>1)player.setPose({x:seat===2?1.2:-1.2,z:POD.spawn.z+2,yaw:0});
      resume(false);
    },
    rejoin(position){safeResumePose(player,pod,position);},
    exit(keep){
      input.setActive(false);input.exitPointerLock();engine.setPaused(true);
      audio.setMining(false);audio.setGamePlaying(false);
      roomProjection.exit(keep);resetWorld();mode='title';hud.setMode(mode);
      hud.setSaved(Boolean(validSave(saves.load())));
      camera.position.set(11.6,5.6,16.8);camera.lookAt(-3.7,1.2,-0.5);
      environment.update(0,0,camera);
    },
  });
  element('field-feedback').toggleAttribute('data-local-solo-contrast', canRetainLocalSoloFocus());
  for(const system of [stats,resources,expeditions,terraform,automation,fabricator]) {
    const update=system.update.bind(system);
    system.update=(...args)=>{if(!crew.active)update(...args);};
  }
  build.roomPower=()=>crew.active?build.power:null;
  const mineSolo=interaction._mineUnit.bind(interaction), confirmSolo=build.confirm.bind(build), removeSolo=build.remove.bind(build);
  interaction._mineUnit=(node,...args)=>crew.active?crew.requestWorld('mine',{id:node.id}):mineSolo(node,...args);
  build.confirm=()=>{
    if(!crew.active)return confirmSolo();
    if(build.placing&&!roomMachine(build.placing.kind)){hud.toast(SOLO_ONLY);return false;}
    if(!build.placing||!build._valid){hud.toast(build._reason||'Cannot build here.');return false;}
    return crew.requestWorld('build',{kind:build.placing.kind,x:build._x,z:build._z,r:build.placing.rotY});
  };
  build.remove=(building,options)=>{
    if(crew.active&&!options?.silent){hud.toast('Deconstruction is not available in crew rooms.');return false;}
    return removeSolo(building,options);
  };
  bus.on('inventory:changed',()=>{
    if(!crew.active)return;
    player.jetpackUnlocked=inventory.count('jetpack')>0;
    hud.updateFuel(player.jetpackFuel,player.jetpackUnlocked);
  });
  engine.addSystem({priority:interaction.priority+0.05,update(){crew.update();roomProjection.paintTime();}});
  let saveTime = 0;
  let guideTime = 0;
  const direction = (x, z) => {
    const angle = ((Math.atan2(x, -z) + player.yaw) * 180 / Math.PI + 360) % 360;
    return ['ahead', 'front right', 'right', 'behind right', 'behind', 'behind left', 'left', 'front left'][Math.round(angle / 45) % 8];
  };

  function guide() {
    const heading = ((-player.yaw * 180 / Math.PI) + 360) % 360;
    hud.updateHeading(heading);
    hud.updateHabitatLevel(habitat.layout.deckLabel(player.position));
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

  const saveData = (explorationOverride = exploration, wreckOverride = wreck, inventoryOverride = inventory.serialize()) => ({
    player: { x: player.position.x, z: player.position.z, yaw: player.yaw, pitch: player.pitch,
      jetpackUnlocked: player.jetpackUnlocked, jetpackFuel: player.jetpackFuel,
      elevation:habitat.layout.saveElevation(player.position,player.grounded) },
    environment: environment.getTime(), stats: stats.serialize(), inventory: inventoryOverride,
    buildings: build.serialize(), resources: resources.serialize(), terraform: terraform.serialize(),
    expeditions: expeditions.serialize(),
    automation: automation.serialize(),
    fabrication: fabricator.serialize(),
    condenserWater: condenserWater.serialize(build.buildings),
    growTray: growTray.serialize(),
    habitats: habitat.layout.serialize(),
    gridBattery: gridBattery.serialize(),
    ...(authoredRuinEnabled ? { exploration: explorationOverride } : {}),
    ...(wreckEnabled ? { surveyWreck: wreckOverride } : {}),
    ...(ecologyEnabled ? { ecologyBasin: basin } : {}),
    gridPriority: gridPriority.serialize(),
  });
  const validSave = data => Boolean(data && !Array.isArray(data) && (
    [data.player, data.stats, data.inventory, data.terraform, data.terraforming, data.environment, data.time].some(value => value && typeof value === 'object' && !Array.isArray(value)) ||
    Array.isArray(data.buildings) || Array.isArray(data.resources)));

  function persist(manual = false) {
    if(crew.active){if(manual)hud.menuMessage('Crew progress is saved automatically.');return;}
    if (orbit) { saveTime = 0; void orbit.save(manual); return; }
    if (temporarySession) { if (manual) hud.menuMessage('This temporary expedition does not write any saves.'); return; }
    if (recoverySession) {
      if (!manual && recoveryAutoPaused) return;
      const savedAt = Date.now();
      const raw = JSON.stringify({ version:4, savedAt, ...saveData() });
      const result = recoverySession.write(raw);
      recoveryAutoPaused = !result.ok;
      if (result.ok) {
        hud.setSaved(true);
        saveTime = 0;
        if (manual && canRetainLocalSoloFocus() && mode === 'menu' && hud.menu === 'pause') hud.setRecoverySavedAt(savedAt);
      }
      const failure = result.reason === 'stale' ? 'Recovery copy changed in another tab. Load that copy before saving again.' : 'Could not save the recovery copy. The main save was not changed.';
      if (manual) hud.menuMessage(result.ok ? 'Saved to the recovery copy. Main save unchanged.' : failure,
        canRetainLocalSoloFocus() ? (result.ok ? 'saved' : 'error') : undefined);
      else if (!result.ok) hud.toast(failure);
      return;
    }
    const ok = saves.save(saveData());
    if (ok) {
      hud.setSaved(true);
      saveTime = 0;
      if (manual && canRetainLocalSoloFocus()) updatePrimaryPauseSave(saves.load());
    }
    if (manual) hud.menuMessage(ok ? 'Saved to this browser.' : 'Save failed. Browser storage may be full or unavailable.');
  }

  function claimArchiveAction(id) {
    if (mode !== 'play' || !ruinView) return;
    const result = performRuinAction(exploration, player.position, id, next => saves.save(saveData(next)));
    exploration = result.state;
    if (result.outcome === 'awarded') {
      ruinView.setArchiveState(exploration);
      hud.setSaved(true);
      saveTime = 0;
      if (result.archiveRevealed) hud.toast(result.blueprintAwarded ? 'Blueprint saved. The Second Signal clue is on the map.' : 'The Second Signal: both clues linked. Check the Field Expeditions map.');
      else if (result.blueprintAwarded) hud.toast('Blueprint recovered and saved: Field Oxygen Capsule.');
      else if (result.id === 'downlink') hud.toast('Shelter flight seal archived.');
      else hud.toast('Evidence saved in the Field Expeditions map.');
    } else if (result.outcome === 'save-failed') hud.toast('Could not save the discovery. Make room in browser storage and try again.');
  }

  function syncWreckScene() {
    if (!wreckEnabled) return;
    if (!wreckPlan || wreckPlan.seed !== wreck.seed) {
      wreckView?.dispose();
      wreckPlan = makeSurveyWreck(wreck.seed);
      wreckView = createSurveyWreckView(scene,terrain,wreckPlan);
    }
    const boxes = wreckView.update(wreck);
    staticBoxes.splice(authoredBoxes,staticBoxes.length-authoredBoxes,...boxes);
  }

  function claimWreck(id) {
    if (mode !== 'play' || !wreckPlan) return;
    const result = planWreckAction({plan:wreckPlan,state:wreck,pose:player.position,id,stock:inventory.serialize()});
    if (result.outcome === 'full') { hud.toast('Not enough room for the whole salvage packet. It is still in the vault.'); return; }
    if (result.outcome !== 'card' && result.outcome !== 'salvage') return;
    if (!saves.save(saveData(exploration,result.state,result.stock))) { hud.toast('Could not save the recovery. Try again after freeing browser storage.'); return; }
    wreck = result.state;
    if (result.outcome === 'salvage') inventory.restore(result.stock);
    syncWreckScene();
    saveTime = 0;
    hud.setSaved(true);
    hud.toast(result.outcome === 'card' ? 'Access card saved. The wreck vault is open.' : `Salvage saved: ${result.reward.qty} ${result.reward.label}.`);
  }

  function syncFrame() {
    // Update derived state immediately after load, without running the simulation forward.
    environment.update(0, 0, camera);
    bus.emit('time:change', { ...environment.getTime(), daylight: environment.getDaylight(), label: formatClock(environment.dayTime, environment.dayCount) });
    updatePowerPreview();
    stats.update(0, 0, camera);
    hud.updateVitals(stats.getSnapshot());
    hud.updateFuel(player.jetpackFuel, player.jetpackUnlocked);
    terraform.publish();
    expeditions.publish();
    guide();
    drawBasin(0,true);
  }

  function updatePowerPreview(capture = false) {
    const daylight = daylightAt(environment.dayTime);
    const { raw, loads } = build.sampleGrid(daylight, gridPriority.enabled || capture);
    gridPreviewLoads = loads ?? [];
    // Existing zero-time projection: never advances reserve energy from a menu or save restore.
    build.power = build.allocateGrid(gridBattery.apply(raw), loads);
    build.reportedDaylight = daylight;
    hud.updatePower(build.power);
  }

  function resetWorld(wreckSnapshot = null) {
    build.cancelPlacement();
    build.clearAll();
    condenserWater.reset();
    growTray.reset();
    habitat.reset();
    gridBattery.reset();
    automation.reset();
    fabricator.reset();
    automationTarget = null;
    gridPriority.reset();
    resources.reset();
    terraform.reset();
    if (ecologyEnabled) basin = freshBasin();
    expeditions.reset();
    exploration = newRuinState();
    ruinView?.setArchiveState(exploration);
    wreck = restoreWreck(wreckSnapshot,wreckSeed);
    syncWreckScene();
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
    resetWorld(data.surveyWreck);
    habitat.restore(data.habitats);
    gridBattery.restore(data.gridBattery);
    gridPriority.restore(data.gridPriority);
    const snapshot = data.player ?? {};
    const limit = BALANCE.build.worldLimit;
    const priorX = finite(snapshot.x) ? snapshot.x : POD.spawn.x;
    const priorZ = finite(snapshot.z) ? snapshot.z : POD.spawn.z;
    const elevation=habitat.layout.restoreElevation(priorX,priorZ,snapshot.elevation);
    const x=elevation?.x ?? priorX, z=elevation?.z ?? priorZ;
    const elevated=finite(elevation?.y);
    const safePose = Math.hypot(x, z) <= limit && !pod.isWallAt(x, z) && (elevated || !habitat.layout.atWall(x,z)) && (!authoredRuinEnabled || !ruinContainsSolid(x,z)) && (!wreckPlan || !wreckPointSolid(wreckPlan,wreck,x,z));
    player.setPose({ x: safePose ? x : POD.spawn.x, z: safePose ? z : POD.spawn.z,
      habitatY:safePose && elevated ? elevation.y : undefined,
      yaw: finite(snapshot.yaw) ? Math.atan2(Math.sin(snapshot.yaw), Math.cos(snapshot.yaw)) : 0,
      pitch: clampCameraPitch(snapshot.pitch) });
    player.jetpackUnlocked = snapshot.jetpackUnlocked === true;
    if (finite(snapshot.jetpackFuel)) player.jetpackFuel = Math.min(1, Math.max(0, snapshot.jetpackFuel));
    const time = data.environment ?? data.time;
    if (time) environment.setTime(time.dayTime, time.dayCount);
    if (data.stats && ['oxygen', 'hydration', 'health'].every(key => finite(data.stats[key]))) stats.restore(data.stats);
    if (data.inventory?.items && typeof data.inventory.items === 'object') inventory.restore(data.inventory);
    terraform.restore(data.terraform ?? data.terraforming);
    expeditions.restore(data.expeditions);
    build.restore(data.buildings ?? data.structures);
    condenserWater.restore(data.condenserWater,build.buildings);
    growTray.restore(data.growTray);
    resources.setStage(terraform.stage);
    resources.restore(data.resources);
    automation.restore(data.automation);
    fabricator.restore(data.fabrication);
    if (ecologyEnabled) basin = decodeBasin(data.ecologyBasin);
    if (ruinView) { exploration = restoreRuin(data.exploration); ruinView.setArchiveState(exploration); }
    syncFrame();
    return true;
  }

  function setPreference(field, value) {
    if (field === 'lowResolution' && !canRetainLocalSoloFocus()) return;
    if (field === 'tapMining' && !canRetainLocalSoloFocus()) return;
    if (field === 'steadyCamera' && (!steadyCameraAvailable || (value === null && !canRetainLocalSoloFocus()))) return;
    if (field === 'sprintToggle' && !canRetainLocalSoloFocus()) return;
    if (field) settings[field] = value;
    player.steadyCamera = steadyCameraEnabled();
    input.setSprintToggle(settings.sprintToggle);
    bus.emit('settings:mute', settings.mute);
    input.setTouchMode(settings.touch === null ? 'auto' : settings.touch ? 'on' : 'off');
    hud.setSettings(viewSettings(input.touchUI));
    engine.setShadowsEnabled(settings.shadows);
    const ratioCap = canRetainLocalSoloFocus() && settings.lowResolution ? 1 : defaultPixelRatioCap;
    if (ratioCap !== engine.maxPixelRatio) engine.setPixelRatioCap(ratioCap);
    if (field) saves.saveSettings(settings);
  }

  function captureMouseIfAvailable() {
    if (!settings.pointerLock || input.touchUI) return;
    // On a touch-first solo device, never trap players away from the Pause settings.
    if (!crew.active && input.hasTouch && !input.primaryMouse.matches) return;
    input.requestPointerLock();
  }

  function resume(capturePointer=true) {
    if (orbit && !orbit.canPlay) return;
    automationTarget = null;
    openLocker = null;
    openRetrofit = null;
    mode = 'play';
    drawBasin();
    hud.setMode(mode);
    input.setActive(!document.hidden);
    engine.setPaused(document.hidden);
    audio.unlock();
    audio.setGamePlaying(!document.hidden);
    if (capturePointer) captureMouseIfAvailable();
  }

  function park(modeToShow) {
    mode = modeToShow;
    if (mode !== 'menu') { openLocker = null; openRetrofit = null; }
    drawBasin();
    input.setActive(false);
    engine.setPaused(true);
    input.exitPointerLock();
    audio.setMining(false);
    audio.setGamePlaying(false);
    if (mode !== 'menu') hud.setMode(mode);
  }

  function updatePrimaryPauseSave(snapshot, available = Boolean(validSave(snapshot))) {
    hud.setPrimarySavedAt(available ? snapshot.savedAt : null);
  }

  function showRecoveryPauseStatus(force = false) {
    const ordinarySolo = canRetainLocalSoloFocus();
    const latest = ordinarySolo ? recoverySession.inspect() : null;
    if (latest) hud.setRecoveryLoadAvailable(Boolean(latest.checkpoint));
    hud.setRecoverySavedAt(latest?.checkpoint?.savedAt);
    const state = latest?.state ?? 'current';
    if (!force && state === recoveryPauseStatus) return;
    recoveryPauseStatus = state;
    const message = state === 'changed' ? 'Recovery copy changed in another tab. Load that copy before saving again.'
      : state === 'unavailable' ? 'No playable recovery copy is available. Your current expedition is still open.'
      : state === 'unreadable' ? 'Could not read the recovery copy from this browser.'
      : 'Recovery copy · Save and Load here do not change your main expedition.';
    hud.menuMessage(message);
  }

  function menu(kind, room = null) {
    if (mode === 'title' || (orbit && !orbit.canPlay)) return;
    if(crew.active&&['locker','automation','grid','retrofit'].includes(kind)){hud.toast(SOLO_ONLY);return;}
    if (kind === 'locker' && !habitat.lockerStatus(room,camera.position)) return;
    openLocker = kind === 'locker' ? room : null;
    if (kind !== 'retrofit') openRetrofit = null;
    park('menu');
    const snapshot = !orbit && !temporarySession && !recoverySession ? saves.load() : null;
    const primaryAvailable = Boolean(validSave(snapshot));
    hud.setSaved(orbit ? orbit.session.canPlay : !temporarySession && (recoverySession ? recoverySession.hasValid() : primaryAvailable));
    if (kind === 'pause') updatePrimaryPauseSave(snapshot, primaryAvailable && canRetainLocalSoloFocus());
    if (kind === 'pause') hud.setRecoverySavedAt(null);
    if (kind === 'grid') updatePowerPreview(true);
    hud.openMenu(kind);
    if (!orbit && kind === 'pause' && recoverySession) showRecoveryPauseStatus(true);
    if (!orbit && kind === 'pause' && temporarySession) hud.menuMessage('Temporary expedition · No game saves will be written.');
  }

  function refreshTitle() {
    if (mode !== 'title' || orbit) return;
    if (previewSlot) {
      hud.setSaved(Boolean(validSave(saves.load())));
      hud.setRecoveryTitle(false, saves.has());
      return;
    }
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
    if (fromSave) hud.toast('Expedition loaded.', 'resume');
    else hud.toast(input.touchUI
      ? 'Start with wind power. Tap Build to open the build catalog.'
      : 'Start with wind power. Use B to open the build catalog.');
  }

  function requestNew() {
    if (mode !== 'title') return;
    if (orbit) { start(false); return; }
    if (previewSlot) {
      const snapshot = saves.load();
      if (!snapshot) { start(false); return; }
      pendingNew = { experimental: JSON.stringify(snapshot) };
      hud.openNewConfirmation('preview');
      return;
    }
    const state = recovery.snapshot();
    if (!state.ok) { hud.showSaveNotice('Browser storage is unavailable. You can still play a temporary expedition without saving.', true); return; }
    if (state.primary === null) { start(false); return; }
    pendingNew = state;
    const replace = state.recovery !== null && state.recovery !== state.primary;
    const dates = replace && canRetainLocalSoloFocus() ? {
      primary: decodeRecovery(state.primary, validSave)?.savedAt,
      recovery: decodeRecovery(state.recovery, validSave)?.savedAt,
    } : null;
    hud.openNewConfirmation(replace, dates);
  }

  function confirmNew() {
    if (mode !== 'title' || orbit || !pendingNew) return;
    const pending = pendingNew;
    pendingNew = null;
    if (previewSlot) {
      if (pending.experimental !== JSON.stringify(saves.load())) {
        hud.closeNewConfirmation();
        hud.showSaveNotice('The local preview save changed. Check it before starting over.');
        refreshTitle();
        return;
      }
      start(false);
      return;
    }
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
    if (mode !== 'title' || orbit || previewSlot) return;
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
    if(crew.active){const item=inventory.slots[index];if(roomSupply(item))crew.requestCampaign({kind:'use',stage:terraform.stage,item});return;}
    if (inventory.slots[index] === 'water_bottle' && canRetainLocalSoloFocus() &&
        stats.hydration >= BALANCE.survival.vitalsMax && inventory.count('water_bottle') > 0) {
      bus.emit('audio:denied');
      hud.toast('Hydration full. Bottle kept.', 'full-water-bottle');
      return;
    }
    if (inventory.slots[index] === 'oxygen_capsule' && canRetainLocalSoloFocus() &&
        stats.oxygen >= stats.oxygenCapacity && inventory.count('oxygen_capsule') > 0) {
      bus.emit('audio:denied');
      hud.toast('Oxygen tank full. Capsule kept.', 'full-oxygen-capsule');
      return;
    }
    const result = inventory.useSlot(index);
    if (!result.empty) {
      bus.emit(result.ok ? 'audio:use' : 'audio:denied');
      if (!result.ok && result.id === 'field_ration' && stats.health >= BALANCE.survival.vitalsMax && canRetainLocalSoloFocus()) {
        hud.toast(stats.hunger.active ? 'Health and food full. Ration kept.' : 'Health full. Ration kept.', 'full-field-ration');
        return;
      }
      const message = result.ok ? `Used ${ITEMS[result.id].name}` : result.id === 'field_ration'
        ? (stats.hunger.active ? 'Health and food are already full.' : 'No healing needed right now.') : `No ${ITEMS[result.id].name} left`;
      const compactCapsule = result.ok && result.id === 'oxygen_capsule' && input.touchUI && !orbitScene && !previewSlot && !build.isPlacing && !habitat.isPlacing && localFlags.get('coop-preview') !== '1';
      const compact = compactCapsule && window.matchMedia('(orientation:landscape) and (500px <= width <= 560px) and (260px <= height <= 292px), (orientation:portrait) and (500px <= height <= 560px) and (260px <= width <= 292px)').matches;
      const minima = compactCapsule && !compact && window.matchMedia('(orientation:landscape) and (440px <= width < 500px) and (240px <= height < 260px), (orientation:portrait) and (440px <= height < 500px) and (240px <= width < 260px)').matches &&
        Number.parseFloat(getComputedStyle(document.documentElement).fontSize) < 22;
      hud.toast(message, compact ? 'compact-capsule' : minima ? 'capsule-refill-minima' : undefined);
    }
  }

  function growTrayAction(action) {
    if(crew.active)return;
    if (mode !== 'menu' || hud.menu !== 'craft' || !growConditions().stationPresent) return;
    const complete = { claim:'Received one ration and one seed.', plant:'Seed planted. Resume play for it to grow.', harvest:'Harvested one Field Ration.' };
    if (!Object.hasOwn(complete, action)) return;
    const result = growTray[action](inventory);
    if (result.ok) {
      bus.emit('audio:craft');
      hud.menuMessage(complete[action]);
    } else {
      hud.renderMenu();
      hud.menuMessage(result.reason === 'output_full' ? `Make room for ${ITEMS[result.item].name} first.` : 'This action is not available yet.');
    }
  }

  function craftLock(id) {
    if (!Object.hasOwn(CRAFT_RECIPES, id)) return 'Unknown recipe';
    const recipe = CRAFT_RECIPES[id];
    if (recipe.oxygenTankTier) return tankLock(recipe.oxygenTankTier, stats.oxygenTankTier, terraform.stage);
    if (recipe.gridBattery) return gridBattery.lock(terraform.stage);
    if (id === RUIN.blueprintId && (!authoredRuinEnabled || !hasRuinBlueprint(exploration))) return 'Recover the Signal Shelter blueprint';
    if (recipe.unique) return player.jetpackUnlocked ? 'Upgrade already installed' : '';
    const stageLock = recipeStageLock(id,terraform.stage);
    if (stageLock) return stageLock;
    const preview = craftSupplies(inventory, id, { stage:terraform.stage, dryRun:true });
    return preview.reason === 'output_full' ? `Make room for ${ITEMS[preview.item].name} before crafting.` : '';
  }

  function craft(id) {
    if (mode !== 'menu' || hud.menu !== 'craft' || !Object.hasOwn(CRAFT_RECIPES, id)) return;
    if(crew.active){if(roomCraft(id))crew.requestCampaign({kind:'craft',stage:terraform.stage,item:id});else hud.menuMessage(SOLO_ONLY);return;}
    const locked = craftLock(id);
    if (locked) { hud.menuMessage(locked); return; }
    const recipe = CRAFT_RECIPES[id];
    if (recipe.oxygenTankTier) {
      const result = fitOxygenTank(inventory, stats, recipe.oxygenTankTier, terraform.stage);
      if (!result.ok) { hud.menuMessage(result.reason); return; }
      hud.updateVitals(stats.getSnapshot());
      hud.renderMenu();
      bus.emit('audio:craft');
      hud.menuMessage(`${recipe.name} fitted. Refill before going out.`);
      return;
    }
    if (recipe.gridBattery) {
      const result = gridBattery.install(inventory,terraform.stage);
      if (!result.ok) { hud.menuMessage(result.reason); return; }
      updatePowerPreview();
      bus.emit('audio:craft');
      hud.menuMessage('Grid Battery installed. Surplus power will charge it.');
      return;
    }
    if (recipe.unique) {
      player.jetpackUnlocked = true;
      if (!inventory.pay(recipe.cost)) {
        player.jetpackUnlocked = false;
        hud.menuMessage('Not enough materials.');
        return;
      }
    } else {
      const result = craftSupplies(inventory, id, { stage:terraform.stage });
      if (!result.ok) {
        hud.menuMessage(result.reason === 'output_full' ? `Make room for ${ITEMS[result.item].name} before crafting.` : 'Not enough materials.');
        return;
      }
    }
    hud.updateFuel(player.jetpackFuel, player.jetpackUnlocked);
    bus.emit('audio:craft');
    hud.menuMessage(recipe.unique ? 'Jetpack installed.' : `Crafted ${recipe.qty} × ${ITEMS[recipe.output].name}.`);
  }

  function retrofitView() {
    if (mode !== 'menu' || hud.menu !== 'retrofit' || !openRetrofit) return null;
    const installed = drillRetrofitMode(openRetrofit.kind,openRetrofit.retrofit);
    return { installed, lock:drillRetrofits.lock(openRetrofit), remove:installed
      ? drillRetrofits.perform(openRetrofit,'remove',{dryRun:true}) : null };
  }

  function retrofitAction(action) {
    if (crew.active || mode !== 'menu' || hud.menu !== 'retrofit' || !openRetrofit) return;
    const result = drillRetrofits.perform(openRetrofit,action);
    if (!result.ok) {
      hud.menuMessage(result.message ?? (result.reason === 'output_full'
        ? `Make room for ${ITEMS[result.item].name} before removing the kit.`
        : result.reason === 'insufficient_inputs' ? 'Not enough materials.' : 'This retrofit action is not available.'));
      return;
    }
    bus.emit('audio:craft');
    hud.renderMenu();
    updatePowerPreview();
    hud.menuMessage(action === 'remove' ? 'Retrofit removed. Materials returned.' : `${DRILL_RETROFITS[action].label} fitted.`);
    return true;
  }

  function survey() {
    if (mode !== 'play') return;
    if(crew.active){crew.requestCampaign({kind:'survey',stage:terraform.stage});return;}
    const keepSurveyFocus = canRetainLocalSoloFocus() && element('submit-survey').matches(':focus-visible');
    const submitted = terraform.supplySurvey();
    hud.toast(submitted ? 'Survey sample submitted.' : 'Survey needs more progress or materials.');
    if (submitted && keepSurveyFocus) {
      // Focus a non-action in the open Stage details so a held Enter cannot collapse it.
      const readout = element('stage-metric-readout');
      readout.tabIndex = -1;
      readout.addEventListener('blur', () => readout.removeAttribute('tabindex'), { once: true });
      readout.focus();
    }
  }

  function fieldJob() {
    if (mode !== 'play' || !terraform.completeFieldJob) return;
    if(crew.active){if(roomProjection.readyField!==null)crew.requestCampaign({kind:'field',stage:terraform.stage,job:roomProjection.readyField});return;}
    let fullItem;
    if (!terraform.completeFieldJob(item => { fullItem = item; })) {
      hud.toast(fullItem ? `Make room for ${ITEMS[fullItem].name} before claiming.` : 'Field job requirements not yet met.');
    }
  }

  function startExpedition(id) {
    if (!(mode === 'play' || (mode === 'menu' && hud.menu === 'expedition'))) return false;
    if (!expeditions.start(id)) { hud.toast('That expedition is not available.'); return false; }
    if(crew.active)roomProjection.chooseRoute(id);
    return true;
  }

  function findOperationDeposits(routeId, stepIndex) {
    if (mode !== 'menu' || hud.menu !== 'expedition' || !canRetainLocalSoloFocus()) return [];
    const entry = expeditions.current();
    if (!entry || entry.route.id !== routeId || entry.record.step !== stepIndex) return [];
    return operationDepositHints({ cost: entry.step.cost, inventory, resources, position: player.position,
      direction, typeOf: item => Object.hasOwn(RESOURCE_TYPES, item) ? RESOURCE_TYPES[item] : null });
  }

  function expeditionAction(choiceId) {
    if (!(mode === 'play' || (mode === 'menu' && hud.menu === 'expedition'))) return false;
    if(crew.active){
      const entry=expeditions.current();
      return Boolean(entry&&crew.requestCampaign({kind:'operation',stage:terraform.stage,route:entry.route.id,step:entry.record.step,running:entry.record.running,...(choiceId===undefined?{}:{choice:choiceId})}));
    }
    let fullItem;
    if (!expeditions.perform(choiceId, item => { fullItem = item; })) {
      const message = fullItem ? `Make room for ${ITEMS[fullItem].name} to claim the reward.` :
        choiceId === undefined ? 'Check the expedition prerequisites.' : 'That choice did not pass. Recheck the observations and site requirements.';
      if (mode === 'menu') hud.menuMessage(message);
      else hud.toast(message);
      return false;
    }
    return true;
  }

  function cancelHabitatPlacement() {
    habitat.cancel();
    hud.setPlacement(false);
    hud.setPrompt(null);
  }

  function gridView() {
    const { produced, consumed, factor, priority, battery } = build.power;
    const byKind = new Map();
    for (const {building,kw} of gridPreviewLoads) {
      if (!(kw > 0)) continue;
      const group = byKind.get(building.kind) ?? {kind:building.kind,count:0,demand:0,served:0};
      const delivered = factorForLoad(build.power,building);
      group.count++; group.demand+=kw; group.served+=kw*delivered;
      if (building.kind === 'oxygen_outpost') {
        group.meetsRefillPower = group.meetsRefillPower === true || delivered >= BALANCE.power.outpostMinFactor;
      }
      byKind.set(building.kind,group);
    }
    const groups = [...byKind.values()].map(g => ({ ...g, name:STRUCTURES[g.kind].name,
      tier:gridPriority.tierFor(g.kind),factor:g.served/g.demand }));
    const shortfallKw = canRetainLocalSoloFocus() && build.power.low ? consumed - produced : 0;
    const almostFullShortfall = canRetainLocalSoloFocus() && build.power.low && Math.round(factor * 100) === 100;
    return { produced, consumed, factor, battery, showGroupShortfalls:canRetainLocalSoloFocus(), almostFullShortfall, exactBatteryEndpoints:canRetainLocalSoloFocus(), showSupplySources:canRetainLocalSoloFocus(), shortfallKw, enabled:gridPriority.enabled, tiers:priority?.tiers,
      showBatteryFlow:canRetainLocalSoloFocus(),
      fallback:gridPriority.enabled && !hasPriorityAllocation(build.power), groups, explainTierEditing:canRetainLocalSoloFocus() };
  }

  function gridAction(action, value, tier) {
    if (crew.active || mode !== 'menu' || hud.menu !== 'grid') return;
    const focus = document.activeElement?.dataset.testid;
    const changed = action === 'enabled' ? gridPriority.setEnabled(value) :
      action === 'tier' && gridPriority.enabled && gridPriority.setTier(value,tier);
    if (!changed) return;
    updatePowerPreview(true);
    hud.renderMenu();
    hud.menuMessage('Grid policy updated for this expedition. Save to keep it when you exit.');
    if (focus) [...element('menu-list').querySelectorAll('button:not(:disabled), select:not(:disabled)')]
      .find(control => control.dataset.testid === focus)?.focus({preventScroll:true});
  }

  element('game-ui').toggleAttribute('data-local-solo-contrast', canRetainLocalSoloFocus());
  hud.connect({ inventory, build, settings: viewSettings(settings.touch), actions: {
    start: requestNew, confirmNew, cancelNew: () => { pendingNew = null; hud.closeNewConfirmation(); },
    continue: () => start(true), recover: startRecovery, temporary: () => start(false, true), resume, menu, use, craft, craftLock, survey, fieldJob, startExpedition, expeditionAction, findOperationDeposits,
    canRestorePauseButtonFocus: () => !orbitScene && !crew.active && input.touchUI,
    canRetainTouchMenuTabFocus: () => !orbitScene && !crew.active && input.touchUI,
    canRetainLocalSoloFocus,
    perkedBuildPower: () => {
      if (!canRetainLocalSoloFocus()) return null;
      const perks = world.getExpeditionPerks?.();
      const ratings = {};
      const daylight = environment.getDaylight();
      for (const kind of ['wind_turbine', 'thermal_generator', 'heater_t1', 'climate_array', 'vegetube_t1']) {
        const boosted = perks?.generator?.[kind] > 0;
        const discounted = perks?.demand?.[kind] > 0;
        if ((!boosted && !discounted) || !machineUnlocked(kind, terraform.stage)) continue;
        const { produced, consumed } = computePower([{kind}], daylight, terraform.stage, perks);
        ratings[kind] = boosted ? { produced } : { consumed };
      }
      return ratings;
    },
    solarPanelOutput: () => canRetainLocalSoloFocus() && machineUnlocked('solar_panel', terraform.stage)
      ? computePower([{kind:'solar_panel'}], environment.getDaylight(), terraform.stage, world.getExpeditionPerks?.()).produced
      : null,
    outpostRefillRadius,
    authoredRuin: authoredRuinEnabled ? () => ({ ...exploration, x: player.position.x, z: player.position.z }) : null,
    surveyWreck: wreckEnabled ? () => ({ plan:wreckPlan,state:wreck,pose:player.position }) : null,
    retrofitView, retrofitAction, steadyCameraAvailable,
    hungerMode: () => stats.hunger.mode,
    setHunger: selected => {
      if(crew.active)return;
      if (mode === 'menu' && hud.menu === 'pause' && stats.setHungerMode(selected)) {
        hud.menuMessage(selected === 'off' ? 'Hunger off for this expedition.' : 'Hunger enabled. Eat Field Rations when food runs low.');
      }
    },
    growTrayStatus: () => ({ ...growTray.snapshot(growConditions()), explainFull: canRetainLocalSoloFocus() }), growTrayAction,
    automationTitle: () => automationTarget?.api.def.name ?? 'Field storage',
    automationRows: () => {
      const selected = automationTarget;
      const isFab = selected?.kind === FABRICATOR_KIND;
      const finish = (action, item, quantity) => {
        if (mode !== 'menu' || hud.menu !== 'automation' || !selected || automationTarget !== selected) return;
        const oldFocus = document.activeElement?.dataset.testid;
        const result = isFab ? fabricator.operation(selected, action, item) : action === 'toggle' ? automation.toggle(selected)
          : automation.transfer(selected, item, quantity, action);
        hud.renderMenu();
        hud.menuMessage(result.text);
        if (oldFocus) {
          const list = element('menu-list');
          const control = [...list.querySelectorAll('button:not(:disabled), select:not(:disabled)')]
            .find(control => control.dataset.testid === oldFocus);
          if (control) control.focus({ preventScroll: true });
          else if (result.ok && canRetainLocalSoloFocus() && (
            (isFab && action === 'take' && oldFocus === `fab-take-${item}`) ||
            (!isFab && (action === 'take' || action === 'put') &&
              (oldFocus === `automation-${action}-${item}` || (action === 'put' && oldFocus === `automation-put-bulk-${item}`)))
          )) {
            // Keep keyboard position without making Enter activate the opposite transfer.
            const rowId = isFab ? `fab-output-${item}` : `automation-${item}`;
            const statusId = isFab ? 'fab-status' : 'automation-status';
            const row = [...list.querySelectorAll('.item[data-testid]')]
              .find(card => card.dataset.testid === rowId) ?? list.querySelector(`[data-testid="${statusId}"]`);
            const label = row?.querySelector('b')?.textContent;
            if (row && label) {
              row.tabIndex = -1;
              row.setAttribute('role', 'group');
              row.setAttribute('aria-label', label);
              row.focus();
            }
          }
        }
      };
      const view = inspectStructure(selected);
      const ordinarySolo = canRetainLocalSoloFocus();
      return isFab ? fabricatorRows(view, finish) : automationRows(view, finish, { showCycleMeter: ordinarySolo, showBulkDeposit: ordinarySolo,
        suitRoom: ordinarySolo ? id => inventory.capacityFor(id) : null });
    },
    gridView, gridAction,
    save: () => persist(true), setting: setPreference,
    armRecoveryLoad: () => {
      if (!recoverySession || !canRetainLocalSoloFocus()) return true;
      recoveryLoadRevision = recoverySession.loadRevision();
      if (recoveryLoadRevision !== null) return true;
      hud.menuMessage('No playable recovery copy is available. Your current expedition is still open.');
      return false;
    },
    load: () => {
      if(crew.active)return;
      if (orbit) { void orbit.start(true); return; }
      if (temporarySession) return;
      const guarded = recoverySession && canRetainLocalSoloFocus();
      const revision = recoveryLoadRevision;
      recoveryLoadRevision = null;
      const data = recoverySession ? recoverySession.loadLatest(guarded ? revision : undefined) : saves.load();
      if (guarded && !data) {
        const latest = recoverySession.loadRevision();
        warnUnreviewedRecoveryLoad(latest);
        if (latest === null) showRecoveryPauseStatus(true);
        return;
      }
      if (!restore(data)) { hud.menuMessage('No valid saved expedition found.'); return; }
      recoveryAutoPaused = false;
      resume();
      hud.toast(recoverySession ? 'Recovery copy loaded.' : 'Expedition loaded.', 'resume');
    },
    lockerStatus: () => mode === 'menu' && hud.menu === 'locker' ? habitat.lockerStatus(openLocker,camera.position) : null,
    lockerTransfer: (direction,id) => {
      if(crew.active)return;
      if (mode !== 'menu' || hud.menu !== 'locker' || !openLocker) return;
      const result = habitat.lockerTransfer(openLocker,camera.position,direction,id,1);
      hud.menuMessage(result.ok ? 'Transferred one item.' : result.reason);
    },
    habitatChoices: () => HABITAT,
    habitatBuilding: () => habitat.isPlacing,
    habitatPlace: kind => {
      if(crew.active){hud.menuMessage(SOLO_ONLY);return;}
      build.cancelPlacement();
      if (habitat.start(kind)) resume();
      else hud.menuMessage('Not enough habitat materials.');
    },
    build: kind => {
      if(crew.active&&!roomMachine(kind)){hud.menuMessage(SOLO_ONLY);return;}
      if (habitat.isPlacing) cancelHabitatPlacement();
      if (build.startPlacement(kind)) resume();
      else hud.menuMessage(build.lockReason(kind) || 'Not enough materials.');
    },
    interact: () => input.trigger('interact'), rotate: () => input.trigger('rotate'),
    cancel: () => habitat.isPlacing ? cancelHabitatPlacement() : build.cancelPlacement(),
  } });

  bus.on('terraform:stage', ({ name, stage }) => { resources.setStage(stage); hud.toast(`Stage reached: ${name}`); });
  bus.on('stats:died', ({ depleted } = {}) => {
    player.respawn();
    stats.revive();
    const detail = canRetainLocalSoloFocus() && depleted?.length ? `Depleted: ${depleted.join(', ')}.` : null;
    hud.toast('Suit failure. Back at the landing pod.', detail ? 'suit-failure' : undefined, detail);
  });
  bus.on('build:modechange', ({ active, name }) => {
    hud.setStructurePlacementName(active && canRetainLocalSoloFocus() ? name : null);
    hud.setPlacement(active);
  });
  bus.on('build:ghost', ({ valid }) => hud.setPlacement(true, valid));
  bus.on('ui:craftingrequest', () => menu('craft'));
  bus.on('ui:automationrequest', target => {
    if (mode !== 'play' || !inspectStructure(target)) return;
    automationTarget = target;
    menu('automation');
  });
  bus.on('ui:retrofitrequest', building => {
    if (crew.active || mode !== 'play') return;
    openRetrofit = building;
    menu('retrofit');
  });
  bus.on('input:touchmode', ({ touchUI }) => hud.setSettings(viewSettings(touchUI)));
  reducedCameraMotion.addEventListener('change', () => {
    if (settings.steadyCamera !== null || !canRetainLocalSoloFocus()) return;
    player.steadyCamera = steadyCameraEnabled();
    hud.setSettings(viewSettings(input.touchUI));
  });
  bus.on('input:pointerlocklost', () => { if (mode === 'play' && !input.touchUI) menu('pause'); });
  bus.on('input:pointerlockerror', () => hud.toast('Mouse capture unavailable. Click to retry or hold left mouse and drag.'));
  bus.on('input:canvasclick', () => {
    if (mode === 'play') captureMouseIfAvailable();
  });
  bus.on('input:action', action => {
    if (mode !== 'play') return;
    if (action === 'build') {
      if (habitat.isPlacing) cancelHabitatPlacement();
      else if (build.isPlacing) build.cancelPlacement();
      else menu('build');
    }
    else if (action === 'inventory') menu('inventory');
    else if (action === 'rotate' && !build.isPlacing && !habitat.isPlacing) { input.consume('rotate'); player.resetView(); }
    else if (action === 'escape') {
      if (habitat.isPlacing && !input.pointerLocked) cancelHabitatPlacement();
      else if (build.isPlacing && !input.pointerLocked) build.cancelPlacement();
      else menu('pause');
    }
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
    if(crew.active){
      input.setActive(!document.hidden&&!crew.open);
      engine.setPaused(document.hidden);audio.setGamePlaying(!document.hidden);return;
    }
    if (document.hidden) {
      menu('pause');
      if (!(recoverySession && canRetainLocalSoloFocus() && recoveryPauseStatus !== 'current')) hud.menuMessage('Paused while this tab was hidden.');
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

  engine.addSystem({ priority:build.priority + 0.2, update(dt) {
    if(crew.active)return;
    condenserWater.update(dt, build.buildings, condenserConditions());
    if (growTray.planted) growTray.update(dt,growConditions());
  } });

  engine.addSystem({ priority:interaction.priority - 0.1, update() {
    interaction.enabled = true;
    if(crew.active)return;
    if (build.isPlacing || (!habitat.isPlacing && !habitat.cameraPieces.length)) return;
    if (habitat.isPlacing) {
      interaction.enabled = false;
      interaction._stopMining();
      if (input.consume('rotate')) habitat.rotate();
      const preview = habitat.preview(camera);
      hud.setPlacement(true,preview.ok,preview.rotate);
      hud.setTargetState('build');
      const needsDoorAim = !preview.ok && preview.label === HABITAT.extension.label && preview.reason.startsWith('Aim through');
      const guidance = needsDoorAim ? 'Outside: aim through a front or left door.' : preview.reason;
      hud.setPrompt(`<span class="prompt-title">${preview.label}</span> <span class="${preview.ok ? 'prompt-ok' : 'prompt-bad'}">${preview.ok ? 'Ready to place' : guidance}</span>${preview.rotate ? ' · Rotate for the doorway' : ''}`);
      if (input.consume('interact')) {
        const result = habitat.confirm(camera);
        if (result.ok) {
          cancelHabitatPlacement();
          bus.emit('audio:build');
          hud.toast(`Built ${preview.label}.`);
        } else hud.toast(result.reason);
      }
      return;
    }
    const hit = habitat.pick(camera, BALANCE.mining.buildReach);
    if (!hit) return;
    const ahead = build.pick(camera.position,habitat.dir,BALANCE.mining.buildReach,habitat.ray);
    const ore = resources.pick(camera.position,habitat.dir);
    if ((ahead && ahead.distance < hit.distance) || (ore && ore.distance < hit.distance)) return;
    interaction.enabled = false;
    interaction._stopMining();
    hud.setTargetState('building');
    const remove = input.touchUI ? 'Remove to dismantle' : '<kbd>F</kbd> Dismantle';
    if (hit.kind === 'locker') {
      const status = habitat.lockerStatus(hit.room,camera.position);
      const open = input.touchUI ? 'Interact to open' : '<kbd>E</kbd> Open';
      const hint = status ? `${status.used}/${status.capacity} items · ${open} · ${status.used ? 'Empty before removal' : remove}` : 'Step inside to access';
      hud.setPrompt(`<span class="prompt-title">Habitat Locker</span> <span class="prompt-sub">${hint}</span>`);
      if (input.consume('interact') && status) {
        menu('locker',hit.room);
        return;
      }
    } else {
      const status = hit.kind==='upper' ? 'Sealed upper deck' : hit.kind==='stair' ? 'Switchback · Follow the marked treads' : hit.room.seal ? 'Sealed' : 'Not sealed';
      const stairsBlockRemoval = hit.kind === 'upper' && canRetainLocalSoloFocus() && habitat.layout.stacks.get(hit.room.id)?.stair;
      const hint = stairsBlockRemoval ? 'Remove stairs first' :
        habitat.layout.insideFootprint(hit.room,camera.position.x,camera.position.z,.25) ? 'Step outside to dismantle' : remove;
      const detail = stairsBlockRemoval ? `<span class="upper-stair-deck-status">${status} · </span>${hint}` : `${status} · ${hint}`;
      hud.setPrompt(`<span class="prompt-title${stairsBlockRemoval ? ' prompt-upper-stair-block' : ''}">${HABITAT[hit.kind].label}</span> <span class="prompt-sub">${detail}</span>`);
      input.consume('interact');
    }
    if (input.consume('deconstruct')) {
      const result = habitat.remove(hit,camera.position);
      if (result.ok) bus.emit('audio:deconstruct');
      hud.toast(result.ok ? 'Habitat part dismantled. Materials returned.' : result.reason);
    }
  } });

  mountFlashlight(engine, scene, camera, () => mode === 'play');
  attachTouch(input, canvas, () => !crew.active);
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
  function warnUnreviewedRecoveryLoad(latest) {
    recoveryLoadRevision = null;
    if (hud.invalidateRecoveryLoad(latest !== null)) {
      hud.menuMessage(latest === null ? 'No playable recovery copy is available. Your current expedition is still open.'
        : 'The recovery copy changed. Choose Load recovery copy again to review it.');
    }
  }
  window.addEventListener('storage', event => {
    if ([null, previewSlot ?? PRIMARY_SOLO_KEY, RECOVERY_SOLO_KEY].includes(event.key)) refreshTitle();
    if ((event.key === null || event.key === RECOVERY_SOLO_KEY) && recoverySession && mode === 'menu' && hud.menu === 'pause' && canRetainLocalSoloFocus()) {
      showRecoveryPauseStatus();
      if (recoveryLoadRevision !== null) {
        const latest = recoverySession.loadRevision();
        if (latest !== recoveryLoadRevision) warnUnreviewedRecoveryLoad(latest);
      }
    }
    if ((event.key === null || event.key === PRIMARY_SOLO_KEY) && mode === 'menu' && hud.menu === 'pause' &&
        !temporarySession && !recoverySession && canRetainLocalSoloFocus()) {
      const snapshot = saves.load();
      const available = Boolean(validSave(snapshot));
      hud.setSaved(available);
      updatePrimaryPauseSave(snapshot, available);
    }
  });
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
    if ((explorationSlot && ecologySlot) || (previewSlot && localFlags.get('orbit') === 'review')) {
      hud.setTitleError('Open one local preview at a time. Remove the extra orbit, exploration, or ecology option from the address.');
      return;
    }
    const orbitScene = await readOrbitSceneContext();
    createGame(hud, bus, new Engine(element('world'), bus), orbitScene);
  } catch (error) {
    console.error(error);
    hud.setTitleError('Could not start the 3D world. Try a current browser with WebGL 2 and hardware acceleration enabled.');
  }
}
void boot();
