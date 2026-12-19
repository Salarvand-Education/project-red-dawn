import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PALETTE = {
  frame: '#302d32',
  ceramic: '#cdc9ba',
  hazard: '#c76d33',
  glass: '#448991',
};

// Small terrain fixtures, not copies of buildable machines. The roofline and
// instrument shape identify a site even when dust washes out its paint.
const profiles = {
  mast({ box, barrel, beam }) {
    beam('frame', [-0.63, 0.3, 0], [0, 4.3, 0], 0.1);
    beam('frame', [0.63, 0.3, 0], [0, 4.3, 0], 0.1);
    beam('hazard', [0, 1.25, 0], [0, 4.8, 0], 0.09);
    for (const y of [1.6, 2.6, 3.5]) box('ceramic', [1.22 - y * 0.22, 0.12, 0.27], [0, y, 0]);
    box('ceramic', [1.45, 0.12, 0.2], [0, 4.25, 0]);
    for (const x of [-0.67, 0.67]) barrel('ceramic', 0.19, 0.12, 0.31, [x, 4.34, 0]);
    return 4.95;
  },
  geology({ box, barrel, beam }) {
    for (const [x, z] of [[-0.95, 0.63], [0.95, 0.63], [0, -0.75]]) {
      beam('ceramic', [x, 0.13, z], [0, 2.8, 0], 0.12);
    }
    barrel('hazard', 0.28, 0.28, 0.85, [0, 1.83, 0]);
    barrel('frame', 0.11, 0.11, 0.95, [0, 0.96, 0]);
    box('hazard', [0.47, 0.2, 0.47], [0, 2.74, 0]);
    return 2.95;
  },
  thermal({ box, barrel }) {
    barrel('frame', 0.62, 0.49, 1.05, [0, 0.72, 0]);
    barrel('ceramic', 0.48, 0.63, 1.83, [0, 2.02, 0]);
    for (const y of [1.48, 1.92, 2.36, 2.8]) barrel('hazard', 0.68, 0.68, 0.14, [0, y, 0]);
    barrel('frame', 0.63, 0.46, 0.27, [0, 3.02, 0]);
    box('ceramic', [1.24, 0.13, 0.58], [0, 3.32, 0], [0, 0, 0.19]);
    return 3.5;
  },
  pressure({ box, barrel, beam }) {
    for (const x of [-0.51, 0.51]) {
      barrel('ceramic', 0.34, 0.39, 1.6, [x, 1.27, 0]);
      barrel('frame', 0.22, 0.34, 0.26, [x, 2.2, 0]);
      barrel('hazard', 0.42, 0.42, 0.16, [x, 1, 0]);
    }
    beam('hazard', [-0.52, 2.41, 0], [0.52, 2.41, 0], 0.11);
    box('frame', [0.44, 0.42, 0.21], [0, 2.58, 0]);
    box('glass', [0.24, 0.19, 0.24], [0, 2.6, 0]);
    return 2.83;
  },
  water({ barrel, beam }) {
    for (const x of [-0.65, 0.65]) beam('frame', [x, 0.2, 0], [x * 0.61, 2.15, 0], 0.13);
    barrel('ceramic', 1.04, 0.35, 0.64, [0, 2.3, 0], [-0.27, 0, 0], true);
    barrel('glass', 1.08, 1.04, 0.12, [0, 2.64, -0.09], [-0.27, 0, 0], true);
    barrel('glass', 0.2, 0.2, 1.53, [0, 1.35, 0]);
    return 3.0;
  },
  power({ box, beam }) {
    for (const x of [-0.79, 0.79]) {
      box('frame', [0.25, 2.6, 0.3], [x, 1.46, 0]);
      box('ceramic', [0.28, 0.4, 0.34], [x, 2.76, 0]);
    }
    beam('hazard', [-0.76, 0.89, 0], [0.76, 2.19, 0], 0.12);
    box('frame', [1.9, 0.26, 0.58], [0, 2.42, 0]);
    box('ceramic', [0.75, 0.52, 0.28], [0, 2.34, 0.25]);
    return 3.02;
  },
  biology({ box, beam }) {
    for (const x of [-0.75, 0.75]) {
      beam('ceramic', [x, 0.3, -0.56], [x, 1.24, -0.56], 0.07);
      beam('ceramic', [x, 0.3, 0.56], [x, 1.24, 0.56], 0.07);
    }
    box('ceramic', [1.83, 0.26, 1.35], [0, 1.29, 0]);
    for (const x of [-0.48, 0, 0.48]) box('glass', [0.3, 0.14, 0.83], [x, 1.46, 0]);
    for (const z of [-0.59, 0.59]) {
      beam('hazard', [-0.88, 1.37, z], [0, 2.12, z], 0.08);
      beam('hazard', [0.88, 1.37, z], [0, 2.12, z], 0.08);
    }
    beam('ceramic', [0, 2.12, -0.62], [0, 2.12, 0.62], 0.07);
    return 2.26;
  },
  oxygen({ box, barrel, beam }) {
    for (const x of [-0.8, 0.8]) barrel('ceramic', 0.22, 0.29, 2.1, [x, 1.25, 0]);
    beam('glass', [-0.8, 2.31, 0], [0.8, 2.31, 0], 0.15);
    beam('glass', [-0.8, 1.4, 0], [0.8, 1.4, 0], 0.12);
    box('hazard', [0.74, 0.77, 0.53], [0, 1.83, 0]);
    barrel('glass', 0.105, 0.105, 0.62, [0, 1.88, 0], [Math.PI / 2, 0, 0]);
    return 2.5;
  },
  habitat({ box, barrel }) {
    barrel('ceramic', 0.9, 0.9, 1.45, [0, 1.2, 0], [Math.PI / 2, 0, 0]);
    for (const z of [-0.64, 0.64]) barrel('frame', 0.96, 0.96, 0.14, [0, 1.2, z], [Math.PI / 2, 0, 0]);
    for (const z of [-0.76, 0.76]) barrel('glass', 0.43, 0.43, 0.12, [0, 1.31, z], [Math.PI / 2, 0, 0]);
    box('hazard', [0.24, 0.22, 0.95], [0, 2.08, 0]);
    return 2.23;
  },
  flora({ box, barrel, beam }) {
    barrel('ceramic', 0.91, 0.72, 0.55, [0, 0.46, 0]);
    for (const [x, z, y] of [[-0.67, -0.38, 1.6], [0.67, -0.38, 2.05], [0, 0.58, 2.45]]) {
      beam('frame', [x * 0.25, 0.51, z * 0.25], [x, y, z], 0.09);
      const facing = Math.atan2(x, z);
      box('glass', [0.63, 0.53, 0.13], [x, y, z], [-0.4, facing, 0]);
      box('hazard', [0.69, 0.085, 0.18], [x, y - 0.19, z], [-0.4, facing, 0]);
    }
    return 2.78;
  },
};

