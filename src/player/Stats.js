import { POD } from '../world/LandingPod.js';

const O2_DRAIN = 0.7; // per second outside the pod safe zone
const O2_REFILL = 20; // per second inside the pod safe zone
const WATER_DRAIN = 0.3;
const HEALTH_REGEN = 1.4;
const O2_EMPTY_DAMAGE = 4;
const WATER_EMPTY_DAMAGE = 2.2;
const SAFE_RADIUS = POD.padRadius + 1.2;
const SAVE_EVERY = 0.1;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Survival model: oxygen drops outside the landing-pod safe zone and refills
 * inside it. Hydration drains slowly. When oxygen or water hits zero, health
 * drops and the player is sent back to the pod.
 */
export class Stats {
  constructor(bus) {
    this.bus = bus;
    this.priority = 15;

    this.oxygen = 100;
    this.hydration = 100;
    this.health = 100;

    this.enabled = true;
    this.inSafeZone = true;
    this._emitTimer = 0;
    this._low = false;
    this._deathEmitted = false;
  }

  update(dt, elapsed, camera) {
    if (!this.enabled) return;
    const x = camera.position.x;
    const z = camera.position.z;
    this.inSafeZone = Math.hypot(x, z) <= SAFE_RADIUS;

    // Oxygen
    if (this.inSafeZone) this.oxygen = Math.min(100, this.oxygen + O2_REFILL * dt);
    else this.oxygen = Math.max(0, this.oxygen - O2_DRAIN * dt);

    // Hydration
    this.hydration = Math.max(0, this.hydration - WATER_DRAIN * dt);

    // Health
    let damage = 0;
    if (this.oxygen <= 0) damage += O2_EMPTY_DAMAGE;
    if (this.hydration <= 0) damage += WATER_EMPTY_DAMAGE;
    if (damage > 0) this.health = Math.max(0, this.health - damage * dt);
    else if (this.oxygen > 25 && this.hydration > 15) {
      this.health = Math.min(100, this.health + HEALTH_REGEN * dt);
    }

    if (this.health <= 0 && !this._deathEmitted) {
      this._deathEmitted = true;
      this.bus.emit('stats:died');
    }
    if (this.health > 0) this._deathEmitted = false;

    const low = this.oxygen < 25 || this.health < 30;
    if (low !== this._low) {
      this._low = low;
      this.bus.emit('stats:low', low);
    }

    this._emitTimer += dt;
    if (this._emitTimer >= SAVE_EVERY) {
      this._emitTimer = 0;
      this.bus.emit('stats:change', this.getSnapshot());
    }
  }

  getSnapshot() {
    return {
      oxygen: this.oxygen,
      hydration: this.hydration,
      health: this.health,
      inSafeZone: this.inSafeZone,
    };
  }

  addOxygen(amount) {
    this.oxygen = clamp(this.oxygen + amount, 0, 100);
    this.bus.emit('stats:change', this.getSnapshot());
  }

  addHydration(amount) {
    this.hydration = clamp(this.hydration + amount, 0, 100);
    this.bus.emit('stats:change', this.getSnapshot());
  }

  revive() {
    this.oxygen = 75;
    this.hydration = Math.max(this.hydration, 60);
    this.health = 75;
    this._deathEmitted = false;
    this.bus.emit('stats:change', this.getSnapshot());
  }

  reset() {
    this.oxygen = 100;
    this.hydration = 100;
    this.health = 100;
    this._deathEmitted = false;
    this.bus.emit('stats:change', this.getSnapshot());
  }

  serialize() {
    return { oxygen: this.oxygen, hydration: this.hydration, health: this.health };
  }

  restore(data) {
    if (!data) return;
    this.oxygen = clamp(Number(data.oxygen) || 0, 0, 100);
    this.hydration = clamp(Number(data.hydration) || 0, 0, 100);
    this.health = clamp(Number(data.health) || 0, 0.01, 100);
    this._deathEmitted = false;
    this.bus.emit('stats:change', this.getSnapshot());
  }
}
