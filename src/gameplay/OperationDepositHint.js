/** Locate existing, stage-visible ore only when the player requests a hint. */
export function operationDepositHints({ cost, inventory, resources, position, direction, typeOf }) {
  if (!cost || !position) return [];
  const { x, z } = position;
  const hints = [];
  for (const [item, need] of Object.entries(cost)) {
    if (inventory.count(item) >= need) continue;
    const type = typeOf(item);
    if (!type) continue;
    const closest = resources.nearest(item, x, z);
    if (!closest) hints.push(`No available ${type.name} deposit found.`);
    else {
      const offset = closest.distance < 1 ? 'less than 1 m away' :
        `${Math.round(closest.distance)} m ${direction(closest.node.x - x, closest.node.z - z)}`;
      hints.push(`Nearest ${type.name} deposit: ${offset}.`);
    }
  }
  return hints;
}
