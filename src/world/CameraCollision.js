import * as THREE from 'three';

const CAMERA_PITCH_DOWN = -55 * Math.PI / 180;
const CAMERA_PITCH_UP = 65 * Math.PI / 180;
export const CAMERA_DRAG_SENSITIVITY = .00145;
export const CAMERA_REST_PITCH = .02;

export function clampCameraPitch(pitch) {
  return Number.isFinite(pitch)
    ? Math.max(CAMERA_PITCH_DOWN, Math.min(CAMERA_PITCH_UP, pitch))
    : CAMERA_REST_PITCH;
}

// Match the two rendered triangles in each terrain square, including steep edges.
function cameraTerrainHeight(terrain, x, z) {
  const positions = terrain.geometry?.attributes?.position;
  const vertex = positions?.array ?? terrain.heightByVertex;
  const stride = positions ? positions.itemSize : 1;
  const offset = positions ? 1 : 0;
  const side = Math.sqrt((vertex?.length ?? 0) / stride);
  if (!Number.isInteger(side) || side < 2 || Math.abs(x) >= terrain.halfSize || Math.abs(z) >= terrain.halfSize) {
    return terrain.getHeightAt(x, z);
  }
  const gx = (x + terrain.halfSize) / terrain.size * (side - 1);
  const gz = (z + terrain.halfSize) / terrain.size * (side - 1);
  const col = Math.floor(gx), row = Math.floor(gz), u = gx - col, v = gz - row;
  const i = (row * side + col) * stride + offset;
  const a = vertex[i], b = vertex[i + side * stride], c = vertex[i + (side + 1) * stride], d = vertex[i + stride];
  return u + v <= 1 ? a + u * (d - a) + v * (b - a) : c + (1 - u) * (b - c) + (1 - v) * (d - c);
}

