import { POD } from '../world/LandingPod.js';
import { BALANCE, clamp01 } from '../gameplay/TerraformBalance.js';
import { oxygenRefillUnits, tankCapacity, tankTier } from './OxygenEquipment.js';
import { Hunger } from './Hunger.js';

const S = BALANCE.survival;
const SAFE_RADIUS = POD.padRadius + S.safePadding;
const REPORT_EVERY = 0.1;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Survival model: oxygen drops outside the landing-pod safe zone and refills
 * inside it. Hydration drains slowly. When oxygen or water hits zero, health
 * drops and the player is sent back to the pod.
 */
export class Stats {
  constructor(bus, world = {}) {
    this.bus = bus;
    this.world = world;
    this.priority = 15;
    this.hunger = new Hunger();

    this.oxygenTankTier = 0;
    this.oxygen = S.vitalsMax;
    this.hydration = S.vitalsMax;
    this.health = S.vitalsMax;
    this.healthRecovering = false;

    this.enabled = true;
    this.inSafeZone = true;
    this.inPod = false;
    this._emitTimer = 0;
    this._low = false;
    this._deathEmitted = false;
  }

  update(dt, elapsed, camera) {
    if (!this.enabled) return;
    const x = camera.position.x;
    const z = camera.position.z;
    const inPod = Math.hypot(x, z) <= SAFE_RADIUS;
    this.inPod = inPod;
    this.inSafeZone = inPod || (this.world.isOxygenOutpostNear?.(x, z) ?? false) || (this.world.isHabitatSafe?.(camera.position) ?? false);
    const stage = this.world.getStage?.() ?? 0;
    const perks = this.world.getExpeditionPerks?.();
    const oxygenUse = (S.phaseOxygenUse[stage] ?? 1) * (1 - clamp01(perks?.oxygen ?? 0));
    const ecologyFactor = clamp01(this.world.getEcologyOxygenUseFactor?.(x, z) ?? 1);
    const darkness = 1 - clamp01(this.world.getDaylight?.() ?? 1);

    // Oxygen
    if (this.inSafeZone || oxygenUse === 0) this.oxygen = Math.min(this.oxygenCapacity, this.oxygen + S.oxygenRefill * dt);
    else this.oxygen = Math.max(0, this.oxygen - (S.oxygenOutside + S.oxygenNightExtra * darkness) * oxygenUse * ecologyFactor * dt);

    // Hydration
    // The pod can always get a stranded player back on their feet.
    if (inPod && this.hydration < S.waterRecoveryBelow) {
      this.hydration = Math.min(S.waterRecoveryBelow, this.hydration + S.podWaterRefill * dt);
    } else if (!inPod) this.hydration = Math.max(0, this.hydration - S.waterDrain * dt);

    // Health
    const oxygenDamage = this.oxygen <= 0 ? S.oxygenEmptyDamage : 0;
    const hydrationDamage = this.hydration <= 0 ? S.waterEmptyDamage : 0;
    const damage = oxygenDamage + hydrationDamage;
    const hungerDamage = this.hunger.tick(dt, inPod);
    const healthBefore = this.health;
    if (damage > 0 || hungerDamage > 0) this.health = Math.max(0, this.health - damage * dt - hungerDamage);
    else if (this.oxygen > S.regenerateAbove.oxygen && this.hydration > S.regenerateAbove.hydration) {
      this.health = Math.min(S.vitalsMax, this.health + S.healthRegen * (1 + (perks?.health ?? 0)) * dt);
    }

    this.healthRecovering = this.health > healthBefore && this.health < S.vitalsMax;

    if (this.health <= 0 && !this._deathEmitted) {
      this._deathEmitted = true;
      this.bus.emit('stats:died', {
        depleted: [dt > 0 && oxygenDamage > 0 && 'oxygen', dt > 0 && hydrationDamage > 0 && 'hydration',
          hungerDamage > 0 && 'food'].filter(Boolean),
      });
    }
    if (this.health > 0) this._deathEmitted = false;

    const low = this.oxygen < S.warningBelow.oxygen || this.health < S.warningBelow.health;
    if (low !== this._low) {
      this._low = low;
      this.bus.emit('stats:low', low);
    }

    this._emitTimer += dt;
    if (this._emitTimer >= REPORT_EVERY) {
      this._emitTimer = 0;
      this.bus.emit('stats:change', this.getSnapshot());
    }
  }

