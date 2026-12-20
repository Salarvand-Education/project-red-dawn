import * as THREE from 'three';
import { RESOURCE_TYPES } from './Resources.js';
import { STRUCTURES, describeStructure } from './Machines.js';

import { BALANCE } from './TerraformBalance.js';
import { DRILL_RETROFITS, drillRetrofitMode, projectMachineDefinition, RETROFIT_BENCH } from './MachineRetrofits.js';
const { reach: RESOURCE_REACH, buildReach: BUILDING_REACH, interval: MINE_INTERVAL } = BALANCE.mining;

/**
 * Main interaction coordinator: raycast targeting (machines first, then
 * resource nodes), hold-to-mine with beam and particles, prompts, crafting
 * station use, deconstruction and placement status text.
 */
export class Interaction {
  constructor(deps) {
    this.bus = deps.bus;
    this.camera = deps.camera;
    this.input = deps.input;
    this.resources = deps.resources;
    this.buildSystem = deps.buildSystem;
    this.inventory = deps.inventory;
    this.particles = deps.particles;
    this.hud = deps.hud;
    this.scene = deps.scene;
    this.waterSupply = deps.waterSupply;
    this.priority = 48;
    this.enabled = true;

    this._raycaster = new THREE.Raycaster();
    this._dir = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
    this._hit = new THREE.Vector3();
    this._beamDir = new THREE.Vector3();
    this._yAxis = new THREE.Vector3(0, 1, 0);

    this.target = null;
    this._targetKey = '';

    this._miningNode = null;
    this._mining = false;

    this._modeName = null;
    this._ghostValid = false;
    this._ghostReason = '';

    this._buildBeam();

    this.bus.on('build:modechange', (payload) => {
      if (payload.active) {
        this._modeName = payload.name;
        this._ghostValid = false;
        this._ghostReason = '';
        this._stopMining();
        this._updatePlacementPrompt();
      } else {
        this._modeName = null;
        this.hud.setPrompt(null);
        this.hud.setTargetState(null);
      }
    });

    this.bus.on('build:ghost', (payload) => {
      this._ghostValid = payload.valid;
      this._ghostReason = payload.reason;
      this._updatePlacementPrompt();
    });
  }

  _buildBeam() {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xffb15c,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xfff2d6,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.beam = new THREE.Group();
    this.beam.name = 'MiningBeam';
    this.beamOuter = new THREE.Mesh(geo, outerMat);
    this.beamInner = new THREE.Mesh(geo, innerMat);
    this.beamOuter.frustumCulled = false;
    this.beamInner.frustumCulled = false;
    this.beam.add(this.beamOuter, this.beamInner);
    this.beam.visible = false;
    this.scene.add(this.beam);
  }

  _updatePlacementPrompt() {
    if (!this._modeName) return;
    const validText = this._ghostValid
      ? `<span class="prompt-ok">${this._ghostReason || 'Valid spot'}</span>`
      : `<span class="prompt-bad">${this._ghostReason}</span>`;
    let html;
    if (this.input.touchUI) {
      html = `<span class="prompt-title">Place ${this._modeName}</span> ${validText}`;
    } else {
      html = `<kbd>Click</kbd><kbd>E</kbd> Place ${this._modeName} · <kbd>R</kbd> Rotate · <kbd>B</kbd> Cancel ${validText}`;
    }
    this.hud.setPrompt(html);
    this.hud.setTargetState('build');
  }

  _setTarget(target, payload) {
    this.target = target;
    const kind = payload ? payload.kind : null;
    const key = payload ? `${kind}|${payload.id || ''}` : '';
    if (key !== this._targetKey) {
      this._targetKey = key;
      this.bus.emit('target:change', payload || { kind: null });
    }
    this.hud.setTargetState(kind === 'resource' ? 'resource' : kind);
  }

  _startMining(node) {
    this._miningNode = node;
    this._mining = true;
    this.beam.visible = true;
    this.bus.emit('audio:mining', { active: true, type: node.type });
  }

  _stopMining() {
    if (!this._mining) {
      this.beam.visible = false;
      return;
    }
    this._mining = false;
    this._miningNode = null;
    this.beam.visible = false;
    this.bus.emit('audio:mining', { active: false });
  }

