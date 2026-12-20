import * as THREE from 'three';
import { seatOnTerrain } from '../world/seatOnTerrain.js';
import { COLLISION_HULL_LAYER } from '../world/CollisionLayers.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeOreModel } from '../world/OreModels.js';
import { reserveOrbitOre } from '../world/OrbitOreLayout.js';

import { BALANCE, PHASE_RESOURCES } from './TerraformBalance.js';

const mining = BALANCE.mining;
const { reach: REACH, respawn: RESPAWN_TIME, nodeSeparation } = mining;

export const RESOURCE_TYPES = {
  iron: {
    name: 'Iron', item: 'iron', color: '#9aa1ab', emissive: '#3c434d', emissiveIntensity: 0.4,
    roughness: 0.42, metalness: 0.75,
  },
  titanium: {
    name: 'Titanium', item: 'titanium', color: '#6f86a8', emissive: '#21395c', emissiveIntensity: 0.9,
    roughness: 0.34, metalness: 0.8,
  },
  silicon: {
    name: 'Silicon', item: 'silicon', color: '#e09a2d', emissive: '#8a4a08', emissiveIntensity: 1.0,
    roughness: 0.2, metalness: 0.35,
  },
  ice: {
    name: 'Ice', item: 'ice', color: '#c9f3ff', emissive: '#3aa8cc', emissiveIntensity: 0.9,
    roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.8,
  },
  cobalt: {
    name: 'Cobalt', item: 'cobalt', color: '#1c3a9a', emissive: '#2f6bff', emissiveIntensity: 1.8,
    roughness: 0.3, metalness: 0.5,
  },
  magnesium: {
    name: 'Magnesium', item: 'magnesium', color: '#f1d7dc', emissive: '#6b4a52', emissiveIntensity: 0.45,
    roughness: 0.55, metalness: 0.3,
  },
};

for (const [id, config] of Object.entries(mining.deposits)) Object.assign(RESOURCE_TYPES[id], config);
const TYPE_ORDER = [...Object.keys(RESOURCE_TYPES), ...Object.keys(PHASE_RESOURCES)];
for (const [item, def] of Object.entries(PHASE_RESOURCES)) {
  RESOURCE_TYPES[item] = { ...def, item, emissive: def.color, emissiveIntensity: 0.28,
    roughness: 0.48, metalness: 0.34, edge: 0.9 };
}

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

