import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createCameraCollision } from '../src/world/CameraCollision.js';
import { Terrain } from '../src/world/Terrain.js';
import { VesperTerrain } from '../src/world/VesperTerrain.js';

for (const World of [Terrain,VesperTerrain]) test(`${World.name} reuses rendered heights without changing camera clearance`, () => {
  const terrain = new World();
  const position = terrain.geometry.getAttribute('position');
  const side = Math.sqrt(position.count);
  const legacyHeights = Float32Array.from({length:position.count},(_,i)=>position.getY(i));
  assert.equal(terrain.heightByVertex, undefined);
  const pod = {getFloorHeightAt:(x,z,y)=>y};
  const args = [pod,{group:{children:[]}},{meshes:[]},()=>[]];
  const previous = createCameraCollision({halfSize:terrain.halfSize,size:terrain.size,heightByVertex:legacyHeights,
    getHeightAt:terrain.getHeightAt},...args);
  const current = createCameraCollision(terrain,...args);
  for (const [x,z] of [[0,0],[.75,.75],[-26.1,19.2],[88.7,-87.1],[-90,-90],[93,94]]) {
    const v = new Vector3(), w = new Vector3();
    previous(v,x,-100,z,.16,null);
    current(w,x,-100,z,.16,null);
    assert.deepEqual(v,w);
  }
  for (const j of [0,1,side,side+1,position.count-1]) {
    assert.equal(terrain.getSurfaceHeightAt(position.getX(j),position.getZ(j)),position.getY(j));
  }
});
