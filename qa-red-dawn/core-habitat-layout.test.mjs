import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatLayout } from '../src/gameplay/HabitatLayout.js';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { createGame } from './harness.mjs';

const fixture = () => {
  const {inventory}=createGame();
  inventory.restore({items:{iron:15,titanium:10,silicon:10,cobalt:8}});
  const flags={flooded:false,wet:false,blocked:false};
  const world={height:()=>0,submerged:()=>flags.wet,flooded:()=>flags.flooded,blocked:()=>flags.blocked};
  return {inventory,flags,world,layout:new HabitatLayout(world)};
};
const outside={x:14,y:1.7,z:26};
const pose={x:14,z:20,player:outside};

test('one dry room snaps foundation, walls and doorway, validates occupancy and gives passive shelter', () => {
  const {inventory,layout,flags}=fixture();
  assert.equal(layout.install('shell',pose,inventory).ok,false);
  const f=layout.install('foundation',{...pose,x:14.3},inventory);
  assert(f.ok);
  assert.equal(f.room.x,14);
  assert.equal(layout.floorAt(14,20,-1),.09);
  assert(!layout.insideSafe({x:14,y:1.7,z:20}));
  assert(layout.install('shell',pose,inventory).ok);
  assert(!layout.insideSafe({x:14,y:1.7,z:20}));
  assert.equal(layout.install('seal',{...pose,player:{x:14,y:1.7,z:20}},inventory).ok,false);
  assert(layout.install('seal',pose,inventory).ok);
  assert(layout.insideSafe({x:14,y:1.7,z:20}));
  assert(!layout.insideSafe({x:14,y:4,z:20}));
  assert(!layout.insideSafe({x:14,y:1.7,z:23}));
  flags.flooded=true;
  assert(!layout.insideSafe({x:14,y:1.7,z:20}));
});

test('walls cannot be crossed, portal works on its rotated axis, and the camera models are real meshes', () => {
  const { inventory,world }=fixture();
  const site=new HabitatSite(new THREE.Scene(),world,inventory);
  const layout=site.layout;
  assert(layout.install('foundation',{...pose,turn:1},inventory).ok);
  assert(layout.install('shell',pose,inventory).ok);
  assert(layout.install('seal',pose,inventory).ok);
  site.sync();
  assert.equal(site.cameraPieces.length,3);
  assert(site.cameraPieces.every(part => part.group.children.every(mesh => mesh.isMesh)));
  assert(layout.blocks(14,23,14,21.8));
  assert(!layout.blocks(17,20,16,20));
  assert(layout.blocks(17,21.5,16,21.5));
  const camera=new THREE.PerspectiveCamera();
  camera.position.set(14,1.7,24);
  camera.lookAt(14,1.7,20);
  camera.updateMatrixWorld(true);
  assert.equal(site.pick(camera,6).kind,'shell');
});

test('refunds are lossless through JSON save/reload; occupied, attached and capped pieces cannot disappear', () => {
  const { inventory,layout,world }=fixture();
  const original=inventory.serialize();
  assert(layout.install('foundation',pose,inventory).ok);
  assert(layout.install('shell',pose,inventory).ok);
  assert(layout.install('seal',pose,inventory).ok);
  const snapshot=JSON.parse(JSON.stringify(layout.serialize()));
  const next=new HabitatLayout(world);
  next.restore(snapshot);
  assert.deepEqual(next.serialize(),snapshot);
  const [r]=next.rooms;
  const carried=inventory.serialize();
  assert(!next.remove(r,'foundation',outside,inventory).ok);
  assert(!next.remove(r,'shell',outside,inventory).ok);
  assert(!next.remove(r,'seal',{x:14,z:20},inventory).ok);
  assert.deepEqual(inventory.serialize(),carried);
  inventory.add('cobalt',999);
  assert(!next.remove(r,'seal',outside,inventory).ok);
  assert.deepEqual(next.serialize(),snapshot);
  inventory.restore(carried);
  for (const kind of ['seal','shell','foundation']) assert(next.remove(r,kind,outside,inventory).ok);
  assert.equal(next.serialize(),undefined);
  assert.deepEqual(inventory.serialize(),original);
});

test('bad ground, collision, duplicate placements, and corrupt placement restores are rejected', () => {
  const {inventory,layout,flags,world}=fixture();
  flags.wet=true;
  assert.match(layout.install('foundation',pose,inventory).reason,/dry/);
  flags.wet=false; flags.blocked=true;
  assert.match(layout.install('foundation',pose,inventory).reason,/objects/);
  flags.blocked=false;
  assert(layout.install('foundation',pose,inventory).ok);
  assert.match(layout.install('foundation',pose,inventory).reason,/another habitat/);
  const corrupt={schema:1,rooms:[{id:3,x:14,z:20,y:900,turn:0,shell:true,seal:true}]};
  const restored=new HabitatLayout(world);
  restored.restore(corrupt);
  assert.equal(restored.serialize(),undefined);
});
