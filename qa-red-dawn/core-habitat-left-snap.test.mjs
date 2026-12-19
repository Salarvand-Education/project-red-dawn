import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';
import { createGame } from './harness.mjs';
const vectors=[[0,1],[1,0],[0,-1],[-1,0]];
const room=(id,x,z,turn,extra={})=>({id,x,z,y:.09,turn,shell:true,seal:true,...extra});
const fixture=(turn=0)=>{
  const [fx,fz]=vectors[turn], [lx,lz]=vectors[(turn+3)%4];
  const center=room(1,26,24,turn,{leftDoor:true});
  const front=room(2,26+6*fx,24+6*fz,(turn+2)%4);
  const base={schema:1,nextId:3,rooms:[center,front],connectors:[{a:1,b:2}]};
  const target={x:center.x+6*lx,z:center.z+6*lz};
  const player={x:target.x+3*fx,y:1.65,z:target.z+3*fz};
  const pose={...target,player,sourceId:1,sourcePort:'left'};
  const {inventory}=createGame();
  inventory.restore({items:{iron:14,titanium:6,silicon:6,cobalt:3}});
  const world={height:()=>0,submerged:()=>false,blocked:()=>false,flooded:()=>false};
  const site=new HabitatSite(new THREE.Scene(),world,inventory);
  site.restore(base);
  return {inventory,world,site,layout:site.layout,base,center,pose,fx,fz,lx,lz};
};

test('the same kit snaps an ordinary turned foundation onto the free left mouth in all four orientations',()=>{
  for(let turn=0;turn<4;turn++) {
    const {layout,inventory,pose,base}=fixture(turn);
    assert.match(layout.install('extension',{...pose,sourcePort:'rear'},inventory).reason,/Invalid doorway/);
    assert.match(layout.install('extension',{...pose,sourcePort:'front'},inventory).reason,/already has a connector/);
    const before=inventory.serialize();
    const result=layout.install('extension',pose,inventory);
    assert(result.ok);
    assert.deepEqual(result.room,{x:pose.x,z:pose.z,y:.09,turn:(turn+1)%4,id:3,shell:false,seal:false});
    assert.deepEqual(layout.serialize().connectors,base.connectors);
    assert.equal(layout.serialize().branchLinks,undefined);
    assert.deepEqual(inventory.serialize().items,{...before.items,iron:11,titanium:5});
    assert(!layout.install('extension',pose,inventory).ok);
    assert(layout.remove(result.room,'foundation',pose.player,inventory).ok);
    assert.deepEqual(inventory.serialize(),before);
    assert.deepEqual(layout.serialize(),{...base,nextId:4});
  }
});

test('the real sightline is through the left aperture, not through wall or a missing side door',()=>{
  const {site,layout,inventory,base,center,pose,fx,fz,lx,lz}=fixture();
  const camera=new THREE.PerspectiveCamera();
  const aim=offset=>{
    camera.position.set(pose.player.x,pose.player.y,pose.player.z);
    camera.lookAt(center.x+2.4*lx+offset*fx,1.25,center.z+2.4*lz+offset*fz);
    camera.updateMatrixWorld(true);
  };
  assert(site.start('extension'));
  aim(1.2);
  assert(!site.preview(camera).ok);
  aim(0);
  assert(site.preview(camera).ok);
  assert.deepEqual(site.aimExtension(camera),{sourceId:1,sourcePort:'left'});
  assert(site.confirm(camera).ok);
  assert(layout.connected(1));
  assert(!layout.connected(1,'left'));
  site.restore({...base,rooms:base.rooms.map(r=>r.id===1?{...r,leftDoor:false}:r)});
  assert(site.start('extension'));
  assert(!site.preview(camera).ok);
  assert(!layout.install('extension',pose,inventory).ok);
});

test('a snapped platform accepts the standard shell/door, then joins the branch without changing the first link',()=>{
  const {layout,inventory,world,base,center,pose,lx,lz}=fixture();
  const gap={x:center.x+3*lx,z:center.z+3*lz};
  const original=inventory.serialize();
  world.flooded=x=>x===gap.x;
  assert.match(layout.install('extension',pose,inventory).reason,/dry gap/);
  assert.deepEqual(inventory.serialize(),original);
  world.flooded=()=>false;
  assert(layout.install('extension',pose,inventory).ok);
  assert(layout.install('shell',pose,inventory).ok);
  assert(layout.install('seal',pose,inventory).ok);
  assert(layout.install('branchConnector',{...gap,player:pose.player},inventory).ok);
  assert.deepEqual(layout.serialize().connectors,base.connectors);
  assert.deepEqual(layout.serialize().branchLinks,[{a:1,b:3}]);
  assert.match(layout.install('extension',pose,inventory).reason,/already has a connector/);
  const saved=layout.serialize();
  layout.restore(saved);
  assert.deepEqual(layout.serialize(),saved);
  assert(layout.insideSafe({...gap,y:1.65}));
});
