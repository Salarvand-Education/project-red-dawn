import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus.js';
import { Terrain } from '../src/world/Terrain.js';
import { LandingPod, POD } from '../src/world/LandingPod.js';
import { Water } from '../src/world/Water.js';
import { Props } from '../src/world/Props.js';
import { Resources } from '../src/gameplay/Resources.js';
import { EXPEDITION_SITES } from '../src/gameplay/TerraformBalance.js';
import { createSolidWorld } from '../src/world/SolidWorld.js';
import { ruinReservesBuild } from '../src/gameplay/AuthoredRuin.js';
import { initialWreckState, restoreWreck, makeSurveyWreck, planWreckAction, wreckBlocksMove, wreckReservesBuild, WRECK_ANCHOR } from '../src/gameplay/SurveyWreck.js';

const route=(blocked,start,end,{limit=15,step=.25}={})=>{
  const todo=[[0,0]], seen=new Set(['0/0']);
  for(let k=0;k<todo.length;k++){
    const [ix,iz]=todo[k], x=start.x+ix*step,z=start.z+iz*step;
    if(Math.hypot(x-end.x,z-end.z)<step*1.4) return true;
    for(const [dx,dz] of [[0,1],[1,0],[0,-1],[-1,0]]){
      const mx=ix+dx,mz=iz+dz,key=`${mx}/${mz}`,nx=start.x+mx*step,nz=start.z+mz*step;
      if(seen.has(key)||Math.abs(nx-WRECK_ANCHOR.x)>limit||Math.abs(nz-WRECK_ANCHOR.z)>limit||blocked(x,z,nx,nz))continue;
      seen.add(key);todo.push([mx,mz]);
    }
  }
  return false;
};

test('1,000 seeds are deterministic; all four room shapes and all stock categories occur',()=>{
  const shapes=new Map(), loot=new Set();
  for(let i=0;i<1000;i++){
    const seed=`fixture-${i}`;
    const p=makeSurveyWreck(seed);
    assert.deepEqual(p,makeSurveyWreck(seed));
    assert.ok(p.shutter);
    assert.equal(p.rooms.length,p.elbow?6:5);
    assert.equal(new Set(p.rooms.map(r=>`${r.x},${r.z}`)).size,p.rooms.length);
    assert.equal(p.byId.card.col,p.keySide);
    shapes.set(`${p.keySide}/${p.elbow}`,p);
    loot.add(p.reward.id);
  }
  assert.equal(shapes.size,4);
  assert.equal(loot.size,3);
  assert.equal(makeSurveyWreck('not a/seed').seed,'ember');
});

test('physical paths fit all four layouts without touching Signal Shelter or built-in operation radii',()=>{
  const scene=new THREE.Scene(), terrain=new Terrain(), bus=new EventBus();
  const pod=new LandingPod(), props=new Props(terrain), resources=new Resources(scene,bus,terrain), water=new Water(scene,terrain);
  resources.setStage(5);
  const terrainBlocks=createSolidWorld(pod,props,resources,()=>[]);
  for(let x=33;x<=45;x+=.35)for(let z=-13;z<=-1;z+=.35){
    assert.ok(terrain.getHeightAt(x,z) > water.highLevel+.2);
    assert.equal(ruinReservesBuild(x,z),false);
    assert.equal(EXPEDITION_SITES.some(p=>Math.hypot(x-p.x,z-p.z)<p.radius),false);
  }
  assert.ok(wreckReservesBuild(39,-7));
  const shapes=new Map();
  for(const seed of ['ember','dawn','salt','mars',...Array.from({length:20},(_,i)=>`layout-${i}`)]){
    const p=makeSurveyWreck(seed);shapes.set(`${p.keySide}/${p.elbow}`,p);
  }
  assert.equal(shapes.size,4);
  for(const p of shapes.values()){
    const before=initialWreckState(p.seed), after={...before,key:true};
    const blocks=state=>(fx,fz,x,z)=>terrainBlocks(fx,fz,x,z)||wreckBlocksMove(p,state,fx,fz,x,z);
    assert.ok(route(blocks(before),p.entrance,p.byId.card));
    assert.ok(route(blocks(before),p.byId.card,p.entrance));
    assert.ok(route(blocks(before),p.byId.card,p.fallback));
    assert.ok(route(blocks(before),p.fallback,p.byId.card));
    assert.equal(route(blocks(before),p.entrance,p.byId.vault),false,'wall grid must prevent direct vault reach');
    assert.equal(route(blocks(before),p.fallback,p.byId.vault),false,'fallback must not bypass lock');
    assert.ok(route(blocks(after),p.byId.card,p.byId.vault));
    assert.ok(route(blocks(after),p.byId.vault,p.entrance));
    assert.ok(route(blocks(after),p.byId.vault,p.fallback));
  }
  const p=makeSurveyWreck('ember');
  assert.ok(route((fx,fz,x,z)=>terrainBlocks(fx,fz,x,z)||wreckBlocksMove(p,initialWreckState(p.seed),fx,fz,x,z),POD.spawn,p.entrance,{limit:43,step:.5}));
});

test('save/rejoin preserves seed and one payout; capacity and foreign positions reject without consuming state',()=>{
  const p=makeSurveyWreck('mars'), state=initialWreckState(p.seed);
  const stock={items:{[p.reward.id]:11}};
  const claim=(state,pose,id,stock)=>planWreckAction({plan:p,state,pose,id,stock});
  assert.equal(claim(state,p.byId.vault,'vault',stock).outcome,'out-of-range');
  assert.equal(claim(state,p.entrance,'card',stock).outcome,'out-of-range');
  assert.equal(claim(state,p.byId.card,'fake',stock).outcome,'out-of-range');
  const opened=claim(state,p.byId.card,'card',stock);
  assert.equal(opened.outcome,'card');
  assert.equal(opened.stock,stock);
  assert.equal(claim(opened.state,p.byId.vault,'vault',{items:{[p.reward.id]:998}}).outcome,'full');
  assert.equal(opened.state.salvaged,false);
  const final=claim(opened.state,p.byId.vault,'vault',stock);
  const persisted=JSON.parse(JSON.stringify({state:final.state,stock:final.stock}));
  assert.equal(final.outcome,'salvage');
  assert.equal(final.stock.items[p.reward.id],11+p.reward.qty);
  assert.equal(claim(restoreWreck(persisted.state,'ember'),p.byId.vault,'vault',persisted.stock).outcome,'claimed');
  assert.equal(persisted.state.seed,'mars');
  assert.equal(restoreWreck({schema:1,seed:'mars',key:false,salvaged:true},'ember').salvaged,false);
});