/** Non-indexed, UV-free transformed copy of a primitive for merging. */
function part(geo, opts = {}) {
  const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = opts;
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  g.scale(sx, sy, sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function mergeCluster(parts) {
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

function buildNodeGeometry(type) {
  if (Object.hasOwn(PHASE_RESOURCES, type)) return mergeCluster([
    part(new THREE.DodecahedronGeometry(0.56, 0), { y: 0.5, sy: 1.25 }),
    part(new THREE.OctahedronGeometry(0.37, 0), { x: 0.5, y: 0.37, rz: -0.4 }),
    part(new THREE.OctahedronGeometry(0.27, 0), { x: -0.4, y: 0.33, rz: 0.4 }),
  ]);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  switch (type) {
    case 'iron':
      return mergeCluster([
        part(box(0.95, 0.8, 0.95), { x: 0, y: 0.4, ry: 0.3 }),
        part(box(0.62, 0.55, 0.62), { x: 0.56, y: 0.27, z: 0.12, ry: 0.7 }),
        part(box(0.5, 0.44, 0.5), { x: -0.52, y: 0.22, z: -0.15, ry: 1.1 }),
      ]);
    case 'titanium':
      return mergeCluster([
        part(new THREE.OctahedronGeometry(0.42, 0), { y: 0.85, sx: 0.8, sy: 2.3, sz: 0.8 }),
        part(new THREE.OctahedronGeometry(0.36, 0), { x: 0.44, y: 0.55, z: 0.18, rz: -0.36, sx: 0.65, sy: 1.7, sz: 0.65 }),
        part(new THREE.OctahedronGeometry(0.34, 0), { x: -0.42, y: 0.45, z: -0.12, rz: 0.4, rx: 0.2, sx: 0.62, sy: 1.45, sz: 0.62 }),
      ]);
    case 'silicon':
      return mergeCluster([
        part(new THREE.OctahedronGeometry(0.5, 0), { y: 0.72, sy: 1.55 }),
        part(new THREE.OctahedronGeometry(0.3, 0), { x: 0.5, y: 0.42, z: 0.2, rz: -0.42, sy: 1.15 }),
        part(new THREE.OctahedronGeometry(0.28, 0), { x: -0.46, y: 0.36, z: -0.16, rz: 0.46, sy: 1.05 }),
      ]);
    case 'ice':
      return mergeCluster([
        part(box(0.95, 0.9, 0.95), { y: 0.44, ry: 0.25 }),
        part(box(0.6, 0.72, 0.6), { x: 0.55, y: 0.34, z: 0.2, ry: 0.5 }),
        part(box(0.5, 0.5, 0.5), { x: -0.5, y: 0.23, z: -0.2, ry: 0.85 }),
      ]);
    case 'cobalt':
      return mergeCluster([
        part(new THREE.IcosahedronGeometry(0.45, 0), { y: 0.4 }),
        part(new THREE.OctahedronGeometry(0.3, 0), { x: 0.28, y: 0.72, z: -0.06, sx: 0.7, sy: 1.85, sz: 0.7 }),
        part(new THREE.OctahedronGeometry(0.22, 0), { x: -0.3, y: 0.56, z: 0.1, rz: 0.32, sx: 0.7, sy: 1.6, sz: 0.7 }),
      ]);
    case 'magnesium':
    default:
      return mergeCluster([
        part(new THREE.DodecahedronGeometry(0.48, 0), { y: 0.36 }),
        part(box(0.5, 0.4, 0.5), { x: 0.48, y: 0.2, z: 0.15, ry: 0.8 }),
        part(box(0.42, 0.34, 0.42), { x: -0.42, y: 0.17, z: -0.1, ry: 0.4 }),
      ]);
  }
}

/**
 * Collectible low-poly resource nodes: six types drawn as InstancedMesh,
 * raycast targeting within reach, per-node yields and respawn.
 */
export class Resources {
  constructor(scene, bus, terrain, { oreProfile = null } = {}) {
    this.scene = scene;
    this.bus = bus;
    this.terrain = terrain;
    this.priority = 35;

    this.group = new THREE.Group();
    this.group.name = 'Resources';
    scene.add(this.group);

    this.meshes = [];
    this._meshByType = new Map();
    this._matrixScratch = new THREE.Object3D();
    this.nodes = [];
    this._respawnPending = false;
    this.stage = 0;

    const random = mulberry32(oreProfile?.seed ?? mining.seed);
    const layout = oreProfile ? reserveOrbitOre(oreProfile, mining, RESOURCE_TYPES, terrain) : null;
    const sites = [];
    // Keep the original ore hulls for mining, camera collision and seating;
    // only the geometry that draws on screen is changing.
    const collisionMaterial = new THREE.MeshBasicMaterial({ visible: false });

    for (const type of TYPE_ORDER) {
      const def = RESOURCE_TYPES[type];
      const geometry = buildNodeGeometry(type);
      const material = new THREE.MeshStandardMaterial({
        name: `Resource_${type}`,
        vertexColors: true,
        emissive: def.emissive,
        emissiveIntensity: type === 'cobalt' || type === 'ice' ? 0.12 : 0.065,
        roughness: Math.max(0.32, def.roughness),
        metalness: Math.min(0.3, def.metalness),
        flatShading: true,
      });

      const typeNodes = [];
      for (let i = 0; i < def.count; i++) {
        let site = layout?.anchor(type, i) ?? null;
        for (let attempt = 0; attempt < mining.placementsPerNode && !site; attempt++) {
          const near = i < mining.firstNearNodes;
          const angle = random() * Math.PI * 2;
          const [min, max] = def.stage === undefined
            ? (near ? mining.nearRing : mining.worldRing) : [def.minRadius, def.maxRadius];
          const radius = min + random() * (max - min);
          const x = Math.cos(angle) * radius;
          const z = Math.sin(angle) * radius;
          if (Math.hypot(x, z) < mining.podClearance || (layout && !layout.permits(x, z))) continue;
          if (this.terrain.getSlopeAt(x, z, true) > def.edge) continue;
          // Newly exposed survey deposits stay on higher, walkable ground.
          if (def.stage !== undefined && this.terrain.getHeightAt(x, z, true) < mining.phaseMinHeight) continue;
          // keep the pod ramp path clear
          if (Math.abs(x) < 3 && z > 0 && z < 12) continue;
          let clear = true;
          for (const other of sites) {
            const dx = other.x - x;
            const dz = other.z - z;
            if (dx * dx + dz * dz < nodeSeparation * nodeSeparation) {
              clear = false;
              break;
            }
          }
          if (!clear) continue;
          site = { x, z };
        }
        if (!site) continue;

        const scale = 0.95 + random() * 0.45;
        const y = this.terrain.getHeightAt(site.x, site.z) - 0.06;
        sites.push(site);
        typeNodes.push({
          id: `${oreProfile?.idPrefix ?? ''}${type}_${i}`,
          type,
          x: site.x,
          y,
          z: site.z,
          scale,
          rot: random() * Math.PI * 2,
          remaining: def.yields,
          mineProgress: 0,
          max: def.yields,
          alive: true,
          respawnAt: 0,
          index: typeNodes.length,
        });
      }

      const mesh = new THREE.InstancedMesh(geometry, collisionMaterial, typeNodes.length);
      mesh.name = `ResourceNodes_${type}`;
      mesh.layers.set(COLLISION_HULL_LAYER);
      mesh.visible = (def.stage ?? 0) <= this.stage;
      const renderMesh = new THREE.InstancedMesh(makeOreModel(type, geometry.boundingBox), material, typeNodes.length);
      renderMesh.name = `OreModel_${type}`;
      renderMesh.instanceMatrix = mesh.instanceMatrix;
      renderMesh.raycast = () => {}; // The invisible original is the only hit target.
      renderMesh.castShadow = !def.transparent;
      renderMesh.receiveShadow = true;
      mesh.add(renderMesh);
      mesh.userData.nodes = typeNodes;
      mesh.userData.type = type;
      mesh.userData.dirty = false;
      // Conservative radius around the instance origin, including any offset
      // between that origin and the actual mining hull's bounding sphere.
      mesh.userData.pickRadius = geometry.boundingSphere.center.length() + geometry.boundingSphere.radius;

      const dummy = new THREE.Object3D();
      for (let i = 0; i < typeNodes.length; i++) {
        const n = typeNodes[i];
        dummy.position.set(n.x, n.y, n.z);
        dummy.rotation.set(0, n.rot, 0);
        dummy.scale.setScalar(n.scale);
        dummy.updateMatrix();
        seatOnTerrain(this.terrain, geometry, dummy, 0.14 * n.scale);
        n.y = dummy.position.y;
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      // This bound covers every original spawn; respawning restores a subset
      // to the same transforms, so keep it conservative when a node depletes.
      renderMesh.computeBoundingSphere();

      this.group.add(mesh);
      this.meshes.push(mesh);
      this._meshByType.set(type, mesh);
      this.nodes.push(...typeNodes);
    }

    this._raycaster = new THREE.Raycaster();
    this._raycaster.layers.set(COLLISION_HULL_LAYER);
    this._raycaster.far = REACH + 0.5;
    this._pickProxy = new THREE.Mesh(this.meshes[0].geometry, collisionMaterial);
    this._pickIdentity = new THREE.Matrix4();
    this._pickHits = [];
  }

  setStage(stage) {
    this.stage = stage;
    for (const mesh of this.meshes) mesh.visible = (RESOURCE_TYPES[mesh.userData.type].stage ?? 0) <= stage;
  }

  nearest(type, x, z) {
    let best = null;
    let distance = Infinity;
    for (const node of this.nodes) {
      if (node.type !== type || !node.alive || (RESOURCE_TYPES[type].stage ?? 0) > this.stage) continue;
      const d = Math.hypot(node.x - x, node.z - z);
      if (d < distance) { distance = d; best = node; }
    }
    return best ? { node: best, distance } : null;
  }

  /** Find the closest alive node under the view ray within reach. */
  pick(origin, direction, reach = REACH) {
    const ray = this._raycaster.ray;
    ray.origin.copy(origin);
    ray.direction.copy(direction);
    this._raycaster.far = reach + 0.5;
    const hits = this._pickHits;
    const proxy = this._pickProxy;
    let best = null;
    let bestDistance = Infinity;
    for (const mesh of this.meshes) {
      if (!mesh.visible || !mesh.layers.test(this._raycaster.layers)) continue;
      const { nodes, pickRadius } = mesh.userData;
      if (!mesh.matrixWorld.equals(this._pickIdentity)) {
        // The normal solo scene leaves ores in world space. Keep Three's
        // exact path if a caller puts them under a non-identity transform.
        mesh.raycast(this._raycaster, hits);
        for (const hit of hits) {
          const node = nodes[hit.instanceId];
          if (node?.alive && hit.distance <= reach && hit.distance < bestDistance) {
            best = { node, point: hit.point, distance: hit.distance, mesh };
            bestDistance = hit.distance;
          }
        }
        hits.length = 0;
        continue;
      }
      proxy.geometry = mesh.geometry;
      proxy.material = mesh.material;
      const matrices = mesh.instanceMatrix.array;
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (!node.alive) continue;
        const offset = i * 16;
        const dx = matrices[offset + 12] - origin.x;
        const dz = matrices[offset + 14] - origin.z;
        // A hull farther away than mining reach plus its radius cannot hit.
        // The small margin covers Float32 rounding in the instance matrix.
        const limit = Math.min(reach, bestDistance) + pickRadius * node.scale + 1e-4;
        if (dx * dx + dz * dz > limit * limit) continue;
        mesh.getMatrixAt(i, proxy.matrixWorld);
        proxy.raycast(this._raycaster, hits);
        for (const hit of hits) {
          if (hit.distance <= reach && hit.distance < bestDistance) {
            best = { node, point: hit.point, distance: hit.distance, mesh };
            bestDistance = hit.distance;
          }
        }
        hits.length = 0;
      }
    }
    return best;
  }

  /** Remove one unit from a node. Returns { ok, depleted }. */
  mine(node, elapsed) {
    if (!node || !node.alive || !this.nodes.includes(node) || (RESOURCE_TYPES[node.type].stage ?? 0) > this.stage) return { ok: false, depleted: false };
    node.remaining -= 1;
    let depleted = false;
    if (node.remaining <= 0) {
      node.remaining = 0;
      node.mineProgress = 0;
      node.alive = false;
      node.respawnAt = elapsed + RESPAWN_TIME;
      depleted = true;
      this._setNodeMatrix(node);
    }
    return { ok: true, depleted };
  }

  _setNodeMatrix(node) {
    const mesh = this._meshByType.get(node.type);
    if (!mesh) return;
    const dummy = this._matrixScratch;
    if (node.alive) {
      dummy.position.set(node.x, node.y, node.z);
      dummy.rotation.set(0, node.rot, 0);
      dummy.scale.setScalar(node.scale);
    } else {
      dummy.position.set(node.x, node.y - 50, node.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.0001);
    }
    dummy.updateMatrix();
    mesh.setMatrixAt(node.index, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    // The original sphere covers every live mining hull. Depleted instances
    // are moved off-world and ignored by pick() until their original spawn
    // transform is restored, so they do not need to expand that bound.
  }

  update(dt, elapsed) {
    // Respawn depleted nodes.
    if (!this._respawnPending) {
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i];
        if (!n.alive && n.respawnAt !== 0) {
          this._respawnPending = true;
          break;
        }
      }
    }
    if (this._respawnPending) {
      let pending = false;
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i];
        if (!n.alive && n.respawnAt !== 0) {
          if (n.respawnAt < 0) n.respawnAt = elapsed + RESPAWN_TIME;
          if (elapsed >= n.respawnAt) {
            n.alive = true;
            n.remaining = n.max;
            n.respawnAt = 0;
            this._setNodeMatrix(n);
            this.bus.emit('resources:respawn', { type: n.type });
          } else {
            pending = true;
          }
        }
      }
      this._respawnPending = pending;
    }
  }

  reset() {
    for (const n of this.nodes) {
      n.mineProgress = 0;
      if (n.remaining === n.max && n.alive) continue;
      n.remaining = n.max;
      n.alive = true;
      n.respawnAt = 0;
      this._setNodeMatrix(n);
    }
    this._respawnPending = false;
  }

  serialize() {
    const changed = [];
    for (const n of this.nodes) {
      if (n.remaining === n.max && n.mineProgress <= 0) continue;
      const entry = { id: n.id, remaining: n.remaining };
      if (n.mineProgress > 0) entry.progress = Math.min(.9999, n.mineProgress);
      changed.push(entry);
    }
    return changed;
  }

  restore(saved) {
    if (!Array.isArray(saved)) return;
    const map = new Map();
    for (const entry of saved) if (entry && entry.id) map.set(entry.id, entry);
    for (const n of this.nodes) {
      if (!map.has(n.id)) continue;
      const entry = map.get(n.id);
      const rem = Math.max(0, Math.min(n.max, Math.floor(Number(entry.remaining) || 0)));
      n.mineProgress = rem > 0 && Number.isFinite(entry.progress) ? Math.max(0, Math.min(.9999, entry.progress)) : 0;
      if (rem === n.remaining && (rem > 0) === n.alive) continue;
      n.remaining = rem;
      if (rem <= 0) {
        n.alive = false;
        n.respawnAt = -1; // pending: update() starts the respawn timer
      } else {
        n.alive = true;
        n.respawnAt = 0;
      }
      this._setNodeMatrix(n);
    }
    // Dead nodes with a pending timer need the respawn scan.
    this._respawnPending = true;
  }
}
