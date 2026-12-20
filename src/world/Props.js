import * as THREE from 'three';
import { seatOnTerrain } from './seatOnTerrain.js';
import { COLLISION_HULL_LAYER } from './CollisionLayers.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRidgeModel } from './RidgeModel.js';
import { buildScree } from './Scree.js';

/** Small deterministic PRNG so the world is identical on every load. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a vertex position so duplicated vertices move together (no cracks). */
function coordHash(x, y, z) {
  let h =
    (Math.imul(Math.round(x * 1000) + 131, 374761393) ^
      Math.imul(Math.round(y * 1000) + 977, 668265263) ^
      Math.imul(Math.round(z * 1000) + 313, 1274126177)) |
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Push vertices in and out to turn a primitive into an angular stylized shape. */
function roughen(geometry, amount) {
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const h1 = coordHash(x, y, z);
    const h2 = coordHash(y + 7.1, z - 3.3, x + 1.7);
    const radial = 1 + (h1 - 0.5) * 2 * amount;
    const vertical = 1 + (h2 - 0.5) * 2 * amount * 0.8;
    position.setXYZ(i, x * radial, y * vertical, z * radial);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function smoothStep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Plain triangle-list copy of a primitive without UVs. */
function strip(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  return g;
}

/** Merge geometries and attach one flat color per part (vertex colors). */
function mergeColored(parts) {
  const geos = parts.map((p) => p.geo);
  const merged = mergeGeometries(geos, false);
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const colors = new Float32Array(total * 3);
  const c = new THREE.Color();
  let offset = 0;
  for (const p of parts) {
    c.set(p.color);
    const n = p.geo.attributes.position.count;
    for (let i = 0; i < n; i++) {
      colors[(offset + i) * 3] = c.r;
      colors[(offset + i) * 3 + 1] = c.g;
      colors[(offset + i) * 3 + 2] = c.b;
    }
    offset += n;
  }
  for (const g of geos) g.dispose();
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

function grassGeometry() {
  const parts = [];
  const blades = [
    [0, 0, 0, 0.56],
    [0.12, 0.06, 0.36, 0.46],
    [-0.11, -0.05, -0.38, 0.43],
  ];
  for (const [dx, dz, tilt, h] of blades) {
    const g = strip(new THREE.ConeGeometry(0.085, h, 3, 1, true));
    g.translate(0, h / 2, 0);
    g.rotateZ(tilt);
    g.translate(dx, 0, dz);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

function bushGeometry() {
  const parts = [];
  const blobs = [
    [0, 0.42, 0, 0.52, 0.46, 0.5],
    [0.34, 0.3, 0.1, 0.36, 0.34, 0.36],
    [-0.3, 0.28, -0.12, 0.34, 0.3, 0.32],
  ];
  for (const [x, y, z, sx, sy, sz] of blobs) {
    const g = strip(new THREE.IcosahedronGeometry(1, 0));
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

function treeGeometry() {
  const trunk = strip(new THREE.CylinderGeometry(0.16, 0.26, 1.6, 5));
  trunk.translate(0, 0.8, 0);
  const c1 = strip(new THREE.ConeGeometry(1.05, 1.8, 6));
  c1.translate(0, 2.15, 0);
  const c2 = strip(new THREE.ConeGeometry(0.78, 1.5, 6));
  c2.translate(0, 3.05, 0);
  const c3 = strip(new THREE.ConeGeometry(0.5, 1.2, 6));
  c3.translate(0, 3.85, 0);
  return mergeColored([
    { geo: trunk, color: '#6b4a34' },
    { geo: c1, color: '#3d7a3a' },
    { geo: c2, color: '#488a41' },
    { geo: c3, color: '#55994a' },
  ]);
}

/**
 * Instanced terrain dressing: angular rocks near the player, tall ridge
 * formations on the horizon and terraforming flora (grass tufts, bushes and
 * low-poly trees) that grow as the planet becomes lush.
 */
export class Props {
  constructor(terrain) {
    this.terrain = terrain;
    this.priority = 47;
    this.group = new THREE.Group();
    this.group.name = 'WorldProps';
    this._dummy = new THREE.Object3D();

    this.floraTarget = 0;
    this.flora = 0;
    this._floraDirty = false;
    this._floraMeshes = [];

    const random = mulberry32(0x5eedc0de);
    this._addRocks(random);
    this._addRidges(random);
    this.group.add(buildScree(terrain));
    this._buildFlora(mulberry32(0x0f10a77));

    this._applyFlora();
  }

  _rockSite(random) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const x = (random() * 2 - 1) * 86;
      const z = (random() * 2 - 1) * 86;
      if (Math.hypot(x, z) < 18) continue; // keep the landing site clear
      if (this.terrain.getSlopeAt(x, z, true) > 1.3) continue; // skip sheer walls
      return { x, z, height: this.terrain.getHeightAt(x, z) };
    }
    return null;
  }

  _addRocks(random) {
    const colors = ['#3c2c2a', '#573a31', '#7c4530', '#9a5637', '#b06a43', '#4a3a3b', '#8c5e49'].map(
      (hex) => new THREE.Color(hex)
    );

    const variants = [
      { geometry: roughen(new THREE.IcosahedronGeometry(1, 0), 0.26), count: 190 },
      { geometry: roughen(new THREE.DodecahedronGeometry(1, 0), 0.2), count: 130 },
    ];

    const material = new THREE.MeshStandardMaterial({
      name: 'RockMaterial',
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });

    for (let v = 0; v < variants.length; v++) {
      const { geometry, count } = variants[v];
      const placements = [];

      for (let i = 0; i < count; i++) {
        const site = this._rockSite(random);
        if (!site) continue;

        const roll = random();
        let size;
        if (roll < 0.62) size = 0.16 + random() * 0.34;
        else if (roll < 0.92) size = 0.5 + random() * 0.55;
        else size = 0.95 + random() * 0.85;

        placements.push({
          x: site.x,
          z: site.z,
          baseY: site.height,
          sx: size * (0.8 + random() * 0.5),
          sy: size * (0.65 + random() * 0.5),
          sz: size * (0.8 + random() * 0.5),
          rx: (random() - 0.5) * 0.5,
          ry: random() * Math.PI * 2,
          rz: (random() - 0.5) * 0.5,
          color: colors[Math.floor(random() * colors.length)],
        });
      }

      const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
      mesh.name = `Rocks_${v}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const dummy = this._dummy;
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        // Sink each rock slightly into the ground so it feels embedded.
        dummy.position.set(p.x, p.baseY, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        seatOnTerrain(this.terrain, geometry, dummy, p.sy * 0.60);
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, p.color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (typeof mesh.computeBoundingSphere === 'function') mesh.computeBoundingSphere();

      this.group.add(mesh);
    }
  }

  _addRidges(random) {
    // Extend monolith flanks below the terrain so the downhill side stays grounded.
    const ridge = new THREE.ConeGeometry(1, 1, 6, 2).translate(0, 0.5, 0);
    const positions = ridge.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      if (y < 0.25) positions.setY(i, -3);
      else if (y < 0.75) positions.setXYZ(i, 1.8 * positions.getX(i), 0, 1.8 * positions.getZ(i));
    }
    const geometry = roughen(ridge, 0.22);
    geometry.computeBoundingBox();

    const material = new THREE.MeshStandardMaterial({
      name: 'RidgeStrataMaterial',
      vertexColors: true,
      emissive: '#613e37',
      emissiveIntensity: .16,
      roughness: 1,
      metalness: 0,
      flatShading: true,
    });

    const colors = ['#c49279', '#bb8273', '#ce9f80', '#b17b6c'].map(hex => new THREE.Color(hex));
    const count = 46;
    // The original geometry and matrices still drive terrain-edge collisions.
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ visible: false }), count);
    mesh.name = 'DistantRidges';
    mesh.layers.set(COLLISION_HULL_LAYER);
    const strata = new THREE.InstancedMesh(makeRidgeModel(geometry), material, count);
    strata.name = 'DistantRidgeStrata';
    strata.instanceMatrix = mesh.instanceMatrix;
    strata.raycast = () => {};
    mesh.add(strata);

    const dummy = this._dummy;
    for (let i = 0; i < count; i++) {
      const side = Math.floor(random() * 4);
      const along = (random() * 2 - 1) * 84;
      const depth = 77 + random() * 10;
      let x;
      let z;
      if (side === 0) {
        x = along;
        z = depth;
      } else if (side === 1) {
        x = along;
        z = -depth;
      } else if (side === 2) {
        x = depth;
        z = along;
      } else {
        x = -depth;
        z = along;
      }

      const baseY = this.terrain.getSurfaceHeightAt(x, z) - 1.1;
      const sy = 13 + random() * 24;
      const sx = 4.5 + random() * 7;
      const sz = sx * (0.7 + random() * 0.5);

      dummy.position.set(x, baseY, z);
      dummy.rotation.set(0, random() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      strata.setColorAt(i, colors[Math.floor(random() * colors.length)]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (strata.instanceColor) strata.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    strata.computeBoundingSphere();

    this.group.add(mesh);
  }

  // ---------------------------------------------------------------- flora ---

  _floraSite(random) {
    for (let attempt = 0; attempt < 14; attempt++) {
      const x = (random() * 2 - 1) * 82;
      const z = (random() * 2 - 1) * 82;
      const r = Math.hypot(x, z);
      if (r < 11.5 || r > 84) continue;
      if (this.terrain.getSlopeAt(x, z) > 0.85) continue;
      return { x, z, y: this.terrain.getHeightAt(x, z) };
    }
    return null;
  }

  _buildFlora(random) {
    this.floraGroup = new THREE.Group();
    this.floraGroup.name = 'Flora';
    this.floraGroup.visible = false;
    this.group.add(this.floraGroup);

    const dummy = this._dummy;

    const make = (name, geometry, material, count, colors, growCurve, castShadow) => {
      const items = [];
      for (let i = 0; i < count; i++) {
        const site = this._floraSite(random);
        if (!site) continue;
        items.push({
          x: site.x,
          y: site.y,
          z: site.z,
          rot: random() * Math.PI * 2,
          scale: 0.75 + random() * 0.6,
          color: new THREE.Color(colors[Math.floor(random() * colors.length)]),
        });
      }
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      mesh.name = name;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      for (let i = 0; i < items.length; i++) {
        dummy.position.set(items[i].x, items[i].y, items[i].z);
        dummy.rotation.set(0, items[i].rot, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, items[i].color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.floraGroup.add(mesh);
      this._floraMeshes.push({ mesh, items, growCurve, appliedGrow: null });
    };

    make(
      'FloraGrass',
      grassGeometry(),
      new THREE.MeshStandardMaterial({
        name: 'FloraGrassMaterial',
        color: 0xffffff,
        roughness: 0.9,
        metalness: 0,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
      430,
      ['#7fbf55', '#8fc95e', '#6fae4a', '#9fd06a'],
      (f) => smoothStep(0.0, 0.3, f),
      false
    );

    make(
      'FloraBushes',
      bushGeometry(),
      new THREE.MeshStandardMaterial({
        name: 'FloraBushMaterial',
        color: 0xffffff,
        roughness: 0.9,
        metalness: 0,
        flatShading: true,
      }),
      95,
      ['#3f7f3a', '#4b8f42', '#356e33', '#5a9a4a'],
      (f) => smoothStep(0.22, 0.55, f),
      true
    );

    make(
      'FloraTrees',
      treeGeometry(),
      new THREE.MeshStandardMaterial({
        name: 'FloraTreeMaterial',
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.86,
        metalness: 0,
        flatShading: true,
      }),
      68,
      ['#ffffff', '#e6f5df', '#d6efcf', '#f2fbe8'],
      (f) => smoothStep(0.42, 0.9, f),
      true
    );
  }

  setFloraTarget(value) {
    const v = Math.min(1, Math.max(0, Number(value) || 0));
    if (v !== this.floraTarget) {
      this.floraTarget = v;
      this._floraDirty = true;
    }
  }

  setFloraInstant(value) {
    this.setFloraTarget(value);
    this.flora = this.floraTarget;
    this._floraDirty = false;
    this._applyFlora();
  }

  _applyFlora() {
    const f = this.flora;
    const dummy = this._dummy;
    let anyVisible = false;

    for (const entry of this._floraMeshes) {
      const grow = entry.growCurve(f);
      entry.mesh.visible = grow > 0.004;
      if (entry.mesh.visible) anyVisible = true;
      // Each species has its own fixed growth limits. Once its curve reaches
      // a plateau, ticks for other plants do not change these matrices.
      if (grow === entry.appliedGrow) continue;
      entry.appliedGrow = grow;
      for (let i = 0; i < entry.items.length; i++) {
        const it = entry.items[i];
        const s = it.scale * grow;
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.rot, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        entry.mesh.setMatrixAt(i, dummy.matrix);
      }
      entry.mesh.instanceMatrix.needsUpdate = true;
      entry.mesh.computeBoundingSphere();
    }
    this.floraGroup.visible = anyVisible;
  }

  update(dt) {
    if (!this._floraDirty) return;
    const diff = this.floraTarget - this.flora;
    if (Math.abs(diff) > 0.0006) {
      this.flora += diff * (1 - Math.exp(-0.9 * dt));
    } else {
      this.flora = this.floraTarget;
      this._floraDirty = false;
    }
    this._applyFlora();
  }
}