  get oxygenCapacity() { return tankCapacity(S.vitalsMax, this.oxygenTankTier); }

  getSnapshot() {
    return {
      oxygen: this.oxygen,
      oxygenCapacity: this.oxygenCapacity,
      oxygenTankTier: this.oxygenTankTier,
      hydration: this.hydration,
      health: this.health,
      healthRecovering: this.healthRecovering && this.health < S.vitalsMax,
      inSafeZone: this.inSafeZone,
      podHydrationRefilling: this.inPod && this.hydration < S.waterRecoveryBelow,
      ...(this.hunger.active ? {hunger:this.hunger.snapshot()} : {}),
    };
  }

  // Suit capsules restore a percentage of the tank, matching their item label.
  addOxygen(percent) {
    this.oxygen = clamp(this.oxygen + oxygenRefillUnits(this.oxygenCapacity, percent), 0, this.oxygenCapacity);
    this.bus.emit('stats:change', this.getSnapshot());
  }

  addHydration(amount) {
    this.hydration = clamp(this.hydration + amount, 0, S.vitalsMax);
    this.bus.emit('stats:change', this.getSnapshot());
  }

  addHealth(amount) {
    if (!Number.isFinite(amount) || amount <= 0 || this.health <= 0 || this.health >= S.vitalsMax) return false;
    this.health = Math.min(S.vitalsMax, this.health + amount);
    this.bus.emit('stats:change', this.getSnapshot());
    return true;
  }

  setHungerMode(mode) {
    if (!this.hunger.setMode(mode)) return false;
    this.bus.emit('stats:change', this.getSnapshot());
    return true;
  }

  eatRation(amount) {
    if (this.health <= 0) return false;
    const nourished = this.hunger.eat();
    const healed = this.addHealth(amount);
    if (nourished && !healed) this.bus.emit('stats:change', this.getSnapshot());
    return nourished || healed;
  }

  revive() {
    this.hunger.revive();
    this.oxygen = S.revive.oxygen;
    this.hydration = Math.max(this.hydration, S.revive.hydrationFloor);
    this.health = S.revive.health;
    this.healthRecovering = false;
    this._deathEmitted = false;
    this.bus.emit('stats:change', this.getSnapshot());
  }

  reset() {
    this.hunger.reset();
    this.inPod = false;
    this.oxygenTankTier = 0;
    this.oxygen = S.vitalsMax;
    this.hydration = S.vitalsMax;
    this.health = S.vitalsMax;
    this.healthRecovering = false;
    this._deathEmitted = false;
    this.bus.emit('stats:change', this.getSnapshot());
  }

  serialize() {
    const hunger=this.hunger.serialize();
    return { oxygen: this.oxygen, hydration: this.hydration, health: this.health,
      ...(this.oxygenTankTier ? { oxygenTankTier: this.oxygenTankTier } : {}), ...(hunger ? {hunger} : {}) };
  }

  restore(data) {
    if (!data) return;
    this.hunger.restore(data.hunger);
    this.inPod = false;
    this.oxygenTankTier = tankTier(data.oxygenTankTier);
    this.oxygen = clamp(Number(data.oxygen) || 0, 0, this.oxygenCapacity);
    this.hydration = clamp(Number(data.hydration) || 0, 0, S.vitalsMax);
    this.health = clamp(Number(data.health) || 0, 0.01, S.vitalsMax);
    this.healthRecovering = false;
    this._deathEmitted = false;
    this.bus.emit('stats:change', this.getSnapshot());
  }
}
