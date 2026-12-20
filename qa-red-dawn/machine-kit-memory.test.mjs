import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Raycaster,Vector3 } from 'three';
import { BuildSystem } from '../src/gameplay/BuildSystem.js';
import { createStructure, createGhost, STRUCTURES } from '../src/gameplay/Machines.js';
import { EventBus } from '../src/core/EventBus.js';

const nodes=group=>{const meshes=[];group.traverse(x=>{if(x.isMesh)meshes.push(x);});return meshes;};

test('copies of each live machine share geometry but have independent scene nodes and animation',()=>{
  const kits=new Map();
  for(const kind of Object.keys(STRUCTURES)){
    const first=createStructure(kind,null,kits), second=createStructure(kind,null,kits);
    const a=nodes(first.group),b=nodes(second.group),ghost=nodes(createGhost(kind));
    assert(a.length>0);
    assert.equal(a.length,b.length);
    assert.equal(a.length,ghost.length);
    for(let i=0;i<a.length;i++){
      assert.notEqual(a[i],b[i]);assert.equal(a[i].geometry,b[i].geometry);
      assert.notEqual(a[i].geometry,ghost[i].geometry);
      assert.deepEqual(a[i].geometry.attributes.position.array,ghost[i].geometry.attributes.position.array);
    }
    const capture=machine=>{machine.group.updateMatrixWorld(true);return nodes(machine.group).map(m=>m.matrixWorld.toArray());};
    const initial=capture(second);
    first.group.position.set(9,1,13);
    first.update(.05,4,{unlocked:true,speed:1,daylight:.7});
    assert.notDeepEqual(capture(first),initial);
    assert.deepEqual(capture(second),initial);
    first.dispose();second.dispose();
  }
  assert.equal(kits.size,0);
});

test('dismantle does not dispose a shared kit until its last live copy is removed',()=>{
  const scene=new Scene();
  const build=new BuildSystem(scene,new EventBus(),{getHeightAt:()=>0},{},{exchange:()=>({ok:true})},{burst(){}});
  const a=build.placeAt('wind_turbine',0,0),b=build.placeAt('wind_turbine',0,-5);
  const geometries=nodes(a.group).map(m=>m.geometry);const disposals=Array(geometries.length).fill(0);
  geometries.forEach((g,i)=>g.addEventListener('dispose',()=>disposals[i]++));
  build.remove(a,{refund:false,silent:true});
  assert.deepEqual(disposals,Array(geometries.length).fill(0));
  scene.updateMatrixWorld(true);
  const hit=build.pick(new Vector3(0,.3,-1),new Vector3(0,0,-1),8,new Raycaster());
  assert.equal(hit?.building,b,'survivor keeps its own selectable object');
  build.clearAll();
  assert.deepEqual(disposals,Array(geometries.length).fill(1));
  assert.equal(build.buildings.length,0);assert.equal(scene.children.length,0);
  a.api.dispose();b.api.dispose();
  assert.deepEqual(disposals,Array(geometries.length).fill(1));
  const c=build.placeAt('wind_turbine',0,0);
  assert.notEqual(nodes(c.group)[0].geometry,geometries[0]);
  build.clearAll();
});
