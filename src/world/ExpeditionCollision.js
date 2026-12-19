import { Vector3 } from 'three';

const PLAYER_RADIUS = 0.24;
const BASE_HEIGHT = 1.55;
const MAX_WALK_SUBSTEP = 0.16;
const BOUNDARY_EPSILON = 1e-6;

// Low, static silhouettes only: no markers, survey rings or tall overhangs.
export function expeditionFootprints(siteMap) {
  const point = new Vector3();
  const hulls = [];
  const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  function hull(points) {
    points.sort((a, b) => a.x - b.x || a.z - b.z);
    const low = [], high = [];
    for (const p of points) {
      while (low.length > 1 && cross(low.at(-2), low.at(-1), p) <= 1e-7) low.pop();
      low.push(p);
    }
    for (let i = points.length - 1; i >= 0; i--) {
      const p = points[i];
      while (high.length > 1 && cross(high.at(-2), high.at(-1), p) <= 1e-7) high.pop();
      high.push(p);
    }
    low.pop(); high.pop();
    return low.concat(high);
  }
  for (const { group } of siteMap.values()) {
    group.updateWorldMatrix(true, true);
    const points = [];
    for (const mesh of group.children) {
      if (!mesh.isMesh || !mesh.geometry?.attributes?.position) continue;
      const position = mesh.geometry.attributes.position;
      for (let k = 0; k < position.count; k++) {
        point.fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld);
        if (point.y <= group.position.y + BASE_HEIGHT) points.push({x: point.x, z: point.z});
      }
    }
    const polygon = hull(points);
    if (polygon.length < 3) continue;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    const edges = polygon.map((a, i) => {
      const b = polygon[(i + 1) % polygon.length], dx = b.x - a.x, dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      minX = Math.min(minX, a.x); minZ = Math.min(minZ, a.z);
      maxX = Math.max(maxX, a.x); maxZ = Math.max(maxZ, a.z);
      return { x: a.x, z: a.z, dx, dz, inv: 1 / length, inv2: 1 / (length * length) };
    });
    hulls.push({ group, edges, left: minX - PLAYER_RADIUS, right: maxX + PLAYER_RADIUS,
      near: minZ - PLAYER_RADIUS, far: maxZ + PLAYER_RADIUS });
  }
  function penetration(x, z, shape) {
    if (x < shape.left || x > shape.right || z < shape.near || z > shape.far) return 0;
    let inward = Infinity, distanceSq = Infinity;
    for (const e of shape.edges) {
      const dx = x - e.x, dz = z - e.z;
      const plane = (e.dx * dz - e.dz * dx) * e.inv;
      if (plane < -PLAYER_RADIUS) return 0;
      inward = Math.min(inward, plane);
      const t = Math.max(0, Math.min(1, (dx * e.dx + dz * e.dz) * e.inv2));
      distanceSq = Math.min(distanceSq, (dx - e.dx * t) ** 2 + (dz - e.dz * t) ** 2);
    }
    return inward >= 0 ? PLAYER_RADIUS + inward : Math.max(0, PLAYER_RADIUS - Math.sqrt(distanceSq));
  }
  return (fx, fz, x, z) => {
    const dx = x - fx, dz = z - fz;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_WALK_SUBSTEP));
    let previousX = fx, previousZ = fz;
    for (let i = 1; i <= steps; i++) {
      const nx = fx + dx * i / steps, nz = fz + dz * i / steps;
      for (const s of hulls) if (s.group.visible) {
        const next = penetration(nx, nz, s);
        // Expanding an old save inside the footprint must not trap its player.
        if (next > 0 && next > penetration(previousX, previousZ, s) + BOUNDARY_EPSILON) return true;
      }
      previousX = nx; previousZ = nz;
    }
    return false;
  };
}
