import * as THREE from 'three';
import { STRUCTURES, createStructure, createGhost, computePower, generatorOutput } from './Machines.js';
import { STRUCTURE_COSTS } from './Recipes.js';
import { factorForLoad, hasPriorityAllocation } from './GridPriorityRuntime.js';
import { ITEMS } from '../player/Inventory.js';
import { BALANCE, machineUnlocked, STAGES } from './TerraformBalance.js';
import { drillRetrofitMode, projectMachineDefinition, retrofitResearchLock, RETROFIT_BENCH } from './MachineRetrofits.js';

const { distance: PLACE_DISTANCE, maxSlope: MAX_SLOPE, worldLimit: WORLD_LIMIT,
  podClearance: POD_CLEAR_RADIUS, separation, playerClearance } = BALANCE.build;

/**
 * Ghost preview placement, terrain alignment, the building registry, power
 * grid updates and machine animation.
 */
export class BuildSystem {
  constructor(scene, bus, terrain, world, inventory, particles) {
    this.scene = scene;
    this.bus = bus;
    this.terrain = terrain;
    this.world = world;
    this.inventory = inventory;
    this.particles = particles;
    this.priority = 42;

    this.buildings = [];
    this.byId = new Map();
    this._groups = [];
    this._structureKits = new Map();
    world.buildings = this.buildings;

    this.placing = null;
    this.ghosts = {};
    this.nextId = 1;
    this.power = { produced: 0, consumed: 0, factor: 1, low: false };
    this._powerTimer = 0;
    this.reportedDaylight = null;

    this._forward = new THREE.Vector3();
    this._lastGhostKey = '';
    this._valid = false;
    this._reason = '';
    this._x = 0;
    this._z = 0;

    bus.on('build:confirm', () => {
      if (this.placing) this.confirm();
    });
    bus.on('build:rotate', () => this.rotate());
    bus.on('build:cancel', () => this.cancelPlacement());
  }

  get isPlacing() {
    return this.placing !== null;
  }

  get stage() { return this.world.getStage?.() ?? 0; }

  lockReason(kind) {
    if (kind === RETROFIT_BENCH.kind) return retrofitResearchLock(this.stage,this.world.hasRetrofitResearch?.());
    return Object.hasOwn(STRUCTURES, kind) && !machineUnlocked(kind, this.stage)
      ? `Unlocks at ${STAGES[STRUCTURES[kind].stage].name}` : '';
  }

  startPlacement(kind) {
    const def = STRUCTURES[kind];
    const cost = STRUCTURE_COSTS[kind];
    if (!Object.hasOwn(STRUCTURES, kind) || !cost) return false;
    const locked = this.lockReason(kind);
    if (locked) { this.bus.emit('toast', locked); return false; }
    if (!this.inventory.canAfford(cost)) {
      this.bus.emit('audio:denied');
      return false;
    }
    if (this.placing) this.cancelPlacement();

    let ghost = this.ghosts[kind];
    if (!ghost) {
      ghost = createGhost(kind);
      this.ghosts[kind] = ghost;
    }
    ghost.visible = true;
    this.scene.add(ghost);

    this.placing = { kind, ghost, rotY: 0, valid: false, reason: '' };
    this._lastGhostKey = '';
    this.bus.emit('build:modechange', { active: true, kind, name: def.name });
    return true;
  }

  cancelPlacement() {
    if (!this.placing) return;
    this.scene.remove(this.placing.ghost);
    this.placing = null;
    this._lastGhostKey = '';
    this.bus.emit('build:modechange', { active: false });
  }

  rotate() {
    if (!this.placing) return;
    this.placing.rotY += Math.PI / 4;
  }

