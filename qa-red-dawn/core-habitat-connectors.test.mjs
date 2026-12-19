import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { HabitatLayout } from '../src/gameplay/HabitatLayout.js';
import { createGame } from './harness.mjs';

const baseItems={iron:30,titanium:20,silicon:14,cobalt:8};
function setup({facing=true,space=6,step=0}={}) {
  const flags={flooded:new Set(),blocked:false};
  const {inventory}=createGame();
  inventory.restore({items:baseItems});
  const world={height:(x,z)=>z>23?step:0,submerged:()=>false,flooded:(x,_y,z)=>flags.flooded.has(`${x}:${z}`),blocked:()=>flags.blocked};
  const layout=new HabitatLayout(world);
  for (const [z,turn] of [[20,0],[20+space,facing?2:0]]) for (const kind of ['foundation','shell','seal']) {
    assert(layout.install(kind,{x:14,z,turn,player:{x:22,z}},inventory).ok);
  }
  return {layout,inventory,flags,world};
}
const gap={x:14,z:23,player:{x:14,z:20}};

test('paired dry doors snap a corridor, provide contiguous oxygen shelter and block only its walls',()=>{
  const {layout,inventory}=setup();
  for (const z of [22.38,23,23.62]) assert(!layout.insideSafe({x:14,y:1.65,z}));
  const stock=inventory.serialize();
  const result=layout.install('connector',gap,inventory);
  assert(result.ok,result.reason);
  const c=result.room;
  assert.deepEqual({x:c.x,z:c.z,turn:c.turn,a:c.a,b:c.b},{x:14,z:23,turn:0,a:1,b:2});
  assert.deepEqual(inventory.serialize().items,{...stock.items,iron:stock.items.iron-2,titanium:stock.items.titanium-1,silicon:stock.items.silicon-1});
  for (const z of [22.38,23,23.62]) assert(layout.insideSafe({x:14,y:1.65,z}));
  assert(!layout.insideSafe({x:14,y:2.8,z:23}));
  assert(!layout.insideSafe({x:15.5,y:1.65,z:23}));
  assert.equal(layout.floorAt(14,23,-1),.09);
  assert(!layout.blocks(14,22.2,14,23.85));
  assert(layout.blocks(15.2,23,14.7,23));
  assert(layout.atWall(14.89,23));
  assert(layout.overlaps(14,23,.5));
  assert(!layout.overlaps(18,23,.5));
});

test('misaligned, distant, steep, occupied, flooded and duplicate connectors do not spend materials',()=>{
  for (const cfg of [{facing:false},{space:8},{step:.55}]) {
    const {layout,inventory}=setup(cfg);
    const before=inventory.serialize();
    assert(!layout.install('connector',gap,inventory).ok);
    assert.deepEqual(inventory.serialize(),before);
  }
  const {layout,inventory,flags}=setup();
  const before=inventory.serialize();
  flags.flooded.add('14:20');
  assert.match(layout.install('connector',gap,inventory).reason,/dry/);
  flags.flooded.clear();
  flags.blocked=true;
  assert.match(layout.install('connector',gap,inventory).reason,/objects/);
  flags.blocked=false;
  assert.match(layout.install('connector',{...gap,player:gap},inventory).reason,/Step out/);
  assert.deepEqual(inventory.serialize(),before);
  assert(layout.install('connector',gap,inventory).ok);
  assert.match(layout.install('connector',gap,inventory).reason,/already/);
  flags.flooded.add('14:26');
  assert(!layout.insideSafe({x:14,z:23,y:1.6}));
});

test('old save shape is byte-identical, a real rendered link reloads, and teardown is lossless',()=>{
  const {layout,inventory,world}=setup();
  const newOrder=JSON.stringify(layout.serialize());
  assert.equal(Object.hasOwn(JSON.parse(newOrder),'connectors'),false);
  const restored=new HabitatLayout(world);
  restored.restore(JSON.parse(newOrder));
  // The base layout already normalizes key order during load (id first).
  const old='{"schema":1,"nextId":3,"rooms":[{"id":1,"x":14,"z":20,"y":0.09,"turn":0,"shell":true,"seal":true},{"id":2,"x":14,"z":26,"y":0.09,"turn":2,"shell":true,"seal":true}]}';
  assert.equal(JSON.stringify(restored.serialize()),old);
  const single=JSON.parse(old);
  single.rooms.pop();
  restored.restore(single);
  assert.equal(JSON.stringify(restored.serialize()),JSON.stringify(single));
  const before=inventory.serialize();
  assert(layout.install('connector',gap,inventory).ok);
  const site=new HabitatSite(new THREE.Scene(),world,inventory);
  const record=JSON.parse(JSON.stringify(layout.serialize()));
  site.restore(record);
  assert.deepEqual(site.layout.serialize(),record);
  assert.equal(site.cameraPieces.filter(p=>p.kind==='connector' && p.group.children.every(m=>m.isMesh)).length,1);
  const [c]=site.layout.connectors;
  const [a]=site.layout.rooms;
  assert.match(site.layout.remove(a,'seal',gap.player,inventory).reason,/connector first/);
  assert.match(site.layout.remove(c,'connector',gap,inventory).reason,/Step outside/);
  const paid=inventory.serialize();
  inventory.add('iron',999);
  assert.match(site.layout.remove(c,'connector',{x:16,z:23},inventory).reason,/Make room/);
  assert.deepEqual(site.layout.serialize(),record);
  inventory.restore(paid);
  assert(site.remove({room:c,kind:'connector'},{x:16,z:23}).ok);
  assert.deepEqual(inventory.serialize(),before);
  assert.equal(JSON.stringify(site.layout.serialize()),old);
  site.restore({...record,connectors:[{a:1,b:999},{a:2,b:2}]});
  assert.equal(JSON.stringify(site.layout.serialize()),old);
});
