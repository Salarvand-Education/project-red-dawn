import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { EDGE, LOCKER } from '../src/gameplay/HabitatLayout.js';
import { LOCKER_CAPACITY, restoreLocker } from '../src/gameplay/HabitatLocker.js';
import { createGame } from './harness.mjs';

const outside={x:14,y:1.6,z:15};
const inside={x:14,y:1.6,z:20+LOCKER.z};
const pose={x:14,z:20,player:outside};
function fixture({shell=true}={}) {
  const {inventory,bus}=createGame();
  inventory.restore({items:{iron:44,titanium:12,silicon:13,water_bottle:3,field_ration:2}});
  const world={height:()=>0,submerged:()=>false,blocked:()=>false};
  const site=new HabitatSite(new THREE.Scene(),world,inventory);
  const {room}=site.layout.install('foundation',pose,inventory);
  if (shell) assert(site.layout.install('shell',pose,inventory).ok);
  return {site,inventory,bus,room,layout:site.layout};
}

test('locker is one installed solid object with an actual inside-only use target',()=>{
  const {site,inventory,room,layout}=fixture({shell:false});
  const before=inventory.serialize();
  assert.match(layout.install('locker',pose,inventory).reason,/Fit a Habitat Room/);
  assert.deepEqual(inventory.serialize(),before);
  assert(layout.install('shell',pose,inventory).ok);
  assert(!layout.install('locker',{...pose,player:inside},inventory).ok);
  const ordinary=JSON.stringify(layout.serialize());
  assert(layout.install('locker',pose,inventory).ok);
  assert(!layout.install('locker',pose,inventory).ok);
  assert(!layout.remove(room,'shell',outside,inventory).ok);
  site.sync();
  const camera=new THREE.PerspectiveCamera();
  camera.position.set(inside.x,inside.y,inside.z);
  camera.lookAt(room.x+LOCKER.x,inside.y,inside.z);
  camera.updateMatrixWorld(true);
  assert.equal(site.pick(camera,6.5).kind,'locker');
  camera.position.x=room.x+EDGE+1;
  camera.lookAt(room.x,inside.y,inside.z);
  camera.updateMatrixWorld(true);
  assert.equal(site.pick(camera,6.5).kind,'shell');
  assert.equal(site.lockerStatus(room,outside),null);
  assert.equal(site.lockerStatus(room,{...inside,y:5}),null);
  assert.equal(site.lockerTransfer(room,outside,'deposit','water_bottle',1).ok,false);
  assert.equal(site.remove({room,kind:'locker'},outside).ok,false);
  assert(layout.atWall(room.x+LOCKER.x,inside.z));
  assert(layout.blocks(room.x+1.35,inside.z,room.x+LOCKER.x,inside.z));
  assert(!layout.blocks(room.x,room.z+1,room.x,room.z+3));
  assert(site.remove({room,kind:'locker'},inside).ok);
  assert.equal(JSON.stringify(layout.serialize()),ordinary);
});

