import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { HABITAT, roomLocal } from '../src/gameplay/HabitatLayout.js';
import { VERTICAL, verticalSupports } from '../src/gameplay/HabitatVerticalRuntime.js';
import { Player } from '../src/player/Player.js';
import { createCameraCollision } from '../src/world/CameraCollision.js';
import { createGame } from './harness.mjs';

const R=(id,x,z,turn,optional={})=>({id,x,z,y:.09,turn,shell:true,seal:true,...optional});
const base={schema:1,nextId:4,rooms:[R(1,26,24,0,{window:true,locker:{ice:2},leftDoor:true}),R(2,26,30,2),R(3,20,24,1)],
  connectors:[{a:1,b:2}],branchLinks:[{a:1,b:3}]};
const stock={iron:24,titanium:20,silicon:14,cobalt:8};
const pose={x:26,z:24,sourceId:1,player:{x:26,y:1.7,z:19}};
const fixture=(data=base)=>{
  const {inventory,bus}=createGame();
  inventory.restore({items:stock});
  const scene=new THREE.Scene();
  const habitatWorld={height:()=>0,submerged:()=>false,blocked:()=>false,flooded:()=>false};
  const site=new HabitatSite(scene,habitatWorld,inventory);
  site.restore(data);
  const layout=site.layout, terrain={getHeightAt:()=>0}, pod={getFloorHeightAt:(_x,_z,h)=>h};
  const ground=(x,z)=>layout.floorAt(x,z,0);
  const world={getGroundHeightAt:ground,usesHabitatHeight:(x,z)=>Boolean(layout.stackAt(x,z)),
    walkHabitat:(x,z,y)=>layout.stackWalk(x,z,y,ground(x,z)),
    landHabitat:(x,z,from,to)=>layout.stackLand(x,z,from,to,ground(x,z)),
    habitatAirClear:(x,z,y)=>layout.stackAirClear(x,z,y), blocksMove:layout.blocks.bind(layout),
    resolveCamera:createCameraCollision(terrain,pod,{group:new THREE.Group()},{meshes:[]},()=>site.cameraPieces)};
  const input={x:0,y:0,jump:false,
    getMove(out){out.x=this.x;out.y=this.y;}, consumeLook(out){out.x=0;out.y=0;},
    isSprinting(){return false;}, isJumpHeld(){return false;},
    consume(key){const ok=key==='jump' && this.jump;this.jump=false;return ok;}};
  const camera=new THREE.PerspectiveCamera(70,16/9,.15,120), player=new Player(camera,input,bus,world);
  function hold(x,y,n=90) {
    input.x=x; input.y=y;
    const samples=[];
    for(let i=0;i<n;i++) { player.update(1/60); samples.push([player.position.clone(),camera.position.clone(),player.grounded]); }
    return samples;
  }
  return {layout,inventory,habitatWorld,site,player,camera,hold,input};
};

