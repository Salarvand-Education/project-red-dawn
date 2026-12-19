import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Shared pod dimensions. Player collision and ground sampling read these, so
 * the physics matches the visible ramp, floor and door frame.
 */
export const POD = {
  floorY: 0.45,
  padTop: 0.03,
  padRadius: 7.4,
  wallRadius: 3.8,
  wallInnerLimit: 3.5,
  wallOuterLimit: 4.42,
  doorHalfWidth: 0.86,
  rampHalfWidth: 1.0,
  rampStartZ: 4.35,
  rampEndZ: 7.25,
  spawn: { x: 0, z: 11.5 },
};

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Queue a transformed, non-indexed, UV-free geometry for per-material merging. */
function addPart(buckets, material, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1)
  );
  geometry.applyMatrix4(matrix);

  let plain = geometry;
  if (plain.index) {
    plain = geometry.toNonIndexed();
    geometry.dispose();
  }
  plain.deleteAttribute('uv'); // every pod material is untextured
  plain.morphAttributes = {};

  let list = buckets.get(material);
  if (!list) {
    list = [];
    buckets.set(material, list);
  }
  list.push(plain);
}

/** Queue a cylinder stretched between two world-space points. */
function addBeam(buckets, material, from, to, radius) {
  const direction = new THREE.Vector3().subVectors(to, from);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(radius * 0.85, radius, length, 6, 1);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );
  const midpoint = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  const matrix = new THREE.Matrix4().compose(midpoint, quaternion, new THREE.Vector3(1, 1, 1));
  geometry.applyMatrix4(matrix);

  let plain = geometry;
  if (plain.index) {
    plain = geometry.toNonIndexed();
    geometry.dispose();
  }
  plain.deleteAttribute('uv');
  plain.morphAttributes = {};

  let list = buckets.get(material);
  if (!list) {
    list = [];
    buckets.set(material, list);
  }
  list.push(plain);
}

/**
 * Low-poly landing pod built only from composed Three.js primitives. Static
 * parts are merged per material to keep the whole structure at about ten draw
 * calls. The door faces +Z; a ramp leads from the pad up to the floor.
 */
export class LandingPod {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'LandingPod';
    this.priority = 30;

