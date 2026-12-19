import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { EDGE, HABITAT } from '../src/gameplay/HabitatLayout.js';
import { createGame } from './harness.mjs';
const supplies={iron:36,titanium:20,silicon:12,cobalt:8};
const fixture=(turn=0)=>{
  const {inventory}=createGame();
  inventory.restore({items:supplies});
  const world={height:()=>0,submerged:()=>false,blocked:()=>false};
  const site=new HabitatSite(new THREE.Scene(),world,inventory), layout=site.layout;
  const {room}=layout.install('foundation',{x:24,z:24,turn},inventory);
  const source={x:room.x,z:room.z};
  assert(layout.install('shell',source,inventory).ok);
  const yaw=turn*Math.PI/2, fx=Math.round(Math.sin(yaw)), fz=Math.round(Math.cos(yaw));
  const dx=room.x+6*fx, dz=room.z+6*fz;
  const player={x:dx+3*fz,y:1.65,z:dz+3*fx};
  const pose={x:dx,z:dz,player,sourceId:room.id};
  return {inventory,layout,world,site,room,source,pose,player,fx,fz};
};
const ordinary=(room,id)=>({x:room.x,z:room.z,y:.09,turn:room.turn,id,shell:false,seal:false});

test('a snapped extension is one ordinary foundation with the exact cost and opposite yaw in all four orientations',()=>{
  for (let turn=0;turn<4;turn++) {
    const {layout,inventory,source,pose,room}=fixture(turn);
    assert(!layout.install('extension',pose,inventory).ok);
    assert(layout.install('seal',source,inventory).ok);
    const before=inventory.serialize();
    const {ok,room:next}=layout.install('extension',{...pose,turn},inventory);
    assert(ok);
    assert.deepEqual(next,ordinary({x:pose.x,z:pose.z,turn:(turn+2)%4},2));
    assert.equal(HABITAT.foundation.cost,HABITAT.extension.cost);
    assert.deepEqual(inventory.serialize().items,{...before.items,iron:before.items.iron-3,titanium:before.items.titanium-1});
    assert(!next.shell && !next.seal && !layout.connected(room.id));
    assert(!layout.install('extension',pose,inventory).ok);
    assert(!layout.remove(next,'extension',pose.player,inventory).ok);
    assert(layout.remove(next,'foundation',pose.player,inventory).ok);
    assert.deepEqual(inventory.serialize(),before);
  }
});

test('existing placement guards and future connector weather, floor and gap checks preserve materials',()=>{
  const {layout,inventory,world,source,pose,room}=fixture();
  assert(layout.install('seal',source,inventory).ok);
  const check=(reason,extra={})=>{
    const stock=inventory.serialize(), before=layout.serialize();
    assert.match(layout.install('extension',{...pose,...extra},inventory).reason,reason);
    assert.deepEqual(inventory.serialize(),stock);
    assert.deepEqual(layout.serialize(),before);
  };
  check(/Pressure Door/,{sourceId:99});
  check(/near the expansion space/,{player:{x:0,z:0}});
  check(/Step off the foundation footprint/,{player:{x:pose.x,z:pose.z}});
  world.submerged=(x,z)=>x===room.x && z===room.z+3;
  check(/dry gap/);
  world.submerged=()=>false;
  world.flooded=(_x,_y,z)=>z===room.z;
  check(/dry doorway/);
  world.flooded=()=>false;
  world.blocked=(_x,z)=>z===room.z+3;
  check(/future corridor/);
  world.blocked=()=>false;
  world.height=(_x,z)=>z===room.z+3?1:0;
  check(/ground rises/);
  world.height=(_x,z)=>z>=room.z+3.6?.4:0;
  check(/does not match/);
  world.height=()=>0;
  inventory.restore({items:{iron:2,titanium:1}});
  check(/Not enough materials/);
});

test('the actual camera aims through a door from outside, not from behind or through walls',()=>{
  const {site,layout,inventory,room,source,player,pose}=fixture();
  assert(layout.install('seal',source,inventory).ok);
  site.sync();
  const camera=new THREE.PerspectiveCamera();
  const point=(x,y,z,aimX,aimY,aimZ)=>{
    camera.position.set(x,y,z);
    camera.lookAt(aimX,aimY,aimZ);
    camera.updateMatrixWorld(true);
  };
  assert(site.start('extension'));
  point(player.x,player.y,player.z,room.x+.99,1.25,room.z+EDGE);
  assert(!site.preview(camera).ok);
  point(room.x,1.65,room.z-3,room.x,1.25,room.z+EDGE);
  assert(!site.preview(camera).ok);
  point(player.x,player.y,player.z,room.x,1.25,room.z+EDGE);
  const preview=site.preview(camera);
  assert(preview.ok);
  assert(!preview.rotate);
  assert.equal(site.ghost.group.position.z,pose.z);
  site.rotate();
  assert.equal(site.ghost.turn,0);
  assert(site.confirm(camera).ok);
  assert.equal(site.cameraPieces.filter(part=>part.kind==='foundation').length,2);
  assert.equal(site.cameraPieces.filter(part=>part.kind==='extension').length,0);
});

test('reloaded snapped foundation accepts normal shell, door and connector, and dismantles with full recovery',()=>{
  const {site,layout,inventory,pose,source,room,fx,fz}=fixture();
  assert(layout.install('seal',source,inventory).ok);
  const before=inventory.serialize();
  assert(layout.install('extension',pose,inventory).ok);
  const snap=layout.serialize();
  site.restore(JSON.parse(JSON.stringify(snap)));
  const target={...pose,player:undefined};
  const gap={x:room.x+fx*3,z:room.z+fz*3};
  assert(layout.install('shell',target,inventory).ok);
  assert(layout.install('seal',target,inventory).ok);
  const joined=layout.install('connector',gap,inventory);
  assert(joined.ok);
  assert(layout.insideSafe({...gap,y:1.65}));
  const [next]=layout.rooms.slice(-1);
  assert(!layout.remove(next,'foundation',pose.player,inventory).ok);
  assert(layout.remove(joined.room,'connector',pose.player,inventory).ok);
  for (const part of ['seal','shell','foundation']) assert(layout.remove(next,part,pose.player,inventory).ok);
  assert.deepEqual(inventory.serialize(),before);
  assert.equal(layout.rooms.length,1);
  assert.deepEqual(layout.rooms[0],room);
  assert.equal(layout.serialize().connectors,undefined);
});
