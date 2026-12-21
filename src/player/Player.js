import * as THREE from 'three';
import { POD } from '../world/LandingPod.js';
import { BALANCE } from '../gameplay/TerraformBalance.js';
import { CAMERA_DRAG_SENSITIVITY, CAMERA_REST_PITCH, clampCameraPitch } from '../world/CameraCollision.js';

const EYE_HEIGHT = 1.7;
const { walk: WALK_SPEED, sprint: SPRINT_SPEED } = BALANCE.player;
const GRAVITY = 24;
const JUMP_SPEED = 8.4;
const GROUND_ACCEL = 14;
const AIR_ACCEL = 4;
const BASE_FOV = 70;
const SPRINT_FOV = 76;
const WORLD_RADIUS = 86;
const JETPACK_THRUST = 34;
const JETPACK_MAX_RISE = 6.2;
const JETPACK_BURN = 0.3;
const JETPACK_REFILL = 0.5;
const JETPACK_USABLE_FUEL = 0.02;
// Warn about one second of remaining continuous thrust before cutoff.
const JETPACK_LOW_AIR_FUEL = JETPACK_USABLE_FUEL + JETPACK_BURN;

const MOUSE_SENSITIVITY = 0.0022;
const TOUCH_SENSITIVITY = 0.0066; // Radians per CSS pixel of touch drag.

/**
 * First-person controller: pointer/touch look, WASD + joystick movement,
 * sprint, jump, gravity, terrain following and pod wall collision.
 */
export class Player {
  constructor(camera, input, bus, world) {
    this.camera = camera;
    this.input = input;
    this.bus = bus;
    this.world = world;
    this.priority = 10;

    this.camera.rotation.order = 'YXZ';

    this.position = new THREE.Vector3(
      POD.spawn.x,
      world.getGroundHeightAt(POD.spawn.x, POD.spawn.z),
      POD.spawn.z
    );
    this.velocity = new THREE.Vector3();

    this.yaw = 0;
    this.pitch = CAMERA_REST_PITCH;
    this._cameraEyeValid = false;
    this.grounded = true;
    this.sprinting = false;

    // Set to false while the title camera or a pause owns the view.
    this.enabled = true;
    this.jetpackUnlocked = false;
    this.jetpackFuel = 1;
    this._fuelTimer = 0;
    this._fuelSent = 1;

    this.steadyCamera = false;
    this._bobPhase = 0;
    this._eyeBob = 0;
    this._stride = 0;
    this._move = { x: 0, y: 0 };
    this._look = { x: 0, y: 0 };

    this._syncCamera();
  }

  update(dt) {
    if (!this.enabled) return;
    this._updateLook();
    this._updateMovement(dt);
    this._updateCameraFeel(dt);
    this._syncCamera();
  }

  /** Teleport the player and face a direction (used by load and respawn). */
  setPose(pose) {
    if (typeof pose.x === 'number' && typeof pose.z === 'number') {
      this.position.x = pose.x;
      this.position.z = pose.z;
      this.position.y = Number.isFinite(pose.habitatY) ? pose.habitatY : this.world.getGroundHeightAt(pose.x, pose.z);
    }
    if (typeof pose.yaw === 'number') this.yaw = pose.yaw;
    if (typeof pose.pitch === 'number') this.pitch = clampCameraPitch(pose.pitch);
    this._cameraEyeValid = false;
    this.velocity.set(0, 0, 0);
    this.grounded = true;
    this._syncCamera();
  }

  respawn() {
    this.setPose({ x: POD.spawn.x, z: POD.spawn.z, yaw: 0, pitch: CAMERA_REST_PITCH });
    this.jetpackFuel = 1;
    this._emitFuel(0);
  }

  resetView() {
    this.input.consumeLook(this._look);
    this.pitch = CAMERA_REST_PITCH;
    this._syncCamera();
  }

  _updateLook() {
    const input = this.input;
    input.consumeLook(this._look);
    const sensitivity = input.touchUI ? TOUCH_SENSITIVITY
      : input.pointerLocked ? MOUSE_SENSITIVITY : CAMERA_DRAG_SENSITIVITY;
    if (Number.isFinite(this._look.x) && this._look.x !== 0) {
      const yaw = this.yaw - this._look.x * sensitivity;
      this.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    }
    this.pitch = clampCameraPitch(this.pitch - this._look.y * sensitivity);
  }

