import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { Player } from '../src/player/Player.js';
import { Terrain } from '../src/world/Terrain.js';
import { clampCameraPitch } from '../src/world/CameraCollision.js';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';

test('camera caps pitch, responds immediately to reverse touch, and resets pitch while keeping heading', () => {
  let dx=0,dy=0;
  const input={touchUI:true,consumeLook(out){out.x=dx;out.y=dy;dx=dy=0;}};
  const p=new Player(new PerspectiveCamera(70, 2, 0.1, 900),input,{emit(){}},{getGroundHeightAt:()=>0});
  dx=100;dy=1000;p._updateLook();assert.equal(p.pitch,-55*Math.PI/180);assert.ok(Math.abs(p.yaw+0.66)<1e-12);
  dy=-30;p._updateLook();assert.ok(Math.abs(p.pitch-(-55*Math.PI/180+0.198))<1e-12);
  p.resetView();assert.equal(p.pitch,0.02);assert.ok(Math.abs(p.yaw+0.66)<1e-12);
  assert.equal(clampCameraPitch(100),65*Math.PI/180);
  input.touchUI=false;input.pointerLocked=false;dx=100;p._updateLook();
  assert.ok(Math.abs(p.yaw+0.805)<1e-12,'unlocked desktop camera gain is unchanged');
  input.pointerLocked=true;dx=100;p._updateLook();
  assert.ok(Math.abs(p.yaw+1.025)<1e-12,'pointer-locked desktop camera gain is unchanged');
});

test('terrain has indexed grid vertices and the surface query matches the actual drawn triangles', () => {
  const t=new Terrain();assert.equal(t.geometry.attributes.position.count,14641);assert.equal(t.geometry.index.count,86400);
  const [x,z]=[17.8,19.05];
  const ray=new Raycaster(new Vector3(x,20,z),new Vector3(0,-1,0));
  const hit=ray.intersectObject(t.mesh)[0];assert.ok(hit);
  assert.ok(Math.abs(hit.point.y-t.getSurfaceHeightAt(x,z))<1e-7);
  assert.equal(BALANCE.survival.oxygenOutside,.32);assert.equal(BALANCE.survival.oxygenNightExtra,.07);
});
