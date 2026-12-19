import * as THREE from 'three';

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

    const segments = 36;
    const geometry = new THREE.PlaneGeometry(176, 176, segments, segments);
    geometry.rotateX(-Math.PI / 2);
    this.geometry = geometry;
    this.basePositions = new Float32Array(geometry.attributes.position.array);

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
    for (let i = 0; i < arr.length; i += 3) {
      const x = base[i];
      const z = base[i + 2];
      arr[i + 1] =
        Math.sin(x * 0.18 + elapsed * 1.1) * amp +
        Math.cos(z * 0.15 - elapsed * 0.8) * amp +
        Math.sin((x + z) * 0.09 + elapsed * 0.6) * amp * 0.7;
    }
    attr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