    this._build();
  }

  // ------------------------------------------------------------ physics ---

  /** Walkable height at (x, z), combining terrain, pad, pod floor and ramp. */
  getFloorHeightAt(x, z, terrainY = 0) {
    let floor = terrainY;
    const r = Math.sqrt(x * x + z * z);

    if (r <= POD.padRadius) floor = Math.max(floor, POD.padTop);

    const innerEdge = POD.wallRadius - 0.12;
    if (r < innerEdge) {
      floor = Math.max(floor, POD.floorY);
    } else if (z > 0 && Math.abs(x) <= 0.92 && z <= POD.rampStartZ) {
      // Door threshold between the doorway and the top of the ramp.
      floor = Math.max(floor, POD.floorY);
    }

    if (
      Math.abs(x) <= POD.rampHalfWidth &&
      z >= POD.rampStartZ - 0.02 &&
      z <= POD.rampEndZ
    ) {
      const f = clamp01((z - POD.rampStartZ) / (POD.rampEndZ - POD.rampStartZ));
      floor = Math.max(floor, POD.floorY + (POD.padTop - POD.floorY) * f);
    }

    return floor;
  }

  /** True when (x, z) is inside the wall ring, except for the door corridor. */
  isWallAt(x, z) {
    const r = Math.sqrt(x * x + z * z);
    if (r <= POD.wallInnerLimit || r >= POD.wallOuterLimit) return false;
    const inDoorway = z > 0 && Math.abs(x) < POD.doorHalfWidth;
    return !inDoorway;
  }

  // ------------------------------------------------------------ visuals ---

  _build() {
    const buckets = new Map();
    const F = POD.floorY;
    const R = POD.wallRadius;

    const materials = {
      hull: new THREE.MeshStandardMaterial({
        name: 'PodHull',
        color: '#d8d0c2',
        roughness: 0.68,
        metalness: 0.18,
        flatShading: true,
      }),
      hullShade: new THREE.MeshStandardMaterial({
        name: 'PodHullShade',
        color: '#b9b0a0',
        roughness: 0.72,
        metalness: 0.16,
        flatShading: true,
      }),
      dark: new THREE.MeshStandardMaterial({
        name: 'PodDarkMetal',
        color: '#2a2c33',
        roughness: 0.55,
        metalness: 0.45,
        flatShading: true,
      }),
      accent: new THREE.MeshStandardMaterial({
        name: 'PodAccent',
        color: '#dc5628',
        roughness: 0.5,
        metalness: 0.25,
        flatShading: true,
      }),
      accentDim: new THREE.MeshStandardMaterial({
        name: 'PodPadStrip',
        color: '#3a2019',
        emissive: '#ff6a33',
        emissiveIntensity: 0.75,
        roughness: 0.7,
        metalness: 0.1,
        flatShading: true,
      }),
      interiorFloor: new THREE.MeshStandardMaterial({
        name: 'PodFloor',
        color: '#6a645f',
        roughness: 0.62,
        metalness: 0.3,
        flatShading: true,
      }),
      cyan: new THREE.MeshStandardMaterial({
        name: 'PodCyanGlow',
        color: '#0d1b1f',
        emissive: '#5ce6ff',
        emissiveIntensity: 2.3,
        roughness: 0.35,
        metalness: 0.1,
      }),
      warm: new THREE.MeshStandardMaterial({
        name: 'PodWarmGlow',
        color: '#2b2118',
        emissive: '#ffd9a6',
        emissiveIntensity: 2.0,
        roughness: 0.4,
        metalness: 0.1,
      }),
      screen: new THREE.MeshStandardMaterial({
        name: 'PodScreen',
        color: '#0a1a15',
        emissive: '#58ffcf',
        emissiveIntensity: 1.7,
        roughness: 0.35,
        metalness: 0.1,
      }),
      window: new THREE.MeshStandardMaterial({
        name: 'PodWindow',
        color: '#2a2622',
        emissive: '#ffd39a',
        emissiveIntensity: 1.5,
        roughness: 0.3,
        metalness: 0.1,
      }),
      beacon: new THREE.MeshStandardMaterial({
        name: 'PodBeacon',
        color: '#3a0d0d',
        emissive: '#ff4a3a',
        emissiveIntensity: 2.0,
        roughness: 0.4,
        metalness: 0.1,
      }),
    };

    this._materials = materials;

    // ---------------------------------------------------------- landing pad
    addPart(buckets, materials.dark, new THREE.CylinderGeometry(7.0, 7.3, 0.14, 12), 0, -0.04, 0);
    addPart(
      buckets,
      materials.accentDim,
      new THREE.RingGeometry(5.15, 5.32, 24, 1),
      0,
      POD.padTop + 0.008,
      0,
      -Math.PI / 2,
      0,
      0
    );
    addPart(
      buckets,
      materials.dark,
      new THREE.RingGeometry(6.3, 6.46, 24, 1),
      0,
      POD.padTop + 0.008,
      0,
      -Math.PI / 2,
      0,
      0
    );

    // ------------------------------------------------------- hull wall ring
    const panelWidth = 2 * R * Math.sin(Math.PI / 12) + 0.06;
    for (let k = 1; k < 12; k++) {
      const angle = (k * Math.PI) / 6;
      const sa = Math.sin(angle);
      const ca = Math.cos(angle);
      const panelMaterial = k % 2 === 0 ? materials.hull : materials.hullShade;

      addPart(
        buckets,
        panelMaterial,
        new THREE.BoxGeometry(panelWidth, 3.2, 0.26),
        sa * R,
        F + 1.6,
        ca * R,
        0,
        angle,
        0
      );

      // Rust-orange belly band on the outer face.
      const bandRadius = R + 0.155;
      addPart(
        buckets,
        materials.accent,
        new THREE.BoxGeometry(1.25, 0.26, 0.05),
        sa * bandRadius,
        F + 0.38,
        ca * bandRadius,
        0,
        angle,
        0
      );

      // Warm glowing windows on two side panels.
      if (k === 3 || k === 9) {
        const frameRadius = R + 0.135;
        const glassRadius = R + 0.185;
        addPart(
          buckets,
          materials.dark,
          new THREE.BoxGeometry(1.15, 0.82, 0.06),
          sa * frameRadius,
          F + 2.0,
          ca * frameRadius,
          0,
          angle,
          0
        );
        addPart(
          buckets,
          materials.window,
          new THREE.BoxGeometry(0.95, 0.62, 0.05),
          sa * glassRadius,
          F + 2.0,
          ca * glassRadius,
          0,
          angle,
          0
        );
      }
    }

    // Interior ribs at panel joints (the 0-degree joint is the doorway).
    for (let j = 1; j < 12; j++) {
      const angle = (j * Math.PI) / 6;
      const rr = R - 0.2;
      addPart(
        buckets,
        materials.dark,
        new THREE.BoxGeometry(0.12, 3.12, 0.16),
        Math.sin(angle) * rr,
        F + 1.6,
        Math.cos(angle) * rr,
        0,
        angle,
        0
      );
    }

    // ------------------------------------------------------- floor & ceiling
    // Keep the substrate below the walking deck so their top faces do not z-fight.
    addPart(buckets, materials.dark, new THREE.CylinderGeometry(3.72, 3.72, 0.225, 12), 0, F - 0.1375, 0);
    addPart(
      buckets,
      materials.interiorFloor,
      new THREE.CylinderGeometry(2.9, 2.9, 0.04, 12),
      0,
      F - 0.02,
      0
    );
    addPart(
      buckets,
      materials.cyan,
      new THREE.RingGeometry(1.55, 1.68, 24, 1),
      0,
      F + 0.009,
      0,
      -Math.PI / 2,
      0,
      0
    );
    addPart(buckets, materials.dark, new THREE.BoxGeometry(1.9, 0.06, 0.62), 0, F - 0.02, 3.98);

    addPart(buckets, materials.hullShade, new THREE.CylinderGeometry(3.72, 3.72, 0.22, 12), 0, F + 3.31, 0);
    addPart(
      buckets,
      materials.warm,
      new THREE.CylinderGeometry(0.62, 0.74, 0.07, 12),
      0,
      F + 3.16,
      0
    );

    // ------------------------------------------------------------- roof cap
    addPart(buckets, materials.hull, new THREE.CylinderGeometry(3.3, 4.0, 0.55, 12), 0, 4.13, 0);
    addPart(
      buckets,
      materials.accent,
      new THREE.TorusGeometry(3.45, 0.07, 6, 12),
      0,
      3.87,
      0,
      Math.PI / 2,
      0,
      0
    );

    const dome = new THREE.SphereGeometry(3.25, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.62, 1);
    addPart(buckets, materials.hullShade, dome, 0, 4.39, 0);

    // Roof window ports.
    for (let k = 1; k < 12; k += 2) {
      const angle = (k * Math.PI) / 6;
      addPart(
        buckets,
        materials.window,
        new THREE.BoxGeometry(0.72, 0.22, 0.06),
        Math.sin(angle) * 3.7,
        4.1,
        Math.cos(angle) * 3.7,
        0,
        angle,
        0
      );
    }

    // Mast, collar, crossbar, dish and beacon.
    addPart(buckets, materials.hullShade, new THREE.CylinderGeometry(0.34, 0.46, 0.26, 8), 0, 6.5, 0);
    addPart(buckets, materials.dark, new THREE.CylinderGeometry(0.055, 0.09, 2.1, 6), 0, 7.4, 0);
    addPart(buckets, materials.dark, new THREE.BoxGeometry(1.1, 0.07, 0.07), 0, 7.75, 0);
    addPart(buckets, materials.hull, new THREE.SphereGeometry(0.36, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), -0.5, 8.05, 0, 0, 0, Math.PI / 2);
    addPart(buckets, materials.dark, new THREE.BoxGeometry(0.1, 0.1, 0.28), -0.66, 8.05, 0);
    addPart(buckets, materials.dark, new THREE.CylinderGeometry(0.11, 0.15, 0.14, 6), 0, 8.44, 0);
    addPart(buckets, materials.beacon, new THREE.SphereGeometry(0.13, 8, 6), 0, 8.58, 0);

    // ------------------------------------------------------------ door frame
    addPart(buckets, materials.dark, new THREE.BoxGeometry(0.26, 3.5, 0.52), 1.08, 2.2, 3.86);
    addPart(buckets, materials.dark, new THREE.BoxGeometry(0.26, 3.5, 0.52), -1.08, 2.2, 3.86);
    addPart(buckets, materials.dark, new THREE.BoxGeometry(2.46, 0.3, 0.56), 0, 3.94, 3.86);
    addPart(buckets, materials.accent, new THREE.BoxGeometry(0.5, 0.1, 0.06), 0.72, 3.94, 4.15);
    addPart(buckets, materials.accent, new THREE.BoxGeometry(0.5, 0.1, 0.06), -0.72, 3.94, 4.15);

    // Glowing door strips (the visible "open" frame).
    addPart(buckets, materials.cyan, new THREE.BoxGeometry(0.06, 2.95, 0.06), 0.93, 2.15, 4.135);
    addPart(buckets, materials.cyan, new THREE.BoxGeometry(0.06, 2.95, 0.06), -0.93, 2.15, 4.135);
    addPart(buckets, materials.cyan, new THREE.BoxGeometry(1.86, 0.06, 0.06), 0, 3.76, 4.135);

    // ----------------------------------------------------------------- ramp
    const dz = POD.rampEndZ - POD.rampStartZ;
    const dy = F - POD.padTop;
    const rampAngle = Math.atan2(dy, dz);
    const rampLength = Math.hypot(dz, dy);
    const rampCenterZ = (POD.rampStartZ + POD.rampEndZ) / 2;
    const rampSurfaceY = (F + POD.padTop) / 2;
    const rampCenterY = rampSurfaceY - 0.06 / Math.cos(rampAngle);
    const cosA = Math.cos(rampAngle);
    const sinA = Math.sin(rampAngle);

    addPart(
      buckets,
      materials.dark,
      new THREE.BoxGeometry(2.0, 0.12, rampLength),
      0,
      rampCenterY,
      rampCenterZ,
      rampAngle,
      0,
      0
    );

    // Grip treads + glowing edge strips that follow the ramp surface.
    for (let i = 0; i < 6; i++) {
      const localZ = -rampLength / 2 + 0.32 + (i * (rampLength - 0.64)) / 5;
      const localY = 0.066;
      const worldY = rampCenterY + localY * cosA - localZ * sinA;
      const worldZ = rampCenterZ + localY * sinA + localZ * cosA;
      addPart(
        buckets,
        materials.hullShade,
        new THREE.BoxGeometry(1.82, 0.025, 0.09),
        0,
        worldY,
        worldZ,
        rampAngle,
        0,
        0
      );
    }
    for (const side of [-1, 1]) {
      const localZ = 0;
      const localY = 0.07;
      const worldY = rampCenterY + localY * cosA - localZ * sinA;
      const worldZ = rampCenterZ + localY * sinA + localZ * cosA;
      addPart(
        buckets,
        materials.cyan,
        new THREE.BoxGeometry(0.045, 0.022, rampLength - 0.22),
        side * 0.93,
        worldY,
        worldZ,
        rampAngle,
        0,
        0
      );
    }

    // ------------------------------------------------------ landing gear
    for (const degrees of [45, 135, 225, 315]) {
      const angle = (degrees * Math.PI) / 180;
      const sa = Math.sin(angle);
      const ca = Math.cos(angle);
      addBeam(
        buckets,
        materials.dark,
        new THREE.Vector3(sa * 4.05, 1.35, ca * 4.05),
        new THREE.Vector3(sa * 5.6, 0.1, ca * 5.6),
        0.11
      );
      addPart(buckets, materials.dark, new THREE.CylinderGeometry(0.46, 0.56, 0.14, 8), sa * 5.6, 0.07, ca * 5.6);
    }

    // ------------------------------------------------ side thruster pods
    for (const degrees of [60, 120, 240, 300]) {
      const angle = (degrees * Math.PI) / 180;
      const sa = Math.sin(angle);
      const ca = Math.cos(angle);
      const radius = 4.32;
      addPart(buckets, materials.dark, new THREE.CylinderGeometry(0.24, 0.36, 0.4, 8), sa * radius, 0.62, ca * radius, 0, angle, 0);
      addPart(buckets, materials.dark, new THREE.CylinderGeometry(0.32, 0.4, 1.15, 8), sa * radius, 1.28, ca * radius, 0, angle, 0);
      addPart(buckets, materials.accent, new THREE.CylinderGeometry(0.345, 0.345, 0.16, 8), sa * radius, 1.65, ca * radius, 0, angle, 0);
      addPart(buckets, materials.hull, new THREE.CylinderGeometry(0.2, 0.32, 0.25, 8), sa * radius, 1.98, ca * radius, 0, angle, 0);
    }

    // ------------------------------------------------------ interior props
    // Console against the rear wall.
    addPart(buckets, materials.dark, new THREE.BoxGeometry(1.5, 0.85, 0.38), 0, F + 0.425, -3.3);
    addPart(buckets, materials.screen, new THREE.BoxGeometry(1.18, 0.42, 0.05), 0, F + 0.76, -3.085);
    addPart(buckets, materials.window, new THREE.BoxGeometry(0.16, 0.08, 0.04), -0.38, F + 0.3, -3.085);
    addPart(buckets, materials.cyan, new THREE.BoxGeometry(0.16, 0.08, 0.04), 0, F + 0.3, -3.085);
    addPart(buckets, materials.beacon, new THREE.BoxGeometry(0.16, 0.08, 0.04), 0.38, F + 0.3, -3.085);

    // Supply crate on the right.
    addPart(buckets, materials.hullShade, new THREE.BoxGeometry(0.62, 0.62, 0.62), 2.05, F + 0.31, -1.45, 0, 0.3, 0);
    addPart(buckets, materials.accent, new THREE.BoxGeometry(0.64, 0.13, 0.64), 2.05, F + 0.31, -1.45, 0, 0.3, 0);

    // Wall locker on the left.
    addPart(buckets, materials.hullShade, new THREE.BoxGeometry(0.72, 1.15, 0.36), -2.85, F + 0.575, -1.5, 0, -1.05, 0);
    addPart(buckets, materials.dark, new THREE.BoxGeometry(0.6, 0.08, 0.04), -2.66, F + 0.9, -1.34, 0, -1.05, 0);
    addPart(buckets, materials.accent, new THREE.BoxGeometry(0.6, 0.08, 0.04), -2.66, F + 0.42, -1.34, 0, -1.05, 0);

    // -------------------------------------------------- merge & build meshes
    const noShadow = new Set([
      materials.accentDim,
      materials.cyan,
      materials.warm,
      materials.screen,
      materials.window,
      materials.beacon,
    ]);

    for (const [material, list] of buckets) {
      const merged = mergeGeometries(list, false);
      for (const geometry of list) geometry.dispose();
      if (!merged) continue;

      merged.computeBoundingSphere();
      merged.computeBoundingBox();

      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `Pod_${material.name}`;
      mesh.castShadow = !noShadow.has(material);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // ---------------------------------------------------------- local lights
    this.warmLight = new THREE.PointLight('#ffcf9c', 26, 12, 2);
    this.warmLight.position.set(0, F + 2.65, 0);
    this.group.add(this.warmLight);

    this.doorLight = new THREE.PointLight('#58e6ff', 7, 8, 2);
    this.doorLight.position.set(0, F + 2.25, 4.9);
    this.group.add(this.doorLight);
  }

  update(dt, elapsed) {
    const m = this._materials;
    // Beacon pulse, steady door strips with a slow breathing glow.
    m.beacon.emissiveIntensity = 1.6 + Math.sin(elapsed * 3.2) * 1.1;
    m.cyan.emissiveIntensity = 2.2 + Math.sin(elapsed * 2.1) * 0.35;
    m.warm.emissiveIntensity = 1.9 + Math.sin(elapsed * 1.3 + 0.6) * 0.2;
  }
}