  _updateBeam(camera, point, elapsed) {
    camera.getWorldDirection(this._dir);
    this._right.setFromMatrixColumn(camera.matrixWorld, 0);
    this._up.setFromMatrixColumn(camera.matrixWorld, 1);
    this._muzzle
      .copy(camera.position)
      .addScaledVector(this._right, 0.3)
      .addScaledVector(this._up, -0.24)
      .addScaledVector(this._dir, 0.65);

    this._beamDir.subVectors(point, this._muzzle);
    const length = Math.max(0.05, this._beamDir.length());
    this._beamDir.normalize();
    this.beam.quaternion.setFromUnitVectors(this._yAxis, this._beamDir);
    this.beam.position.copy(this._muzzle).addScaledVector(this._beamDir, length * 0.5);
    const flicker = 1 + Math.sin(elapsed * 46) * 0.22;
    this.beamOuter.scale.set(0.055 * flicker, length, 0.055 * flicker);
    this.beamInner.scale.set(0.022, length, 0.022);
  }

  update(dt, elapsed, camera) {
    if (!this.enabled) return;
    const pressedInteract = this.input.consume('interact');
    const pressedDeconstruct = this.input.consume('deconstruct');
    this.input.consume('rotate');

    // ---- placement mode owns the prompt and the interact button
    if (this.buildSystem.isPlacing) {
      this._stopMining();
      this._setTarget(null, null);
      return;
    }

    const authored = this.authoredRuin?.target();
    const ruin = authored ?? this.surveyWreck?.target();
    if (ruin) {
      this._stopMining();
      this._setTarget(ruin, { kind: 'station', id: ruin.id, name: ruin.name });
      this.hud.setPrompt(ruin.read || this.input.touchUI ? ruin.label : `<kbd>E</kbd> ${ruin.label}`);
      if (pressedInteract) (authored ? this.authoredRuin : this.surveyWreck).claim(ruin.id);
      return;
    }

    // ---- raycast: resource + building
    camera.getWorldDirection(this._dir);
    const origin = camera.position;
    const resourceHit = this.resources.pick(origin, this._dir, RESOURCE_REACH);
    const buildingHit = this.buildSystem.pick(origin, this._dir, BUILDING_REACH, this._raycaster);

    const buildingWins = buildingHit && (!resourceHit || buildingHit.distance < resourceHit.distance + 0.6);

    if (buildingWins) {
      const b = buildingHit.building;
      const def = STRUCTURES[b.kind];
      const isStation = (b.kind === 'crafting_station' || b.kind === 'restoration_hub') && !this.buildSystem.lockReason(b.kind);
      this._stopMining();
      this._setTarget(b, { kind: isStation ? 'station' : 'building', id: b.id, name: def.name });

      const info = describeStructure(b.kind);
      const water = this.waterSupply?.inspect(b);
      if (water) {
        const status = water.bottles === water.capacity ? 'Buffer full' : water.running
          ? `Next bottle ${water.percent}% · Grid ${water.power}%` : 'Collection paused · No operating power';
        const keys = this.input.touchUI ? 'Tap Interact to draw' : '<kbd>E</kbd> Draw water · <kbd>F</kbd> Dismantle';
        this.hud.setPrompt(`<span class="prompt-title">${def.name} · Water ${water.bottles}/${water.capacity}</span> <span class="prompt-sub">${status} · ${keys}</span>`);
        if (pressedDeconstruct) this.buildSystem.remove(b,{refund:true});
        else if (pressedInteract) {
          const result = this.waterSupply.draw(b);
          if (result.ok) {
            this.bus.emit('audio:use');
            this.bus.emit('toast', 'Collected one Water Bottle.');
          } else {
            this.bus.emit('toast', result.reason === 'output_full' ? 'Make room for Water Bottle before drawing.' : 'No bottled water stored yet.');
          }
        }
      } else if (this.buildSystem.world.isAutomationStructure?.(b.kind)) {
        this.hud.setPrompt(this.input.touchUI
          ? `<span class="prompt-title">${def.name}</span> <span class="prompt-sub">Open storage</span>`
          : `<kbd>E</kbd> Inspect ${def.name} · <kbd>F</kbd> Deconstruct`);
        if (pressedDeconstruct) this.buildSystem.remove(b, { refund: true });
        else if (pressedInteract) this.bus.emit('ui:automationrequest', b);
      } else if (b.kind === 'drill_t1') {
        const mode = drillRetrofitMode(b.kind,b.retrofit);
        const machine = projectMachineDefinition(b,def);
        const name = mode ? DRILL_RETROFITS[mode].label : def.name;
        const interact = this.input.touchUI ? 'Tap Interact for retrofit' : '<kbd>E</kbd> Retrofit';
        const dismantle = mode ? 'Remove kit first' : this.input.touchUI ? 'Remove to dismantle' : '<kbd>F</kbd> Dismantle';
        this.hud.setPrompt(`<span class="prompt-title${mode ? '' : ' prompt-machine'}">${name}</span> <span class="prompt-sub">${machine.powerUse} kW · ${machine.outputs.pressure.toFixed(3)} nPa/s raw · ${interact} · ${dismantle}</span>`);
        if (pressedDeconstruct) this.buildSystem.remove(b, {refund:true});
        else if (pressedInteract) this.bus.emit('ui:retrofitrequest',b);
      } else if (b.kind === RETROFIT_BENCH.kind) {
        const dismantle = this.input.touchUI ? 'Remove to dismantle' : '<kbd>F</kbd> Dismantle';
        this.hud.setPrompt(`<span class="prompt-title">${def.name}</span> <span class="prompt-sub">Aim at a drill within 8 m of this bench · ${dismantle}</span>`);
        if (pressedDeconstruct) this.buildSystem.remove(b,{refund:true});
      } else if (isStation) {
        const prompt = this.input.touchUI
          ? `<span class="prompt-title">${def.name}</span> <span class="prompt-sub">${info}</span>`
          : `<kbd>E</kbd> Use ${def.name} <span class="prompt-sub">${info}</span>`;
        this.hud.setPrompt(prompt);
        if (pressedInteract) this.bus.emit('ui:craftingrequest');
      } else {
        const prompt = this.input.touchUI
          ? `<span class="prompt-title${b.kind === 'wind_turbine' ? ' prompt-machine prompt-wind-output' : b.kind === 'vegetube_t1' ? ' prompt-machine' : ''}">${def.name}</span> <span class="prompt-sub">${info}</span>`
          : `<kbd>F</kbd> Deconstruct ${def.name} <span class="prompt-sub">${info}</span>`;
        this.hud.setPrompt(prompt);
        if (pressedDeconstruct) {
          this.buildSystem.remove(b, { refund: true });
          this._setTarget(null, null);
          this.hud.setPrompt(null);
        }
      }
      return;
    }

    if (resourceHit) {
      const node = resourceHit.node;
      const def = RESOURCE_TYPES[node.type];
      this._setTarget(node, { kind: 'resource', id: node.id, type: node.type, name: def.name });

      const action = this.input.touchUI ? 'Hold MINE' : 'Hold E / left mouse';
      this.hud.setPrompt(`<span class="prompt-title">${action} · ${def.name}</span> <span class="prompt-sub">${node.remaining} left</span><progress id="mine-progress" max="1" value="0" aria-label="Progress to next mined unit"></progress>`);

      const holding = this.input.isInteractHeld() || pressedInteract;
      const interval = MINE_INTERVAL / (1 + (this.buildSystem.world.getExpeditionPerks?.()?.mining ?? 0));
      if (holding && this.inventory.capacityFor(def.item) < 1) {
        this._stopMining();
        this.hud.setPrompt(`<span class="prompt-title">${def.name}</span> <span class="prompt-sub">Suit storage is full</span>`);
      } else if (holding) {
        if (this._miningNode !== node) this._startMining(node);
        // Progress belongs to the ore, not to the held input or the current target.
        node.mineProgress += dt / interval;
        while (node.mineProgress >= 1 && node.alive) {
          node.mineProgress -= 1;
          this._mineUnit(node, def, resourceHit.point, elapsed);
        }
      } else {
        this._stopMining();
      }
      this.hud.setMiningProgress?.(node.mineProgress);

      if (this._mining && node.alive) {
        this._updateBeam(camera, resourceHit.point, elapsed);
      } else {
        this.beam.visible = false;
      }
      return;
    }

    // ---- nothing targeted
    if (pressedDeconstruct) {
      // nothing to deconstruct
    }
    this._stopMining();
    this._setTarget(null, null);
    this.hud.setPrompt(null);
  }

  _mineUnit(node, def, point, elapsed) {
    if (this.inventory.capacityFor(def.item) < 1) return;
    const result = this.resources.mine(node, elapsed);
    if (!result.ok) return;
    this.inventory.add(def.item, 1);
    this.buildSystem.world.discoverAutomationVein?.(node);
    this.particles.burst(point.x, point.y, point.z, def.color, 11, 2.0, 0.45, 3.2, 0.3);
    this.bus.emit('audio:collect', { type: node.type });
    if (result.depleted) {
      this._stopMining();
      this.bus.emit('toast', `${def.name} node depleted`);
    }
  }
}
