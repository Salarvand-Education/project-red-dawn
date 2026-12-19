/** Reserve all authored ore anchors before placing the seeded background nodes. */
export function reserveOrbitOre(profile, mining, resourceTypes, terrain) {
  const authored = Object.entries(profile.authoredSites ?? {});
  const reserved = [];
  const spaced = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) >= mining.nodeSeparation;
  for (const [type, positions] of authored) {
    const def = resourceTypes[type];
    if (!def || def.stage !== undefined || positions.length > def.count) throw Error(`Invalid authored deposit type: ${type}`);
    for (const point of positions) {
      const { x, z } = point;
      const radius = Math.hypot(x, z);
      if (!Number.isFinite(radius) || radius < mining.podClearance || radius >= mining.worldRing[1] ||
          (Math.abs(x) < 3 && z > 0 && z < 12) || terrain.getSlopeAt(x, z, true) > def.edge ||
          reserved.some(other => !spaced(point, other))) throw Error(`Invalid authored deposit placement: ${type} (${x},${z})`);
      reserved.push(point);
    }
  }
  return Object.freeze({
    anchor: (type, index) => profile.authoredSites?.[type]?.[index] ?? null,
    permits: (x, z) => reserved.every(other => spaced({ x, z }, other)),
  });
}