  _updateMovement(dt) {
    const input = this.input;
    const world = this.world;

    input.getMove(this._move);
    const mx = this._move.x;
    const my = this._move.y;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // forward = (-sin, -cos), right = (cos, -sin) on the XZ plane.
    const wishX = cos * mx - sin * my;
    const wishZ = -sin * mx - cos * my;

    this.sprinting = input.isSprinting() && my > 0.1;
    const targetSpeed = this.sprinting ? SPRINT_SPEED : WALK_SPEED;
    const targetVX = wishX * targetSpeed;
    const targetVZ = wishZ * targetSpeed;

    const accel = this.grounded ? GROUND_ACCEL : AIR_ACCEL;
    const blend = 1 - Math.exp(-accel * dt);
    this.velocity.x += (targetVX - this.velocity.x) * blend;
    this.velocity.z += (targetVZ - this.velocity.z) * blend;

    if (input.consume('jump') && this.grounded) {
      this.velocity.y = JUMP_SPEED;
      this.grounded = false;
      this.bus.emit('audio:jump');
    }

    const fuelBefore = this.jetpackFuel;
    // Jetpack upgrade: hold Space / JUMP while airborne to thrust upward.
    if (this.jetpackUnlocked && input.isJumpHeld() && !this.grounded && this.jetpackFuel > JETPACK_USABLE_FUEL) {
      this.velocity.y = Math.min(this.velocity.y + JETPACK_THRUST * dt, JETPACK_MAX_RISE);
      this.jetpackFuel = Math.max(0, this.jetpackFuel - JETPACK_BURN * dt);
      this.grounded = false;
    } else if (this.grounded) {
      this.jetpackFuel = Math.min(1, this.jetpackFuel + JETPACK_REFILL * dt);
    }
    this._emitFuel(dt, this.jetpackFuel > fuelBefore && this.jetpackFuel < 1);

    // A built loft creates a real depth column; preserve the old x/z
    // controller everywhere else, including all ordinary saves and rooms.
    if (world.usesHabitatHeight && (world.usesHabitatHeight(this.position.x,this.position.z) ||
        world.usesHabitatHeight(this.position.x+this.velocity.x*dt,this.position.z+this.velocity.z*dt))) {
      this._moveHabitatColumn(dt);
      return;
    }

    // Horizontal move, axis by axis, so the player slides along solid objects.
    const blocked = (fx, fz, x, z) => world.blocksMove?.(fx, fz, x, z) ?? world.isWallAt(x, z);
    let nx = this.position.x + this.velocity.x * dt;
    if (blocked(this.position.x, this.position.z, nx, this.position.z)) {
      nx = this.position.x;
      this.velocity.x = 0;
    }

    let nz = this.position.z + this.velocity.z * dt;
    if (blocked(nx, this.position.z, nx, nz)) {
      nz = this.position.z;
      this.velocity.z = 0;
    }

    // Circular world boundary.
    const radial = Math.hypot(nx, nz);
    if (radial > WORLD_RADIUS) {
      const scale = WORLD_RADIUS / radial;
      nx *= scale;
      nz *= scale;
    }

    const ground = world.getGroundHeightAt(nx, nz);

    if (this.grounded) {
      // Follow the terrain (and the pod ramp/floor) directly while grounded.
      this.position.y = ground;
      this.velocity.y = 0;
    } else {
      this.velocity.y -= GRAVITY * dt;
      this.position.y += this.velocity.y * dt;
      if (this.position.y <= ground) {
        const impact = -this.velocity.y;
        this.position.y = ground;
        this.velocity.y = 0;
        this.grounded = true;
        if (impact > 3) this.bus.emit('audio:land', { impact });
      }
    }

    this.position.x = nx;
    this.position.z = nz;
  }

