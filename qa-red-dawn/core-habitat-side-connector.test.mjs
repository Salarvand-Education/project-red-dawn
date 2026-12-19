import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { HABITAT } from '../src/gameplay/HabitatLayout.js';
import { createGame } from './harness.mjs';
const R=(id,x,z,turn,optional={})=>({id,x,z,y:.09,turn,shell:true,seal:true,...optional});
const base={schema:1,nextId:4,rooms:[R(1,26,24,0,{leftDoor:true}),R(2,26,30,2),R(3,20,24,1)],connectors:[{a:1,b:2}]};
const pose={x:23,z:24,player:{x:23,y:1.7,z:20}};
const fixture=(data=base)=>{
  const {inventory}=createGame();
  inventory.restore({items:{iron:18,titanium:12,silicon:13}});
  const world={height:()=>0,submerged:()=>false,blocked:()=>false,flooded:()=>false};
  const site=new HabitatSite(new THREE.Scene(),world,inventory);
  site.restore(data);
  return {site,layout:site.layout,inventory,world};
};

test('independent front and left links coexist; old front rows serialize unchanged and refund is exact',()=>{
  const {site,layout,inventory}=fixture();
  const before=JSON.stringify(layout.serialize()), stock=inventory.serialize();
  assert.equal(before,JSON.stringify(base));
  assert.equal(HABITAT.connector.cost,HABITAT.branchConnector.cost);
  assert(layout.connected(1));
  assert(!layout.connected(1,'left'));
  const placed=layout.install('branchConnector',pose,inventory);
  assert(placed.ok);
  assert.deepEqual(layout.serialize(),{...base,branchLinks:[{a:1,b:3}]});
  assert.deepEqual(inventory.serialize().items,{iron:16,titanium:11,silicon:12});
  assert(layout.connected(1));
  assert(layout.connected(1,'left'));
  assert(layout.connected(3));
  assert(!layout.connected(3,'left'));
  assert.match(layout.install('branchConnector',pose,inventory).reason,/already has a connector/);
  const [center,,west]=layout.rooms;
  assert.match(layout.remove(center,'leftDoor',pose.player,inventory).reason,/attached side connector/);
  assert.match(layout.remove(west,'seal',pose.player,inventory).reason,/attached connector/);
  assert(!layout.remove(placed.room,'connector',pose.player,inventory).ok);
  site.sync();
  const camera=new THREE.PerspectiveCamera();
  camera.position.set(pose.player.x,pose.player.y,pose.player.z);
  camera.lookAt(pose.x,pose.player.y,pose.z);
  camera.updateMatrixWorld(true);
  const pick=site.pick(camera,6.5);
  assert.equal(pick.kind,'branchConnector');
  assert(site.remove(pick,pose.player).ok);
  assert.deepEqual(inventory.serialize(),stock);
  assert.equal(JSON.stringify(layout.serialize()),before);
  assert(layout.connected(1));
  assert(!layout.connected(1,'left'));
});

test('same rotated short geometry and oxygen stay valid across both branches independently',()=>{
  const {layout,world,inventory}=fixture();
  assert(layout.install('branchConnector',pose,inventory).ok);
  assert(!layout.blocks(22.16,24,23.83,24));
  assert(layout.blocks(23,24,23,25.3));
  assert(layout.blocks(23,24,23,22.7));
  assert(layout.insideSafe({x:23,y:1.7,z:24}));
  assert(layout.insideSafe({x:26,y:1.7,z:27}));
  assert(!layout.insideSafe({x:23,y:1.7,z:25.15}));
  world.flooded=x=>x===23;
  assert(!layout.insideSafe({x:23,y:1.7,z:24}));
  assert(layout.insideSafe({x:26,y:1.7,z:27}));
  const saved=JSON.parse(JSON.stringify(layout.serialize()));
  layout.restore(saved);
  assert.deepEqual(layout.serialize(),saved);
  assert(!layout.insideSafe({x:23,y:1.7,z:24}));
  world.flooded=()=>false;
  assert(layout.insideSafe({x:23,y:1.7,z:24}));
});

test('invalid side sockets, peer geometry, flooding and occupancy never spend materials or drop legacy links',()=>{
  const {layout,world,inventory}=fixture();
  const invalidSnapshots=[
    {...base,rooms:base.rooms.map(r=>r.id===1?{...r,leftDoor:false}:r),branchLinks:[{a:1,b:3}]},
    {...base,rooms:base.rooms.map(r=>r.id===3?{...r,turn:3}:r),branchLinks:[{a:1,b:3}]},
    {...base,branchLinks:[{a:1,b:1},{a:1,b:99},{a:3,b:1},{a:1,b:2},null]},
  ];
  for(const data of invalidSnapshots) {
    layout.restore(data);
    assert.deepEqual(layout.serialize().connectors,base.connectors);
    assert(!Object.hasOwn(layout.serialize(),'branchLinks'));
  }
  layout.restore({...base,branchLinks:[{a:1,b:3},{a:1,b:3}]});
  assert.deepEqual(layout.serialize().branchLinks,[{a:1,b:3}]);
  layout.restore(base);
  const stock=inventory.serialize();
  world.flooded=x=>x===23;
  assert.match(layout.install('branchConnector',pose,inventory).reason,/dry/);
  world.flooded=()=>false;
  world.blocked=x=>x===23;
  assert.match(layout.install('branchConnector',pose,inventory).reason,/Clear existing objects/);
  assert.deepEqual(inventory.serialize(),stock);
  assert.deepEqual(layout.serialize(),base);
  world.blocked=()=>false;
  assert.match(layout.install('branchConnector',{...pose,player:{x:23,z:24}},inventory).reason,/Step out/);
});

test('side source may have a higher id; restore preserves legacy precedence when the target front is already used',()=>{
  const data={schema:1,nextId:5,rooms:[R(1,20,24,1),R(2,26,24,3),R(4,20,30,1,{leftDoor:true})],connectors:[{a:1,b:2}],branchLinks:[{a:4,b:1}]};
  // A fabricated secondary row must never steal an existing legacy front port.
  const {layout,inventory}=fixture(data);
  assert.deepEqual(layout.serialize().connectors,[{a:1,b:2}]);
  assert(!layout.serialize().branchLinks);
  const reversed={...base,rooms:base.rooms.map(r=>r.id===1?{...r,id:4}:r),connectors:[],nextId:5};
  layout.restore(reversed);
  assert(layout.install('branchConnector',pose,inventory).ok);
  assert.deepEqual(layout.serialize().branchLinks,[{a:4,b:3}]);
});
