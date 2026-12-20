import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { Resources } from '../src/gameplay/Resources.js';
import { Terrain } from '../src/world/Terrain.js';
import { VesperTerrain,VESPER_ORE } from '../src/world/VesperTerrain.js';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';

for(const vesper of [false,true])test(`ore lifecycle keeps spawn bounds, exact transforms and live-only hits on ${vesper?'Vesper':'Mars'}`,()=>{
  const scene=new Scene(), events=[];
  const resource=new Resources(scene,{emit:(...args)=>events.push(args)},vesper?new VesperTerrain():new Terrain(),vesper?{oreProfile:VESPER_ORE}:undefined);
  resource.setStage(5);
  resource.group.position.set(8,4,-6);scene.updateMatrixWorld(true);
  const mats=resource.meshes.map(m=>m.instanceMatrix.array.slice());
  const spheres=resource.meshes.map(m=>m.boundingSphere.clone());
  const probes=[];
  for(const n of resource.nodes){
    const target=new Vector3(n.x+8,n.y+4.5,n.z-6),origin=target.clone().add(new Vector3(3,1,0));
    const direction=target.clone().sub(origin).normalize();
    if(resource.pick(origin,direction,5)?.node===n)probes.push({n,origin,direction});
  }
  assert(probes.length>40);
  const affected=probes.filter((_,i)=>i%3===0);
  assert(affected.length>10);
  resource.restore(affected.map(({n})=>({id:n.id,remaining:0})));
  for(const {n,origin,direction} of affected){
    assert.equal(n.alive,false);assert.notEqual(resource.pick(origin,direction,5)?.node,n);
  }
  for (let i=0;i<resource.meshes.length;i++)assert(resource.meshes[i].boundingSphere.equals(spheres[i]));
  const start=15;
  resource.update(0,start);
  resource.update(0,start+BALANCE.mining.respawn-.01);
  assert.equal(events.length,0);
  resource.update(0,start+BALANCE.mining.respawn);
  assert.equal(events.length,affected.length);
  for(const {n,origin,direction} of probes)assert.equal(resource.pick(origin,direction,5)?.node,n);
  for(let i=0;i<resource.meshes.length;i++){assert.deepEqual(resource.meshes[i].instanceMatrix.array,mats[i]);assert(resource.meshes[i].boundingSphere.equals(spheres[i]));}
  const {n,origin,direction}=probes[0];
  const count=n.remaining;for(let i=0;i<count;i++)assert(resource.mine(n,300).ok);
  assert.equal(n.alive,false);assert.notEqual(resource.pick(origin,direction,5)?.node,n);
  resource.reset();
  assert.equal(n.alive,true);assert.equal(resource.pick(origin,direction,5)?.node,n);
  for(let i=0;i<resource.meshes.length;i++)assert.deepEqual(resource.meshes[i].instanceMatrix.array,mats[i]);
});
