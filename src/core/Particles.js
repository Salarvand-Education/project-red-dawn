import * as THREE from 'three';

/**
 * Pooled particle sparks/dust. One Points draw call, fixed buffers, no
 * allocations while playing. Dead particles are parked far below the world.
 */
const HIDDEN_Y = -999;

export class ParticlePool {
  constructor(scene, max = 260) {
    this.max = max;
    this.cursor = 0;
    this.alive = 0;
    this._colorsDirty = false;
    this.priority = 8;

    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.particles = [];
    for (let i = 0; i < max; i++) {
      this.positions[i * 3 + 1] = HIDDEN_Y;
      this.particles.push({ life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, gravity: 0 });
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
    geometry.attributes.color.setUsage(THREE.DynamicDrawUsage);

    const material = new THREE.PointsMaterial({
      name: 'ParticlePool',
      size: 0.13,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: true,
    });

    this.points = new THREE.Points(geometry, material);
    this.points.name = 'ParticlePool';
    this.points.frustumCulled = false;
    // Warm the same shader on the first render, then stop submitting the
    // off-world points until a game update publishes a burst.
    this.points.onAfterRender = () => {
      this.points.onAfterRender = () => {};
      if (this.alive <= 0) this.points.visible = false;
    };
    scene.add(this.points);

    this._color = new THREE.Color();
  }

  /** Spawn a burst of particles. color accepts a hex string or number. */
  burst(x, y, z, color, count = 8, speed = 2, life = 0.5, gravity = 3, spread = 0.25) {
    this._color.set(color);
    const r = this._color.r;
    const g = this._color.g;
    const b = this._color.b;
    const pos = this.positions;
    const col = this.colors;

    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const p = this.particles[i];
      const theta = Math.random() * Math.PI * 2;
      const up = Math.random();
      p.vx = Math.cos(theta) * speed * (0.35 + Math.random() * 0.75);
      p.vz = Math.sin(theta) * speed * (0.35 + Math.random() * 0.75);
      p.vy = speed * (0.25 + up * 0.95);
      p.gravity = gravity;
      p.maxLife = life * (0.7 + Math.random() * 0.6);
      p.life = p.maxLife;

      const j = i * 3;
      pos[j] = x + (Math.random() - 0.5) * spread;
      pos[j + 1] = y + (Math.random() - 0.5) * spread;
      pos[j + 2] = z + (Math.random() - 0.5) * spread;
      const shade = 0.75 + Math.random() * 0.45;
      col[j] = Math.min(1, r * shade);
      col[j + 1] = Math.min(1, g * shade);
      col[j + 2] = Math.min(1, b * shade);
    }
    this.alive = Math.min(this.max, this.alive + count);
    if (count > 0) this._colorsDirty = true;
  }

  update(dt) {
    if (this.alive <= 0) return;
    const pos = this.positions;
    const list = this.particles;
    let alive = 0;

    for (let i = 0; i < this.max; i++) {
      const p = list[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      const j = i * 3;
      if (p.life <= 0) {
        pos[j + 1] = HIDDEN_Y;
        continue;
      }
      alive++;
      p.vy -= p.gravity * dt;
      pos[j] += p.vx * dt;
      pos[j + 1] += p.vy * dt;
      pos[j + 2] += p.vz * dt;
    }

    this.alive = alive;
    this.points.visible = alive > 0;
    this.points.geometry.attributes.position.needsUpdate = true;
    if (this._colorsDirty) {
      this.points.geometry.attributes.color.needsUpdate = true;
      this._colorsDirty = false;
    }
  }
}
