import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatLayout,WINDOW } from '../src/gameplay/HabitatLayout.js';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { createGame } from './harness.mjs';

const outside={x:14,y:1.6,z:15};
const target={x:14,z:20,player:outside};
function fixture() {
  const {inventory}=createGame();
  inventory.restore({items:{iron:18,titanium:10,silicon:12,cobalt:6}});
  const world={height:()=>0,submerged:()=>false,blocked:()=>false};
  const layout=new HabitatLayout(world);
  const foundation=layout.install('foundation',target,inventory);
  assert(foundation.ok);
  return {layout,inventory,world,room:foundation.room};
}

test('the transparent pane is an actual rear-wall part; the player and camera cannot pass through',()=>{
  const {layout,world,room,inventory}=fixture();
  assert(!layout.install('window',target,inventory).ok);
  assert(layout.install('shell',target,inventory).ok);
  assert(layout.install('seal',target,inventory).ok);
  const site=new HabitatSite(new THREE.Scene(),world,inventory);
  site.restore(layout.serialize());
  const camera=new THREE.PerspectiveCamera();
  camera.position.set(room.x,room.y+1.55,outside.z);
  camera.lookAt(room.x,room.y+1.55,room.z);
  camera.updateMatrixWorld(true);
  assert.equal(site.pick(camera,8).kind,'shell');
  assert(site.layout.install('window',target,inventory).ok);
  site.sync();
  assert.equal(site.pick(camera,8).kind,'window');
  const pane=site.cameraPieces.find(p=>p.kind==='window').group.children.find(m=>m.material.transparent);
  assert(pane.visible);
  assert(pane.material.opacity>0 && pane.material.opacity<1);
  assert.equal(pane.position.z,WINDOW.rear);
  assert(site.layout.atWall(14,20+WINDOW.rear));
  assert(site.layout.blocks(14,18.3,14,17.3));
  assert(site.layout.insideSafe({x:14,z:18.1,y:1.65}));
  assert(!site.layout.insideSafe({x:14,z:17.3,y:1.65}));
});

test('placing, loading and removing a window is lossless; no-window saves keep the old byte shape',()=>{
  const {layout,room,world,inventory}=fixture();
  assert(layout.install('shell',target,inventory).ok);
  const old=JSON.parse(JSON.stringify(layout.serialize()));
  const expectedOld=JSON.stringify({schema:1,nextId:2,rooms:[{id:1,x:14,z:20,y:.09,turn:0,shell:true,seal:false}]});
  const restored=new HabitatLayout(world);
  restored.restore(old);
  assert.equal(JSON.stringify(restored.serialize()),expectedOld);
  const stock=inventory.serialize();
  assert(!layout.install('window',{...target,player:{x:14,z:20}},inventory).ok);
  assert(layout.install('window',target,inventory).ok);
  const paid=inventory.serialize();
  assert(!layout.install('window',target,inventory).ok);
  assert(!layout.remove(room,'shell',outside,inventory).ok);
  const save=JSON.parse(JSON.stringify(layout.serialize()));
  restored.restore(save);
  assert.deepEqual(restored.serialize(),save);
  const [r]=restored.rooms;
  inventory.add('silicon',999);
  assert.match(restored.remove(r,'window',outside,inventory).reason,/Make room/);
  assert.deepEqual(restored.serialize(),save);
  inventory.restore(paid);
  assert(restored.remove(r,'window',outside,inventory).ok);
  assert.deepEqual(inventory.serialize(),stock);
  assert.equal(JSON.stringify(restored.serialize()),expectedOld);
});
