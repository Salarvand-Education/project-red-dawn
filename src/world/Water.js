import * as THREE from 'three';

const WAVE_SEGMENTS = 36;
const WAVE_SIDE = WAVE_SEGMENTS + 1;

/**
 * Rising low-poly water plane for Stage 3. It starts hidden below the lowest
 * valley and rises into the basins as the terraform target grows.
 */
export class Water {
  constructor(scene, terrain) {
    this.terrain = terrain;
    this.priority = 46;
    this.target = 0;
    this.levelT = 0;

    // Find the lowest point of the terrain so the plane starts hidden.
    let minH = Infinity;
    for (let x = -84; x <= 84; x += 3) {
      for (let z = -84; z <= 84; z += 3) {
        if (x * x + z * z > 84 * 84) continue;
        const h = terrain.getHeightAt(x, z);
        if (h < minH) minH = h;
      }
    }
    this.minH = minH;
    this.lowLevel = minH - 0.25;
    this.highLevel = Math.max(this.lowLevel + 0.5, -0.7);

    const geometry = new THREE.PlaneGeometry(176, 176, WAVE_SEGMENTS, WAVE_SEGMENTS);
    geometry.rotateX(-Math.PI / 2);
    this.geometry = geometry;
    this.basePositions = new Float32Array(geometry.attributes.position.array);
    this.waveX = new Float64Array(WAVE_SIDE);
    this.waveZ = new Float64Array(WAVE_SIDE);

    const material = new THREE.MeshStandardMaterial({
      name: 'WaterMaterial',
      color: '#2f8fc4',
      transparent: true,
      opacity: 0.82,
      roughness: 0.16,
      metalness: 0.25,
      flatShading: true,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'Water';
    this.mesh.receiveShadow = false;
    this.mesh.castShadow = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 1;
    this.mesh.position.y = this.lowLevel;
    scene.add(this.mesh);
  }

  /** Rise target: 0 hidden .. 1 full (top at highLevel). */
  setTarget(value) {
    this.target = Math.min(1, Math.max(0, Number(value) || 0));
  }

  setLevelInstant(value) {
    this.target = Math.min(1, Math.max(0, Number(value) || 0));
    this.levelT = this.target;
    this.mesh.position.y = this.lowLevel + (this.highLevel - this.lowLevel) * this.levelT;
    this.mesh.visible = this.levelT > 0.01;
  }

  getLevel() {
    return this.mesh.position.y;
  }

  update(dt, elapsed, camera) {
    const diff = this.target - this.levelT;
    if (Math.abs(diff) > 0.0004) {
      // Slow rise so the water visibly climbs into the valleys.
      this.levelT += diff * (1 - Math.exp(-0.35 * dt));
      if (Math.abs(this.target - this.levelT) < 0.0008) this.levelT = this.target;
    }

    const visible = this.levelT > 0.01;
    this.mesh.visible = visible;
    if (!visible) return;

    this.mesh.position.y = this.lowLevel + (this.highLevel - this.lowLevel) * this.levelT;

    // Gentle low-poly waves: skip the vertex work when far from the camera.
    const dx = camera ? camera.position.x - this.mesh.position.x : 0;
    const dz = camera ? camera.position.z - this.mesh.position.z : 0;
    if (dx * dx + dz * dz > 240 * 240) return;

    const attr = this.geometry.attributes.position;
    const arr = attr.array;
    const base = this.basePositions;
    const amp = 0.05 + 0.09 * this.levelT;
    const waveX = this.waveX, waveZ = this.waveZ;
    // PlaneGeometry is a regular grid: the x wave is identical down each
    // column and the z wave is identical across each row.
    for (let i = 0; i < WAVE_SIDE; i++) {
      waveX[i] = Math.sin(base[i * 3] * 0.18 + elapsed * 1.1) * amp;
      waveZ[i] = Math.cos(base[i * WAVE_SIDE * 3 + 2] * 0.15 - elapsed * 0.8) * amp;
    }
    let i = 0;
    for (let row = 0; row < WAVE_SIDE; row++) for (let col = 0; col < WAVE_SIDE; col++, i += 3) {
      const x = base[i], z = base[i + 2];
      arr[i + 1] = waveX[col] + waveZ[row] + Math.sin((x + z) * 0.09 + elapsed * 0.6) * amp * 0.7;
    }
    attr.needsUpdate = true;
    // Flat shading derives the face normal from view-space derivatives.
    if (!this.mesh.material.flatShading) this.geometry.computeVertexNormals();
  }
}
