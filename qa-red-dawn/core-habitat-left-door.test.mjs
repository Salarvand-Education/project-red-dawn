import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { HABITAT } from '../src/gameplay/HabitatLayout.js';
import { createGame } from './harness.mjs';
const fixture=(turn=0)=>{
  const {inventory}=createGame();
  inventory.restore({items:{iron:18,titanium:12,silicon:16,cobalt:12}});
  const world={height:()=>0,submerged:()=>false,blocked:()=>false,flooded:()=>false};
  const site=new HabitatSite(new THREE.Scene(),world,inventory),layout=site.layout;
  const place={x:26,z:22,turn};
  const {room}=layout.install('foundation',place,inventory);
  assert(layout.install('shell',place,inventory).ok);
  const outside={x:22.1,y:1.7,z:22};
  return {inventory,world,site,layout,room,place,outside};
};
const local=(room,x,z)=>({x:room.x+x*Math.cos(room.turn*Math.PI/2)+z*Math.sin(room.turn*Math.PI/2),
  z:room.z-x*Math.sin(room.turn*Math.PI/2)+z*Math.cos(room.turn*Math.PI/2)});

test('a second pressure door depends on the front seal and preserves stock and other attachments',()=>{
  const {layout,inventory,world,site,room,place,outside}=fixture();
  const before=inventory.serialize();
  assert.match(layout.install('leftDoor',place,inventory).reason,/front Pressure Door/);
  assert.deepEqual(inventory.serialize(),before);
  for(const part of ['seal','window','locker','lamp']) assert(layout.install(part,place,inventory).ok);
  room.locker.field_ration=2;
  site.restore(layout.serialize());
  const [current]=layout.rooms;
  const original=JSON.stringify(layout.serialize()), stock=inventory.serialize();
  assert(layout.install('leftDoor',{...place,player:outside},inventory).ok);
  assert.deepEqual(inventory.serialize().items,{...stock.items,silicon:stock.items.silicon-2,cobalt:stock.items.cobalt-1});
  assert.deepEqual(HABITAT.leftDoor.cost,HABITAT.seal.cost);
  assert(!layout.install('leftDoor',place,inventory).ok);
  assert(!layout.remove(current,'seal',outside,inventory).ok);
  assert(!layout.remove(current,'shell',outside,inventory).ok);
  assert(layout.insideSafe({x:place.x,y:1.6,z:place.z}));
  assert(!layout.insideSafe(outside));
  world.flooded=()=>true;
  assert(!layout.insideSafe({x:place.x,y:1.6,z:place.z}));
  const powered=layout.serialize(), paid=inventory.serialize();
  site.restore(JSON.parse(JSON.stringify(powered)));
  const restored=layout.rooms[0];
  assert(restored.leftDoor);
  assert.deepEqual(restored.locker,{field_ration:2});
  assert(restored.window && restored.lamp);
  assert.deepEqual(layout.serialize(),powered);
  assert(!site.remove({room:restored,kind:'leftDoor'},{...place,y:1.7}).ok);
  inventory.add('silicon',999);
  assert(!site.remove({room:restored,kind:'leftDoor'},outside).ok);
  assert.deepEqual(layout.serialize(),powered);
  inventory.restore(paid);
  assert(site.remove({room:restored,kind:'leftDoor'},outside).ok);
  assert.equal(JSON.stringify(layout.serialize()),original);
  assert.deepEqual(inventory.serialize(),stock);
  layout.restore({...powered,rooms:[{...powered.rooms[0],seal:false}]});
  assert(!Object.hasOwn(layout.rooms[0],'leftDoor'));
});

test('rotating the habitat opens only its left center and closes it again on refund',()=>{
  for(let turn=0;turn<4;turn++) {
    const {layout,inventory,room,place}=fixture(turn);
    const cross=(z,sign=-1)=>{
      const start=local(room,sign*3.1,z), end=local(room,sign*1.86,z);
      return layout.blocks(start.x,start.z,end.x,end.z);
    };
    assert(layout.install('seal',place,inventory).ok);
    assert(cross(0));
    assert(layout.install('leftDoor',place,inventory).ok);
    assert(!cross(0));
    assert(cross(1.4));
    assert(cross(-1.4));
    assert(cross(0,1));
    const opening=local(room,-2.32,0);
    assert(!layout.atWall(opening.x,opening.z));
    assert(layout.remove(room,'leftDoor',{...local(room,-3.1,0),y:1.7},inventory).ok);
    assert(cross(0));
    assert(layout.atWall(opening.x,opening.z));
  }
});

test('the real camera ray sees the wall before fit, a frame target and open center after fit, and no hole after refund',()=>{
  const {layout,inventory,site,room,place}=fixture();
  const camera=new THREE.PerspectiveCamera();
  const face=z=>{
    camera.position.set(room.x-4,1.7,z);
    camera.lookAt(room.x,1.7,z);
    camera.updateMatrixWorld(true);
    return site.pick(camera,6.5);
  };
  assert(layout.install('seal',place,inventory).ok);
  site.sync();
  assert.equal(face(room.z).kind,'shell');
  assert(layout.install('leftDoor',place,inventory).ok);
  site.sync();
  assert.equal(face(room.z+.87).kind,'leftDoor');
  const open=face(room.z);
  assert(!open || open.distance>3.6);
  const front=site.cameraPieces.find(part=>part.kind==='seal');
  assert(front && site.cameraPieces.some(part=>part.kind==='leftDoor'));
  assert(site.remove({room,kind:'leftDoor'},{x:room.x-4,y:1.7,z:room.z}).ok);
  assert.equal(face(room.z).kind,'shell');
});