export function createCameraCollision(terrain, pod, props, resources, buildings, staticBoxes = []) {
  const cellSize = 8;
  const cells = new Map();
  const matrix = new THREE.Matrix4();
  const transform = new THREE.Matrix4();
  const liveBoxes = [];
  const active = [];
  const best = new THREE.Vector3();
  const cell = n => Math.floor(n / cellSize);
  const key = (ix, iz) => ix * 1024 + iz;
  const resourceVisible = (entry) => !entry.node || (entry.node.alive && entry.mesh.visible);
  function addInstances(mesh, isResource) {
    mesh.updateWorldMatrix(true, false);
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const bounds = mesh.geometry.boundingBox.clone().applyMatrix4(transform.multiplyMatrices(mesh.matrixWorld, matrix));
      const entry = { bounds, mesh, node: isResource ? mesh.userData.nodes[i] : null };
      for (let ix = cell(bounds.min.x); ix <= cell(bounds.max.x); ix++) {
        for (let iz = cell(bounds.min.z); iz <= cell(bounds.max.z); iz++) {
          const id = key(ix, iz);
          if (!cells.has(id)) cells.set(id, []);
          cells.get(id).push(entry);
        }
      }
    }
  }
  for (const mesh of props.group.children) {
    if (mesh.isInstancedMesh && (mesh.name.startsWith('Rocks_') || mesh.name === 'DistantRidges')) addInstances(mesh, false);
  }
  for (const mesh of resources.meshes) addInstances(mesh, true);

  function terrainFloor(x, z, r) {
    let height = Math.max(cameraTerrainHeight(terrain, x, z), pod.getFloorHeightAt(x, z, -Infinity));
    for (let dx = -1; dx <= 1; dx += 2) for (let dz = -1; dz <= 1; dz += 2) {
      const px = x + dx * r, pz = z + dz * r;
      height = Math.max(height, cameraTerrainHeight(terrain, px, pz), pod.getFloorHeightAt(px, pz, -Infinity));
    }
    return height + r;
  }
  function coversXZ(box, x, z, r) {
    return x > box.min.x - r && x < box.max.x + r && z > box.min.z - r && z < box.max.z + r;
  }
  function contains(box, x, y, z, r) {
    return y > box.min.y - r && y < box.max.y + r && coversXZ(box, x, z, r);
  }
  const resolve = (out, x, y, z, r, previous) => {
    y = Math.max(y, terrainFloor(x, z, r));
    active.length = 0;
    for (const box of staticBoxes) if (coversXZ(box, x, z, 1)) active.push(box);
    // A one-cell border permits escape and floor checks beyond the current cell.
    for (let ix = cell(x) - 1; ix <= cell(x) + 1; ix++) for (let iz = cell(z) - 1; iz <= cell(z) + 1; iz++) {
      const entries = cells.get(key(ix, iz));
      if (entries) for (const entry of entries) if (resourceVisible(entry)) active.push(entry.bounds);
    }
    let count = 0;
    for (const b of buildings()) {
      if (Math.abs(x - b.x) > b.radius + 3 || Math.abs(z - b.z) > b.radius + 3) continue;
      b.group.updateWorldMatrix(true, true);
      b.group.traverse(mesh => {
        if (!mesh.isMesh || !mesh.visible) return;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const box = liveBoxes[count] ?? (liveBoxes[count] = new THREE.Box3());
        count++;
        box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
        active.push(box);
      });
    }
    let overlap = false, bestCost = Infinity;
    function candidate(px, py, pz) {
      const dx = px - x, dy = py - y, dz = pz - z;
      if (Math.abs(dx) > cellSize / 2 || Math.abs(dz) > cellSize / 2) return;
      let cost = dx * dx + dy * dy + dz * dz;
      // When walking into a solid, prefer the face on the side we came from.
      if (previous && dx * (previous.x - x) + dz * (previous.z - z) < -1e-6) cost += 4;
      if (cost >= bestCost || terrainFloor(px, pz, r) > py + 1e-6) return;
      for (const box of active) if (contains(box, px, py, pz, r)) return;
      bestCost = cost;
      best.set(px, py, pz);
    }
    for (const box of active) {
      if (!contains(box, x, y, z, r)) continue;
      overlap = true;
      candidate(box.min.x - r, y, z);
      candidate(box.max.x + r, y, z);
      candidate(x, box.min.y - r, z);
      candidate(x, box.max.y + r, z);
      candidate(x, y, box.min.z - r);
      candidate(x, y, box.max.z + r);
    }
    if (!overlap) return out.set(x, y, z);
    if (bestCost < Infinity) return out.copy(best);
    // If multiple boxes overlap a legacy save, escape vertically above the column.
    for (const box of active) if (coversXZ(box, x, z, r)) y = Math.max(y, box.max.y + r);
    return out.set(x, y, z);
  };
  // Construction can ask about only the volume it will occupy. Reuse the
  // rendered/static collider bounds, not the ground controller's x/z column.
  resolve.volumeBlocked=(area,ignoreRoom=null)=>{
    const overlap=b=>b.min.x<area.maxX-1e-5 && b.max.x>area.minX+1e-5 && b.min.y<area.maxY-1e-5 &&
      b.max.y>area.minY+1e-5 && b.min.z<area.maxZ-1e-5 && b.max.z>area.minZ+1e-5;
    if(staticBoxes.some(overlap)) return true;
    for(let ix=cell(area.minX);ix<=cell(area.maxX);ix++) for(let iz=cell(area.minZ);iz<=cell(area.maxZ);iz++) {
      if(cells.get(key(ix,iz))?.some(p=>resourceVisible(p)&&overlap(p.bounds))) return true;
    }
    const bounds=new THREE.Box3();
    for(const b of buildings()) {
      if((ignoreRoom && b.room===ignoreRoom) || b.x+b.radius<area.minX || b.x-b.radius>area.maxX ||
          b.z+b.radius<area.minZ || b.z-b.radius>area.maxZ) continue;
      let busy=false;
      b.group.updateWorldMatrix(true,true);
      b.group.traverse(mesh=>{
        if(busy || !mesh.isMesh || !mesh.visible) return;
        if(!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        busy=overlap(bounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
      });
      if(busy) return true;
    }
    for(let x=area.minX;x<=area.maxX+.01;x+=.4) for(let z=area.minZ;z<=area.maxZ+.01;z+=.4)
      if(cameraTerrainHeight(terrain,x,z)>area.minY+1e-5) return true;
    return false;
  };
  return resolve;
}