function attach(f) {
  assert(f.layout.install('upper',pose,f.inventory).ok);
  assert(f.layout.install('stair',pose,f.inventory).ok);
  f.site.sync();
}
const close=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} != ${b}`);

test('support, dry/wet, occupancy and ceiling clearance gates are atomic; v1 lower rows survive',()=>{
  const f=fixture(); const {layout,inventory,habitatWorld}=f;
  assert.equal(JSON.stringify(layout.serialize()),JSON.stringify(base));
  assert.match(layout.install('upper',{...pose,sourceId:9},inventory).reason,/supported/);
  assert.match(layout.install('stair',pose,inventory).reason,/Upper Habitat Room/);
  habitatWorld.blocked=()=>true;
  assert.match(layout.install('upper',pose,inventory).reason,/Clear objects/);
  habitatWorld.blocked=()=>false;
  assert.match(layout.install('upper',{...pose,player:{x:26,y:4,z:24}},inventory).reason,/Step outside/);
  habitatWorld.flooded=()=>true;
  assert.match(layout.install('upper',pose,inventory).reason,/dry/);
  habitatWorld.flooded=()=>false;
  assert.deepEqual(inventory.items,stock);
  assert(layout.install('upper',pose,inventory).ok);
  assert.deepEqual(layout.serialize(),{...base,vertical:[{supportId:1}]});
  assert( verticalSupports(false,0,0).some(part=>part.kind==='deck') );
  assert.match(layout.install('upper',pose,inventory).reason,/occupied/);
  const lower=layout.rooms[0];
  lower.seal=false;
  assert.match(layout.install('stair',pose,inventory).reason,/Pressure Door/);
  lower.seal=true;
  lower.lamp=true;
  const before=inventory.serialize();
  assert.match(layout.install('stair',pose,inventory).reason,/ceiling light/);
  assert.deepEqual(inventory.serialize(),before);
  delete lower.lamp;
  assert(layout.install('stair',pose,inventory).ok);
  assert(!verticalSupports(true,0,0).some(part=>part.kind==='deck'));
  assert.match(layout.install('lamp',pose,inventory).reason,/occupy the ceiling mount/);
  assert.match(layout.remove(lower,'shell',pose.player,inventory).reason,/upper room first/);
  assert.match(layout.remove(lower,'upper',pose.player,inventory).reason,/stairs before/);
  assert.match(layout.remove(lower,'seal',pose.player,inventory).reason,/stairs before/);
  assert.match(layout.remove(lower,'stair',{x:26,y:4,z:24},inventory).reason,/clear both decks/);
  const stockAfter=Object.assign({},inventory.items);
  inventory.add('iron',999);
  assert.match(layout.remove(lower,'stair',pose.player,inventory).reason,/Make room/);
  assert.deepEqual(layout.serialize().vertical,[{supportId:1,stair:true}]);
  inventory.remove('iron',999-stockAfter.iron);
  assert(layout.remove(lower,'stair',pose.player,inventory).ok);
  assert(verticalSupports(false,0,0).some(part=>part.kind==='deck'));
  assert(layout.remove(lower,'upper',pose.player,inventory).ok);
  assert.deepEqual(inventory.items,stock);
  assert.deepEqual(layout.serialize(),base);
  assert.deepEqual(HABITAT.stair.cost,{iron:3,titanium:2,cobalt:1});
});

test('real Player and camera climb a bounded switchback, avoid a rail shortcut, land a jump, and return across the lower deck',()=>{
  const f=fixture(); attach(f); const {player,camera,hold,layout,input}=f;
  const r=layout.rooms[0];
  player.setPose({x:r.x-.57,z:r.z+2.75,yaw:0,pitch:0});
  close(player.position.y,r.y);
  hold(0,1,30);
  assert(player.position.y>r.y && player.position.y<r.y+1.59);
  hold(1,0,16);
  assert(player.position.x<r.x-.20,'the rail must block a shortcut');
  const lower=hold(0,1,75);
  close(player.position.y,r.y+1.59);
  assert(lower.every(([p,c])=>Math.abs(c.y-p.y-1.7)<.35));
  assert(player.position.z<r.z-.98);
  hold(1,0,65);
  assert(player.position.x>r.x+.30);
  const upper=hold(0,-1,70);
  close(player.position.y,r.y+VERTICAL.rise);
  assert(upper.every(([p,c])=>Math.abs(c.y-p.y-1.7)<.35));
  assert(player.position.z>r.z+1.52);
  assert.equal(layout.saveElevation(player.position,player.grounded).level,'upper');
  assert(layout.insideSafe(camera.position,player.position));
  input.jump=true;
  const arc=hold(0,0,72), roof=r.y+VERTICAL.rise+VERTICAL.upperRoof;
  assert(arc.some(([p])=>p.y>r.y+VERTICAL.rise+.20));
  assert(arc.every(([p])=>p.y+VERTICAL.head<=roof+1e-6));
  close(player.position.y,r.y+VERTICAL.rise);
  assert(player.grounded);
  hold(0,1,80); close(player.position.y,r.y+1.59);
  hold(-1,0,60); hold(0,-1,65);
  close(player.position.y,r.y);
  assert.equal(layout.saveElevation(player.position,player.grounded),undefined);
  player.setPose({x:r.x+1.7,z:r.z+1.7,yaw:0});
  hold(0,1,80);
  close(player.position.y,r.y);
  assert.equal(layout.saveElevation(player.position,player.grounded),undefined);
});

test('only real, grounded above-floor poses roundtrip; malformed or unsealed shafts do not alter ground records',()=>{
  const f=fixture(); attach(f); const {layout,habitatWorld}=f,r=layout.rooms[0];
  const deck={x:r.x+.57,y:r.y+VERTICAL.rise,z:r.z+1.87};
  const landing={x:r.x,y:r.y+1.59,z:r.z-1.22};
  for(const [p,level] of [[deck,'upper'],[landing,'stair']]) {
    const tag=layout.saveElevation(p,true);
    assert.equal(tag.level,level);
    assert.deepEqual(layout.restoreElevation(p.x,p.z,tag),p);
    assert.equal(layout.saveElevation(p,false),undefined);
    assert.notEqual(layout.restoreElevation(p.x,p.z,{...tag,supportId:99})?.y,p.y);
    assert.notEqual(layout.restoreElevation(p.x,p.z,{...tag,rise:999})?.y,p.y);
  }
  const wet=y=>{habitatWorld.flooded=(_x,h)=>h<y;};
  const low={x:r.x-1.8,y:r.y,z:r.z};
  const safe=p=>layout.insideSafe({...p,y:p.y+1.7},p);
  wet(r.y+.05);
  assert(!safe(low)); assert(!safe(landing)); assert(safe(deck));
  wet(r.y+VERTICAL.rise+.05); assert(!safe(deck));
  wet(-10); assert(safe(low)); assert(safe(deck));
  assert(!safe({...deck,x:r.x+2.75}));
  const full=layout.serialize(); layout.restore(full);
  assert.deepEqual(layout.serialize(),full);
  for (const vertical of [[{supportId:99,stair:true}],[{supportId:1,stair:true},{supportId:1}]]) {
    layout.restore({...base,vertical});
    assert.deepEqual(layout.serialize(),base);
    assert.equal(layout.restoreElevation(deck.x,deck.z,{supportId:1,level:'upper',rise:VERTICAL.rise}),null);
  }
  const unsealed={...base,rooms:base.rooms.map(r=>r.id===1 ? {...r,seal:false,leftDoor:undefined} : r),vertical:[{supportId:1,stair:true}]};
  layout.restore(unsealed); assert.deepEqual(layout.serialize().vertical,[{supportId:1}]);
  assert(!safe(low)); assert(safe(deck));
});

test('rotated support is picked visually without changing its existing front or left aperture',()=>{
  const data={schema:1,nextId:2,rooms:[R(1,26,24,1,{leftDoor:true,window:true})]};
  const f=fixture(data), {site,camera,layout}=f;
  camera.position.set(26,1.65,20); camera.lookAt(26,1.65,24); camera.updateMatrixWorld(true);
  assert.equal(site.pick(camera,6.5)?.room.id,1);
  assert(site.start('upper')); assert(site.preview(camera).ok); assert(site.confirm(camera).ok);
  assert(site.start('stair')); assert(site.preview(camera).ok); assert(site.confirm(camera).ok);
  assert.deepEqual(layout.serialize(),{...data,vertical:[{supportId:1,stair:true}]});
  const local=roomLocal(layout.rooms[0],26-1.95,24-.58);
  close(local.x,.58); close(local.z,-1.95);
});

test('upper construction volume distinguishes an object under the room from one in the actual footprint',()=>{
  const f=fixture();
  assert(f.layout.install('upper',pose,f.inventory).ok); f.site.sync();
  const r=f.layout.rooms[0];
  const area={minX:24,maxX:28,minZ:22,maxZ:26,minY:r.y+VERTICAL.lowerRoof,maxY:r.y+6.2};
  assert.equal(f.player.world.resolveCamera.volumeBlocked(area,r),false);
  const group=new THREE.Group(), obstruction=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));
  group.add(obstruction); group.position.set(26,1,24);
  f.site.parts.push({group,x:26,z:24,radius:1});
  assert.equal(f.player.world.resolveCamera.volumeBlocked(area,r),false);
  group.position.y=3.48;
  assert.equal(f.player.world.resolveCamera.volumeBlocked(area,r),true);
});

test('upper clearance checks current authored and wreck static boxes without blocking a face touch',()=>{
  const terrain={getHeightAt:()=>0};
  const pod={getFloorHeightAt:(_x,_z,h)=>h};
  const boxes=[];
  const resolve=createCameraCollision(terrain,pod,{group:new THREE.Group()},{meshes:[]},()=>[],boxes);
  const area={minX:23.6,maxX:28.4,minZ:21.6,maxZ:26.4,minY:2.94,maxY:6.30};
  const box=(y0,y1)=>new THREE.Box3(new THREE.Vector3(25,y0,23),new THREE.Vector3(27,y1,25));
  assert.equal(resolve.volumeBlocked(area),false);
  boxes.push(box(.3,2.94));
  assert.equal(resolve.volumeBlocked(area),false);
  boxes.splice(0,1,box(3.2,3.5));
  assert.equal(resolve.volumeBlocked(area),true);
  boxes.length=0;
  assert.equal(resolve.volumeBlocked(area),false);
});