  _validate(kind, x, z, camera) {
    const def = STRUCTURES[kind];
    const cost = STRUCTURE_COSTS[kind];
    const r = Math.hypot(x, z);

    const locked = this.lockReason(kind);
    if (locked) return { valid: false, reason: locked };
    if (this.world.isSubmerged?.(x, z)) return { valid: false, reason: 'Choose dry ground' };
    if (r > WORLD_LIMIT) return { valid: false, reason: 'Outside the survey zone' };
    const reserved = this.world.authoredSiteReserves?.(x, z, def.radius);
    if (reserved) return { valid: false, reason: reserved };
    if (r < POD_CLEAR_RADIUS + def.radius) return { valid: false, reason: 'Too close to the landing pod' };
    if (this.terrain.getSlopeAt(x, z) > MAX_SLOPE) return { valid: false, reason: 'Ground too steep' };

    if (this.world.habitatBlocksPlacement?.(x, z, def.radius + separation)) return { valid: false, reason: 'Blocked by a habitat' };
    // Not on top of the player.
    const pdx = x - camera.position.x;
    const pdz = z - camera.position.z;
    if (Math.hypot(pdx, pdz) < def.blockRadius + playerClearance) return { valid: false, reason: 'Too close to you' };

    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      const dx = x - b.x;
      const dz = z - b.z;
      const min = def.radius + STRUCTURES[b.kind].radius + separation;
      if (dx * dx + dz * dz < min * min) return { valid: false, reason: 'Blocked by another structure' };
    }