test('capacity, stock, suit balance and action validation are all-or-nothing',()=>{
  const {site,layout,inventory,bus,room}=fixture();
  assert(layout.install('locker',pose,inventory).ok);
  const seen=[];
  const transfer=(direction,id,n) => site.lockerTransfer(room,inside,direction,id,n);
  bus.on('inventory:changed',()=>seen.push([inventory.count('water_bottle'),site.lockerStatus(room,inside).items.water_bottle??0]));
  assert(transfer('deposit','water_bottle',2).ok);
  assert.deepEqual(seen,[[1,2]]);
  assert(transfer('deposit','iron',LOCKER_CAPACITY-2).ok);
  const packed=layout.serialize(), suit=inventory.serialize();
  assert.equal(transfer('deposit','silicon',1).ok,false);
  for (const [action,id,count] of [['withdraw','water_bottle',3],['withdraw','__proto__',1],['deposit',[] ,1],['deposit','silicon',0],['withdraw','iron',1.5],['take','iron',1],['withdraw','iron',Infinity]]) {
    assert.equal(transfer(action,id,count).ok,false);
  }
  assert.deepEqual(inventory.serialize(),suit);
  assert.deepEqual(layout.serialize(),packed);
  assert(!site.remove({room,kind:'locker'},inside).ok);
  inventory.add('water_bottle',999);
  const full=inventory.serialize();
  assert.match(transfer('withdraw','water_bottle',2).reason,/Make room/);
  assert.deepEqual(inventory.serialize(),full);
  assert.deepEqual(layout.serialize(),packed);
  assert(inventory.remove('water_bottle',999));
  assert(transfer('withdraw','water_bottle',2).ok);
  assert.equal(inventory.count('water_bottle'),2);
  assert.equal(site.lockerStatus(room,inside).used,LOCKER_CAPACITY-2);
  assert(transfer('withdraw','iron',LOCKER_CAPACITY-2).ok);
  const empty=inventory.serialize();
  assert.match(transfer('deposit','water_bottle',3).reason,/Not enough items/);
  assert.deepEqual(inventory.serialize(),empty);
  assert.deepEqual(room.locker,{});
  inventory.add('iron',999);
  const refundBlocked=inventory.serialize();
  assert.match(site.remove({room,kind:'locker'},inside).reason,/Make room/);
  assert.deepEqual(inventory.serialize(),refundBlocked);
  assert.deepEqual(room.locker,{});
  inventory.restore(empty);
  assert(site.remove({room,kind:'locker'},inside).ok);
  assert.deepEqual(inventory.serialize().items,{...empty.items,iron:empty.items.iron+2,titanium:empty.items.titanium+1});
});

test('stock survives restart, snapshots have no mutable aliases and removed/stale lockers cannot be accessed',()=>{
  const {site,layout,inventory}=fixture();
  site.restore(layout.serialize()); // Normalize field order as the pinned restore already does.
  const [room]=layout.rooms;
  const baseline=JSON.stringify(layout.serialize());
  assert(layout.install('locker',pose,inventory).ok);
  assert(site.lockerTransfer(room,inside,'deposit','field_ration',2).ok);
  const save=layout.serialize(), view=site.lockerStatus(room,inside);
  view.items.field_ration=99;
  assert.equal(room.locker.field_ration,2);
  assert(site.lockerTransfer(room,inside,'deposit','silicon',3).ok);
  assert.deepEqual(save.rooms[0].locker,{field_ration:2});
  const final=layout.serialize();
  site.restore(JSON.parse(JSON.stringify(final)));
  assert(!site.lockerTransfer(room,inside,'withdraw','field_ration',1).ok);
  const active=site.layout.rooms[0];
  assert.deepEqual(active.locker,{silicon:3,field_ration:2});
  assert(!Object.hasOwn(site.layout.rooms[0],'window'));
  assert(site.lockerTransfer(active,inside,'withdraw','field_ration',2).ok);
  assert(site.lockerTransfer(active,inside,'withdraw','silicon',3).ok);
  assert(site.remove({room:active,kind:'locker'},inside).ok);
  assert.equal(JSON.stringify(layout.serialize()),baseline);
});

test('restore limits malformed locker data to known whole-item stock under capacity',()=>{
  assert.equal(restoreLocker(null),undefined);
  assert.equal(restoreLocker(['iron']),undefined);
  assert.deepEqual(restoreLocker(JSON.parse('{"iron":20,"silicon":6,"water_bottle":3,"unknown":5,"__proto__":8}')),{iron:20,silicon:4});
  assert.deepEqual(restoreLocker({iron:-3,titanium:'4',silicon:2.5,water_bottle:1}),{water_bottle:1});
  const {layout}=fixture({shell:false});
  const save=layout.serialize();
  layout.restore({...save,rooms:[{...save.rooms[0],locker:{iron:5}}]});
  assert(!Object.hasOwn(layout.rooms[0],'locker'));
});
