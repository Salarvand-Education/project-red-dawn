const BODY_RADIUS = 0.24;
const ORE_RADII = { iron: .98, titanium: .75, silicon: .79, ice: 1, cobalt: .57, magnesium: .82 };

function entersCircle(fx, fz, x, z, cx, cz, radius) {
  const dx = x - cx, dz = z - cz, edge = radius + BODY_RADIUS;
  if (Math.abs(dx) >= edge || Math.abs(dz) >= edge) return false;
  const next = dx * dx + dz * dz;
  const oldX = fx - cx, oldZ = fz - cz;
  // A legacy save or regrowing deposit can already overlap the player. Let them step out.
  return next < edge * edge && next + 1e-8 < oldX * oldX + oldZ * oldZ;
}

function box(x, z, width, depth, yaw = 0) {
  return { x, z, w: width / 2 + BODY_RADIUS, d: depth / 2 + BODY_RADIUS, c: Math.cos(yaw), s: Math.sin(yaw) };
}

function boxPenetration(x, z, b) {
  const dx = x - b.x, dz = z - b.z;
  return Math.min(b.w - Math.abs(dx * b.c - dz * b.s), b.d - Math.abs(dx * b.s + dz * b.c));
}

function rockFootprints(props) {
  const solids = [];
  for (const mesh of props.group.children) {
    const ridge = mesh.name === 'DistantRidges';
    if (!ridge && !mesh.name.startsWith('Rocks_')) continue;
    const a = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const sx = Math.hypot(a[i], a[i + 1], a[i + 2]);
      const sy = Math.hypot(a[i + 4], a[i + 5], a[i + 6]);
      const sz = Math.hypot(a[i + 8], a[i + 9], a[i + 10]);
      if (!ridge && Math.max(sx, sy, sz) < .83) continue; // Leave pebbles walkable.
      solids.push({ x: a[i + 12], z: a[i + 14], r: Math.sqrt(sx * sz) * (ridge ? .62 : .83) });
    }
  }
  return solids;
}

export function createSolidWorld(pod, props, resources, buildings) {
  const rocks = rockFootprints(props);
  const fixtures = [box(0, -3.3, 1.5, .42), box(2.05, -1.45, .64, .64, .3), box(-2.85, -1.5, .72, .4, -1.05)];
  const podExterior = [];
  for (const degrees of [45, 135, 225, 315]) {
    const a = degrees * Math.PI / 180;
    for (const [reach, r] of [[4.55,.14],[5.05,.14],[5.6,.47]]) {
      podExterior.push({ x: Math.sin(a) * reach, z: Math.cos(a) * reach, r });
    }
  }
  for (const degrees of [60, 120, 240, 300]) {
    const a = degrees * Math.PI / 180;
    podExterior.push({ x: Math.sin(a) * 4.32, z: Math.cos(a) * 4.32, r: .39 });
  }
  const nearbySolids = [...rocks, ...podExterior];
  return (fx, fz, x, z) => {
    if (fx === x && fz === z) return false;
    if (pod.isWallAt(x, z)) return true; // Keep the original ring, doorway and ramp.
    if (Math.abs(x) < 4 && Math.abs(z) < 4) {
      for (const solid of fixtures) {
        const p = boxPenetration(x, z, solid);
        if (p > 0 && p > boxPenetration(fx, fz, solid) + 1e-8) return true;
      }
    }
    for (const b of buildings()) {
      if (entersCircle(fx, fz, x, z, b.x, b.z, Math.max(b.blockRadius, b.radius * .92))) return true;
    }
    for (const mesh of resources.meshes) {
      if (!mesh.visible) continue;
      for (const node of mesh.userData.nodes) {
        if (node.alive && entersCircle(fx, fz, x, z, node.x, node.z, (ORE_RADII[node.type] ?? .87) * node.scale)) return true;
      }
    }
    for (const b of nearbySolids) {
      if (entersCircle(fx, fz, x, z, b.x, b.z, b.r)) return true;
    }
    return false;
  };
}