function addGeometry(buckets, name, geometry, pos, rotation) {
  geometry.rotateX(rotation[0]);
  geometry.rotateY(rotation[1]);
  geometry.rotateZ(rotation[2]);
  geometry.translate(...pos);
  let list = buckets.get(name);
  if (!list) buckets.set(name, list = []);
  list.push(geometry);
}

function addBeam(buckets, name, start, end, radius) {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const span = b.clone().sub(a);
  const geometry = new THREE.CylinderGeometry(radius, radius, span.length(), 5);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), span.normalize()
  ));
  addGeometry(buckets, name, geometry, a.add(b).multiplyScalar(0.5).toArray(), [0, 0, 0]);
}

function makeFixture(kind, materials) {
  const buckets = new Map();
  const kit = {
    box: (m, size, pos, rot = [0, 0, 0]) => addGeometry(buckets, m, new THREE.BoxGeometry(...size), pos, rot),
    barrel: (m, top, bottom, h, pos, rot = [0, 0, 0], open = false) => (
      addGeometry(buckets, m, new THREE.CylinderGeometry(top, bottom, h, 8, 1, open), pos, rot)
    ),
    beam: (...args) => addBeam(buckets, ...args),
  };
  // Embed the footing to hide the seam on a sloped patch of ground. A fixture
  // never registers with building placement, player collision or interaction.
  kit.barrel('frame', 1.08, 1.06, 0.7, [0, -0.2, 0]);
  kit.barrel('ceramic', 0.9, 1.0, 0.12, [0, 0.15, 0]);
  const profile = Object.prototype.hasOwnProperty.call(profiles, kind) ? profiles[kind] : profiles.mast;
  const top = profile(kit);
  const group = new THREE.Group();
  for (const [name, parts] of buckets) {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh = new THREE.Mesh(geometry, materials[name]);
    mesh.receiveShadow = true;
    mesh.raycast = () => {}; // Fixtures do not intercept mining or placement rays.
    group.add(mesh);
  }
  return { group, top };
}

