import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HABITAT_LAMP, EDGE } from '../src/gameplay/HabitatLayout.js';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { createGame } from './harness.mjs';
const world={height:()=>0,submerged:()=>false,blocked:()=>false};
function fixture() {
  const {inventory}=createGame();
  inventory.restore({items:{iron:20,titanium:12,silicon:18,cobalt:7}});
  const scene=new THREE.Scene(), site=new HabitatSite(scene,world,inventory), layout=site.layout;
  const outside={x:14,y:1.68,z:23.15};
  const target={x:14,z:20,player:outside};
  const {room}=layout.install('foundation',target,inventory);
  return {inventory,layout,room,scene,site,target,outside};
}
const lights=scene=>{ const matches=[]; scene.traverse(m=>{if(m.isSpotLight)matches.push(m);}); return matches; };

test('a mounted fixture, but not its build preview, casts an actual downward cone inside the room',()=>{
  const {inventory,layout,room,scene,site,target,outside}=fixture();
  assert.equal(lights(scene).length,0);
  assert(!layout.install('lamp',target,inventory).ok);
  assert(layout.install('shell',target,inventory).ok);
  const camera=new THREE.PerspectiveCamera();
  camera.position.set(outside.x,outside.y,outside.z);
  camera.lookAt(room.x,room.y+HABITAT_LAMP.lensY,room.z+HABITAT_LAMP.z);
  camera.updateMatrixWorld(true);
  assert(site.start('lamp'));
  assert.equal(lights(scene).length,0);
  assert(site.confirm(camera).ok);
  assert.equal(site.pick(camera,6.5).kind,'lamp');
  const [spot]=lights(scene);
  assert(spot && spot.intensity>0);
  assert(spot.position.y>spot.target.position.y);
  assert.equal(spot.position.z,spot.target.position.z);
  const atFloor=(HABITAT_LAMP.lensY-.045)*Math.tan(spot.angle);
  assert(HABITAT_LAMP.z+atFloor<EDGE);
  assert(site.remove({room,kind:'lamp'},outside).ok);
  assert.equal(lights(scene).length,0);
});

test('ceiling light is a reversible optional save field and refunds exactly on removal',()=>{
  const {inventory,layout,scene,site,target,outside}=fixture();
  assert(layout.install('shell',target,inventory).ok);
  assert(layout.install('window',target,inventory).ok);
  site.restore(layout.serialize());
  const original=JSON.stringify(layout.serialize()), before=inventory.serialize();
  const room=layout.rooms[0];
  assert(!layout.install('lamp',{...target,player:{x:room.x,z:room.z}},inventory).ok);
  assert(layout.install('lamp',target,inventory).ok);
  const paid=inventory.serialize();
  assert.deepEqual(paid.items,{...before.items,silicon:before.items.silicon-2,cobalt:before.items.cobalt-1});
  assert(!layout.install('lamp',target,inventory).ok);
  assert(!layout.remove(room,'shell',outside,inventory).ok);
  const save=JSON.parse(JSON.stringify(layout.serialize()));
  assert.equal(save.rooms[0].lamp,true);
  site.restore(save);
  const restored=layout.rooms[0];
  assert.equal(lights(scene).length,1);
  assert(restored.window);
  inventory.add('silicon',999);
  assert(!site.remove({room:restored,kind:'lamp'},outside).ok);
  assert(restored.lamp);
  assert.equal(lights(scene).length,1);
  inventory.restore(paid);
  assert(site.remove({room:restored,kind:'lamp'},outside).ok);
  assert.equal(JSON.stringify(layout.serialize()),original);
  assert.deepEqual(inventory.serialize(),before);
});

test('the render cost is bounded on restore and install, and no lamp is accepted without a shell',()=>{
  const {inventory,layout}=fixture();
  const rooms=[];
  for (let id=1; id<=HABITAT_LAMP.limit+1; id++) {
    rooms.push({id,x:14+(id%5)*6,z:14+Math.floor(id/5)*6,y:.09,turn:id%4,shell:true,seal:false,lamp:true});
  }
  const last=rooms.at(-1);
  layout.restore({schema:1,rooms});
  assert.equal(layout.rooms.filter(r=>r.lamp).length,HABITAT_LAMP.limit);
  const player={x:last.x+4,z:last.z};
  assert.match(layout.install('lamp',{...last,player},inventory).reason,/limit/);
  const first=layout.rooms[0];
  assert(layout.remove(first,'lamp',{x:first.x-4,z:first.z},inventory).ok);
  assert(layout.install('lamp',{...last,player},inventory).ok);
  layout.restore({schema:1,rooms:[{...last,shell:false}]});
  assert(!Object.hasOwn(layout.rooms[0],'lamp'));
  layout.restore({schema:1,rooms:[{...last,lamp:1}]});
  assert(!Object.hasOwn(layout.rooms[0],'lamp'));
});
