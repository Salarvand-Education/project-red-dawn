// Seat a transformed instanced mesh on the drawn terrain, not the analytical height field.
export function seatOnTerrain(terrain, geometry, dummy, embed) {
  const vertices = geometry.getAttribute('position');
  const matrix = dummy.matrix.elements;
  let clearance = Infinity;
  for (let j = 0; j < vertices.count; j++) {
    const x = vertices.getX(j), y = vertices.getY(j), z = vertices.getZ(j);
    const worldX = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
    const worldY = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
    const worldZ = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
    clearance = Math.min(clearance, worldY - terrain.getSurfaceHeightAt(worldX, worldZ));
  }
  dummy.position.y -= clearance + embed;
  dummy.updateMatrix();
}