    if (!this.inventory.canAfford(cost)) return { valid: false, reason: 'Not enough materials' };
    const automation = this.world.automationPlacement?.(kind, x, z);
    return { valid: automation?.ok ?? true, reason: automation?.text ?? '' };
  }

  hasActiveSolarOutput(daylight) {
    const kind = 'solar_panel';
    if (!machineUnlocked(kind, this.stage)) return false;
    const bonus = this.world.getExpeditionPerks?.()?.generator?.[kind] ?? 0;
    return this.buildings.some(building => building.kind === kind &&
      generatorOutput(projectMachineDefinition(building, STRUCTURES[kind]), daylight, bonus) > 0);
  }

  sampleGrid(daylight, capture = this.world.gridPriorityEnabled?.() === true) {
    const loads = capture ? [] : null;
    const raw = computePower(this.buildings, daylight, this.stage, this.world.getExpeditionPerks?.(),
      capture ? (building, kw) => loads.push({ building, kw }) : null);
    return { raw, loads };
  }

  allocateGrid(available, loads) {
    return this.world.allocateGridPriority?.(available, loads) ?? available;
  }

  update(dt, elapsed, camera) {
    // --- placement ghost
    if (this.placing) {
      const def = STRUCTURES[this.placing.kind];
      camera.getWorldDirection(this._forward);
      let fx = this._forward.x;
      let fz = this._forward.z;
      const len = Math.hypot(fx, fz);
      if (len > 0.001) {
        fx /= len;
        fz /= len;
      } else {
        fx = 0;
        fz = -1;
      }
      let x = camera.position.x + fx * PLACE_DISTANCE;
      let z = camera.position.z + fz * PLACE_DISTANCE;
      const radial = Math.hypot(x, z);
      if (radial > WORLD_LIMIT) {
        const k = WORLD_LIMIT / radial;
        x *= k;
        z *= k;
      }
      const y = this.terrain.getHeightAt(x, z);
      const check = this._validate(this.placing.kind, x, z, camera);
      this._valid = check.valid;
      this._reason = check.reason;
      this._x = x;
      this._z = z;
      this.placing.valid = check.valid;
      this.placing.reason = check.reason;

      const ghost = this.placing.ghost;
      ghost.position.set(x, y, z);
      ghost.rotation.y = this.placing.rotY;
      const ghostMaterial = this._ghostMaterial(ghost);
      if (ghostMaterial) {
        ghostMaterial.color.setHex(check.valid ? 0x3dff8a : 0xff4d4d);
        ghostMaterial.opacity = this.world.reducePlacementMotion?.() ? 0.38 : 0.38 + 0.1 * Math.sin(elapsed * 6);
      }

      const ghostKey = `${check.valid ? 1 : 0}|${check.reason}|${this.placing.kind}`;
      if (ghostKey !== this._lastGhostKey) {
        this._lastGhostKey = ghostKey;
        this.bus.emit('build:ghost', {
          valid: check.valid,
          reason: check.reason,
          kind: this.placing.kind,
          name: def.name,
        });
      }
    }

    // --- power grid & machine animation
    const daylight = this.world.getDaylight ? this.world.getDaylight() : 1;
    let power = this.roomPower?.();
    if (power == null) {
      const { raw, loads } = this.sampleGrid(daylight);
      // The reserve commits once. Priority allocation only reads that step's offer.
      const available = this.world.applyGridReserve?.(raw,dt) ?? raw;
      power = this.allocateGrid(available, loads);
    }
    this.power = power;
    const dispatch = hasPriorityAllocation(power);
    const ctx = { daylight, speed: power.low ? Math.max(0, power.factor) : 1 };

    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      const unlocked = machineUnlocked(building.kind, this.stage);
      const speed = dispatch ? factorForLoad(power,building) : ctx.speed;
      building.api.update(dt, elapsed, { ...ctx, unlocked, speed: unlocked ? speed : 0 });
    }

    this._powerTimer += dt;
    if (this._powerTimer >= 0.25) {
      this._powerTimer = 0;
      this.reportedDaylight = daylight;
      this.bus.emit('power:change', power);
    }
  }

  _ghostMaterial(ghost) {
    // Every ghost mesh shares one material instance.
    const first = ghost.children[0];
    return first ? first.material : null;
  }

  confirm() {
    if (!this.placing) return false;
    const kind = this.placing.kind;
    const def = STRUCTURES[kind];
    const cost = STRUCTURE_COSTS[kind];
    if (this.lockReason(kind)) return false;
    if (!this._valid || this.world.isSubmerged?.(this._x, this._z)) {
      this.bus.emit('audio:denied');
      this.bus.emit('toast', this._reason || 'Cannot build here');
      return false;
    }
    const automation = this.world.automationPlacement?.(kind, this._x, this._z);
    if (automation && !automation.ok) {
      this.bus.emit('audio:denied');
      this.bus.emit('toast', automation.text);
      return false;
    }
    if (!this.inventory.pay(cost)) {
      this.bus.emit('audio:denied');
      this.bus.emit('toast', 'Not enough materials');
      return false;
    }

    const x = this._x;
    const z = this._z;
    const rotY = this.placing.rotY;
    const y = this.terrain.getHeightAt(x, z);
    this.placeAt(kind, x, z, rotY, automation);
    this.particles.burst(x, y + 1.0, z, '#ffd9a8', 20, 2.2, 0.6, 2.4, 1.0);
    this.bus.emit('audio:build');
    this.bus.emit('toast', `Built ${def.name}`);
    this.cancelPlacement();
    return true;
  }

  /** Add a structure to the world (used by placement and by save loading). */
  placeAt(kind, x, z, rotY = 0, automation = null, restoredRetrofit = null) {
    const def = STRUCTURES[kind];
    if (!Object.hasOwn(STRUCTURES, kind)) return null;
    const y = this.terrain.getHeightAt(x, z);
    const api = createStructure(kind, this.particles, this._structureKits);
    api.group.position.set(x, y, z);
    api.group.rotation.y = rotY;
    this.scene.add(api.group);

    const building = {
      id: this.nextId++,
      kind,
      x,
      y,
      z,
      rotY,
      retrofit: drillRetrofitMode(kind,restoredRetrofit),
      radius: def.radius,
      blockRadius: def.blockRadius,
      group: api.group,
      api,
    };
    api.group.traverse((obj) => {
      obj.userData.buildingId = building.id;
    });

    this.buildings.push(building);
    this.byId.set(building.id, building);
    this._groups.push(api.group);
    if (automation) this.world.automationPlaced?.(building, automation.vein);
    this.bus.emit('build:changed', { count: this.buildings.length });
    return building;
  }

  remove(building, opts = {}) {
    if (!building) return false;
    const index = this.buildings.indexOf(building);
    if (index < 0) return false;
    const refund = opts.refund !== false;
    if (refund && drillRetrofitMode(building.kind,building.retrofit)) {
      if (!opts.silent) {
        this.bus.emit('audio:denied');
        this.bus.emit('toast', 'Remove the Mk II retrofit before dismantling this drill.');
      }
      return false;
    }
    const def = STRUCTURES[building.kind];
    if (refund) {
      const guard = this.world.structureRemovalGuard?.(building) ?? this.world.automationRemoval?.(building);
      if (guard && !guard.ok) {
        if (!opts.silent) { this.bus.emit('audio:denied'); this.bus.emit('toast', guard.text); }
        return false;
      }
    }
    const cost = refund ? STRUCTURE_COSTS[building.kind] : null;
    if (cost) {
      const result = this.inventory.exchange({ credit: cost });
      if (!result.ok) {
        if (!opts.silent) {
          this.bus.emit('audio:denied');
          const item = ITEMS[result.item]?.name;
          const shortfall = item && result.reason === 'output_full' && this.world.detailedRefundAdvice?.()
            ? cost[result.item] - this.inventory.capacityFor(result.item) : 0;
          const advice = shortfall > 0 ? `Make room for ${item}: free ${shortfall} ${shortfall === 1 ? 'unit' : 'units'}.`
            : item ? `Make room for ${item} before dismantling.` : 'Unable to return materials. Structure kept.';
          if (shortfall > 0 && this.world.showRefundCapacityWarning) this.world.showRefundCapacityWarning(advice);
          else this.bus.emit('toast', advice);
        }
        return false;
      }
    }

    this.scene.remove(building.group);
    building.api.dispose();
    this.buildings.splice(index, 1);
    this.byId.delete(building.id);
    this.world.automationRemoved?.(building);
    const gi = this._groups.indexOf(building.group);
    if (gi >= 0) this._groups.splice(gi, 1);

    this.particles.burst(building.x, building.y + 0.9, building.z, '#d8d0c2', 16, 2.0, 0.55, 2.4, 0.9);
    this.bus.emit('audio:deconstruct');
    if (opts.silent !== true) {
      this.bus.emit('toast', `Removed ${def.name}${refund ? ' (materials refunded)' : ''}`);
    }
    this.bus.emit('build:changed', { count: this.buildings.length });
    return true;
  }

  clearAll() {
    for (let i = this.buildings.length - 1; i >= 0; i--) {
      this.remove(this.buildings[i], { refund: false, silent: true });
    }
    this.cancelPlacement();
  }

  /** Raycast against all built structures within reach. */
  pick(origin, direction, reach, raycaster) {
    if (this._groups.length === 0) return null;
    raycaster.set(origin, direction);
    raycaster.far = reach + 2;
    const hits = raycaster.intersectObjects(this._groups, true);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      if (hit.distance > reach) break;
      let obj = hit.object;
      while (obj && obj.userData.buildingId === undefined) obj = obj.parent;
      if (!obj) continue;
      const building = this.byId.get(obj.userData.buildingId);
      if (building) return { building, point: hit.point, distance: hit.distance };
    }
    return null;
  }

  serialize() {
    return this.buildings.map((b) => ({
      kind: b.kind,
      x: Math.round(b.x * 100) / 100,
      z: Math.round(b.z * 100) / 100,
      rotY: Math.round(b.rotY * 1000) / 1000,
      ...(drillRetrofitMode(b.kind,b.retrofit) ? {retrofit:b.retrofit} : {}),
    }));
  }

  restore(saved) {
    this.reportedDaylight = null;
    this.clearAll();
    if (!Array.isArray(saved)) return;
    const allowRetrofits = !retrofitResearchLock(this.stage,this.world.hasRetrofitResearch?.());
    const anchor = (x,z) => `${Math.round(x*100)},${Math.round(z*100)}`;
    const anchorCounts = new Map();
    if (allowRetrofits) for (const row of saved) {
      if (!row || !Object.hasOwn(STRUCTURES,row.kind)) continue;
      const x=Number(row.x), z=Number(row.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const key=anchor(x,z);
      anchorCounts.set(key,(anchorCounts.get(key)??0)+1);
    }
    for (const entry of saved) {
      if (!entry || !Object.hasOwn(STRUCTURES, entry.kind)) continue;
      const x = Number(entry.x);
      const z = Number(entry.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const retrofit = allowRetrofits && Math.hypot(x,z)<=WORLD_LIMIT && anchorCounts.get(anchor(x,z))===1 ? entry.retrofit : null;
      this.placeAt(entry.kind, x, z, Number(entry.rotY) || 0, null, retrofit);
    }
  }
}