function makeBoundary(terrain, x, z, radius, material) {
  if (!Number.isFinite(radius) || radius <= 0) return null;
  const positions = [];
  // Eight short arcs make the work area readable without painting a solid halo
  // across the terrain. Their centerline follows the exact supplied radius.
  const point = (angle, offset) => {
    const px = x + (radius + offset) * Math.cos(angle);
    const pz = z + (radius + offset) * Math.sin(angle);
    return [px, terrain.getHeightAt(px, pz) + 0.12, pz];
  };
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    for (let n = -2; n < 2; n++) {
      const a = angle + n * 0.45 / radius;
      const b = angle + (n + 1) * 0.45 / radius;
      const ao = point(a, 0.1), ai = point(a, -0.1);
      const bo = point(b, 0.1), bi = point(b, -0.1);
      positions.push(...ao, ...ai, ...bi, ...ao, ...bi, ...bo);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  mesh.raycast = () => {};
  return mesh;
}

const GLYPHS = {
  // Diamonds mark selectable sites; the active double-chevron points to the site.
  available: { color: '#ffcf82', path: [[0, 0.6], [0.48, 0], [0, -0.6], [-0.48, 0], [0, 0.6]] },
  active: { color: '#9cefff', path: [[-0.6, 0.44], [0, -0.04], [0.6, 0.44], null, [-0.6, -0.04], [0, -0.52], [0.6, -0.04]] },
  complete: { color: '#b7e8ac', path: [[-0.44, -0.04], [-0.14, -0.36], [0.51, 0.38]] },
};

function makeBadge({ path, color }) {
  // Sprite remains readable on all approaches; the terrain and fog still hide it.
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  let move = true;
  for (const point of path) {
    if (!point) { move = true; continue; }
    const x = 64 + 73 * point[0];
    const y = 64 - 73 * point[1];
    if (move) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    move = false;
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 19;
  ctx.strokeStyle = '#20252c';
  ctx.stroke();
  ctx.lineWidth = 11;
  ctx.strokeStyle = color;
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: texture, alphaTest: 0.15, toneMapped: false });
}

/** Decorative instruments and objective markers; all state comes from the game. */
export class ExpeditionSites {
  constructor(scene, terrain, descriptors) {
    this.group = new THREE.Group();
    this.group.name = 'Expedition sites';
    this.sites = new Map();
    this.materials = Object.fromEntries(Object.entries(PALETTE).map(([name, color]) => [name,
      new THREE.MeshStandardMaterial({
        color, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide,
        emissive: color, emissiveIntensity: name === 'frame' ? 0 : name === 'glass' ? 0.16 : 0.07,
      }),
    ]));
    this.boundaryMaterial = new THREE.MeshBasicMaterial({ color: '#83c6bc', side: THREE.DoubleSide, toneMapped: false });
    this.badges = new Map();
    for (const { id, title, kind, x, z, radius } of descriptors) {
      const { group, top } = makeFixture(kind, this.materials);
      group.name = title;
      group.position.set(x, terrain.getHeightAt(x, z), z);
      // Aim the instruments toward the pod; they retain recognizable silhouettes from elsewhere.
      group.rotation.y = Math.atan2(-x, -z);
      this.group.add(group);
      const boundary = makeBoundary(terrain, x, z, radius, this.boundaryMaterial);
      if (boundary) this.group.add(boundary);
      this.sites.set(id, { group, top, marker: null, boundary, state: 'locked' });
    }
    scene.add(this.group);
  }

  /** Update only the provided IDs. Locked sites keep their fixture, without a floating marker. */
  setStates(states) {
    for (const { id, state } of states) {
      const site = this.sites.get(id);
      if (!site || site.state === state || (state !== 'locked' && !Object.prototype.hasOwnProperty.call(GLYPHS, state))) continue;
      site.state = state;
      if (site.boundary) site.boundary.visible = state === 'active';
      if (state === 'locked') {
        if (site.marker) site.marker.visible = false;
        continue;
      }
      if (!this.badges.has(state)) this.badges.set(state, makeBadge(GLYPHS[state]));
      const material = this.badges.get(state);
      if (!site.marker) {
        site.marker = new THREE.Sprite(material);
        site.marker.raycast = () => {};
        site.group.add(site.marker);
      }
      site.marker.material = material;
      const size = state === 'active' ? 2.65 : state === 'available' ? 2.15 : 1.7;
      site.marker.scale.set(size, size, 1);
      site.marker.position.y = site.top + size * 0.5;
      site.marker.visible = true;
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((object) => {
      if (object.isMesh) object.geometry.dispose();
    });
    for (const material of Object.values(this.materials)) material.dispose();
    this.boundaryMaterial.dispose();
    for (const material of this.badges.values()) {
      material.map.dispose();
      material.dispose();
    }
    this.sites.clear();
    this.badges.clear();
  }
}