  _moveHabitatColumn(dt) {
    const p=this.position,w=this.world,v=this.velocity;
    if (!this.grounded) v.y-=GRAVITY*dt;
    const steps=Math.max(1,Math.ceil(Math.max(Math.hypot(v.x,v.z),Math.abs(v.y))*dt/.038));
    const sub=dt/steps;
    for (let i=0;i<steps;i++) {
      const tryAxis=(x,z,axis)=>{
        if (x===p.x && z===p.z) return;
        const blocked=Math.hypot(x,z)>WORLD_RADIUS || w.blocksMove?.(p.x,p.z,x,z,p.y);
        if (blocked) { v[axis]=0; return; }
        if (this.grounded) {
          const floor=w.walkHabitat(x,z,p.y);
          if (!floor) {
            if (w.usesHabitatHeight(x,z) || !w.habitatAirClear(x,z,p.y)) { v[axis]=0; return; }
            this.grounded=false;
          } else if (!w.usesHabitatHeight(x,z) && p.y-floor.y>.31) this.grounded=false;
          else p.y=floor.y;
        } else if (!w.habitatAirClear(x,z,p.y)) { v[axis]=0; return; }
        p.x=x; p.z=z;
      };
      tryAxis(p.x+v.x*sub,p.z,'x');
      tryAxis(p.x,p.z+v.z*sub,'z');
      if (this.grounded) { v.y=0; continue; }
      const target=p.y+v.y*sub;
      if (v.y<=0) {
        const floor=w.landHabitat(p.x,p.z,p.y,target);
        if (floor!==null) {
          const impact=-v.y;
          p.y=floor; v.y=0; this.grounded=true;
          if (impact>3) this.bus.emit('audio:land',{impact});
          continue;
        }
      }
      if (w.habitatAirClear(p.x,p.z,target)) p.y=target;
      else v.y=0;
    }
  }

  _updateCameraFeel(dt) {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const moving = this.grounded && speed > 0.6;

    if (moving) {
      this._bobPhase += dt * (this.sprinting ? 12.5 : 9.0);
      this._stride += speed * dt;
      const strideLength = this.sprinting ? 2.6 : 2.05;
      if (this._stride >= strideLength) {
        this._stride -= strideLength;
        this.bus.emit('audio:footstep', { sprinting: this.sprinting });
      }
    } else {
      this._stride = Math.min(this._stride, 1.2);
    }

    if (this.steadyCamera) {
      this._eyeBob = 0;
      if (this.camera.fov !== BASE_FOV) {
        this.camera.fov = BASE_FOV;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    const bobTarget = moving ? Math.sin(this._bobPhase) * (this.sprinting ? 0.055 : 0.035) : 0;
    this._eyeBob += (bobTarget - this._eyeBob) * (1 - Math.exp(-14 * dt));

    const fovTarget = this.sprinting && speed > WALK_SPEED * 1.05 ? SPRINT_FOV : BASE_FOV;
    if (Math.abs(this.camera.fov - fovTarget) > 0.01) {
      this.camera.fov += (fovTarget - this.camera.fov) * (1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  _emitFuel(dt, recharging = false) {
    this._fuelTimer += dt;
    if (this._fuelTimer >= 0.1 || Math.abs(this.jetpackFuel - this._fuelSent) > 0.05) {
      this._fuelTimer = 0;
      this._fuelSent = this.jetpackFuel;
      const lowInFlight = !this.grounded && this.jetpackFuel <= JETPACK_LOW_AIR_FUEL;
      this.bus.emit('player:fuel', { fuel: this.jetpackFuel, unlocked: this.jetpackUnlocked, lowInFlight, recharging });
    }
  }

  _syncCamera() {
    const camera = this.camera, { x, y, z } = this.position;
    const eyeY = y + EYE_HEIGHT + this._eyeBob;
    if (this.world.resolveCamera) {
      // Keep the entire near plane outside geometry, not just the eye point.
      const tangent = Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
      const clearance = camera.near * Math.hypot(1, tangent, tangent * camera.aspect) + 0.035;
      this.world.resolveCamera(camera.position, x, eyeY, z, clearance, this._cameraEyeValid ? camera.position : null);
      this._cameraEyeValid = true;
    } else camera.position.set(x, eyeY, z);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
