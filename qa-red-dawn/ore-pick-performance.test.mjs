import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { Raycaster, Scene, Vector3 } from 'three';
import { Resources } from '../src/gameplay/Resources.js';
import { COLLISION_HULL_LAYER } from '../src/world/CollisionLayers.js';
import { Terrain } from '../src/world/Terrain.js';
import { VesperTerrain, VESPER_ORE } from '../src/world/VesperTerrain.js';

function setup(vesper = false) {
  const scene = new Scene();
  const resources = new Resources(scene, {emit(){}}, vesper ? new VesperTerrain() : new Terrain(),
    vesper ? {oreProfile:VESPER_ORE} : undefined);
  scene.updateMatrixWorld(true);
  return {scene, resources};
}

// Oracle: the exact original raycaster, including its stable hit ordering.
function reference(resources) {
  const raycaster = new Raycaster();
  raycaster.layers.set(COLLISION_HULL_LAYER);
  return (origin, direction, reach) => {
    raycaster.ray.set(origin,direction);
    raycaster.far = reach + .5;
    for (const {object,instanceId,distance,point} of raycaster.intersectObjects(resources.meshes.filter(m=>m.visible),false)) {
      if (distance > reach) break;
      const node = object.userData.nodes[instanceId];
      if (node?.alive) return {node, point, distance, mesh:object};
    }
    return null;
  };
}

function probes(resources) {
  const rays = [];
  const p = new Vector3();
  for (const n of resources.nodes) {
    p.set(n.x,n.y+.45,n.z);
    for (const [x,y,z] of [[0,.2,2],[2,.9,-1],[5,1,0],[0,1.3,7],[1,0,0]]) {
      const origin = p.clone().add(new Vector3(x,y,z));
      rays.push([origin,p.clone().sub(origin).normalize(),5]);
    }
  }
  for (let i=0; i<512; i++) {
    const x = 73*Math.sin(i*2.43), z = 73*Math.cos(i*7.19);
    const origin = new Vector3(x,resources.terrain.getHeightAt(x,z)+1.5,z);
    const direction = new Vector3(Math.cos(i*.65),Math.sin(i*.913)*.8,Math.sin(i*.65)).normalize();
    rays.push([origin,direction,2+i%6]);
  }
  return rays;
}

for (const vesper of [false,true]) test(`fast ore picks match full raycasts on ${vesper?'Vesper':'Mars'}`,()=>{
  const {scene,resources}=setup(vesper);
  const old=reference(resources);
  const rays=probes(resources);
  for (const stage of [0,10]) {
    resources.setStage(stage);
    const seen = new Set();
    for (const ray of rays) {
      const target = old(...ray);
      assert.deepEqual(resources.pick(...ray),target);
      if (!target || seen.has(target.node.type)) continue;
      seen.add(target.node.type);
      for (const reach of [target.distance-1e-7,target.distance,target.distance+1e-7]) {
        const edge = [ray[0],ray[1],reach];
        assert.deepEqual(resources.pick(...edge),old(...edge));
      }
    }
    assert.ok(seen.size>=6,`covered fewer than six ore types, stage ${stage}`);
  }
  const hitRay=rays.find(ray=>old(...ray));
  assert.ok(hitRay);
  const {node}=old(...hitRay);
  resources.restore([{id:node.id,remaining:0}]);
  assert.equal(node.alive,false);
  assert.deepEqual(resources.pick(...hitRay),old(...hitRay));
  resources.update(0,1000);
  resources.update(0,1000000);
  assert.equal(node.alive,true);
  assert.equal(resources.pick(...hitRay)?.node,node);
  assert.deepEqual(resources.pick(...hitRay),old(...hitRay));
  resources.group.position.set(4,2,-6);
  scene.updateMatrixWorld(true);
  const shifted = [hitRay[0].clone().add(resources.group.position),...hitRay.slice(1)];
  assert.equal(old(...shifted)?.node,node);
  assert.deepEqual(resources.pick(...shifted),old(...shifted));
});

if(process.env.RD_BENCH_ORE_PICK==='1')test('ore pick timings (informational, no hardware-dependent assertions)',()=>{
  const {resources}=setup();
  const old=reference(resources), fast=resources.pick.bind(resources);
  const rays=probes(resources);
  const sorted = xs => [...xs].sort((a,b)=>a-b);
  const median = xs => sorted(xs)[xs.length>>1];
  const sample=(pick)=>{let hits=0;const start=performance.now();
    for(let i=0;i<10;i++)for(const r of rays)hits+=Boolean(pick(...r));
    return {ms:(performance.now()-start)*1000/rays.length/10,hits};
  };
  for (const stage of [0,10]) {
    resources.setStage(stage);
    sample(old);sample(fast);
    const before=[],after=[];
    for(let i=0;i<7;i++){
      let a,b;
      if(i%2){b=sample(fast);a=sample(old);}else{a=sample(old);b=sample(fast);}
      assert.equal(a.hits,b.hits);before.push(a.ms);after.push(b.ms);
    }
    console.log(JSON.stringify({stage,raysPerSample:rays.length*10,nodes:resources.nodes.length,visible:resources.meshes.filter(m=>m.visible).reduce((sum,m)=>sum+m.count,0),beforeUs:before,afterUs:after,beforeMedianUs:median(before),afterMedianUs:median(after)}));
  }
});
