import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';

const fixture={schema:1,rooms:[],vertical:[{supportId:1,stair:true},{supportId:2}]};
for(let j=0;j<6;j++)for(let i=0;i<8;i++)fixture.rooms.push({id:fixture.rooms.length+1,x:16+i*6,y:.09,z:-32+j*6,turn:(i+j)%4,
  shell:true,seal:true,...(i%3===0?{window:true}:{}),...(i%4===0?{leftDoor:true}:{})});

function reference(site,camera,reach){
  const ray=new Raycaster(camera.position,camera.getWorldDirection(new Vector3()),0,reach);
  const hit=ray.intersectObjects(site.cameraPieces.map(p=>p.group),true)[0];
  return hit?{...hit.object.parent.userData.habitat,distance:hit.distance}:null;
}
function aim(x,y,z,tx,ty,tz){const c=new PerspectiveCamera();c.position.set(x,y,z);c.lookAt(tx,ty,tz);c.updateMatrixWorld(true);return c;}

test('habitat reach pruning matches unpruned triangle hits in dense rooms and near reach boundaries',()=>{
  const scene=new Scene(),site=new HabitatSite(scene,{height:()=>0,submerged:()=>false,blocked:()=>false},{});
  site.restore(fixture);assert.equal(site.layout.rooms.length,48);assert.equal(site.layout.stacks.size,2);
  const kinds=new Set();
  for(let i=0;i<384;i++){
    const r=fixture.rooms[i%fixture.rooms.length],eyeY=i%3===0?4.1:1.7;
    const c=aim(r.x+Math.sin(i)*4.7,eyeY,r.z+Math.cos(i)*4.7,r.x,eyeY,r.z);
    const old=reference(site,c,6.5);assert.deepEqual(site.pick(c,6.5),old);
    if(!old||kinds.has(old.kind))continue;kinds.add(old.kind);
    for(const d of [old.distance-1e-7,old.distance,old.distance+1e-7])assert.deepEqual(site.pick(c,d),reference(site,c,d));
  }
  assert(kinds.has('shell'));assert(kinds.has('upper'));assert(kinds.has('window'));
  scene.position.x=9;scene.updateMatrixWorld(true);
  const c=aim(25,1.7,-37,25,1.7,-32);assert.deepEqual(site.pick(c,6.5),reference(site,c,6.5));
  scene.position.x=0;scene.updateMatrixWorld(true);site.restore(fixture);
  const at=aim(16,1.7,-37,16,1.7,-32);assert.deepEqual(site.pick(at,6.5),reference(site,at,6.5));
  site.reset();assert.equal(site.pick(at,6.5),null);assert.equal(site.pickCandidates.length,0);
});
