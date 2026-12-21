import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { Inventory } from '../src/player/Inventory.js';

function setup(show) {
  const bus=new EventBus(),inventory=new Inventory(bus,{});
  let stage=0;
  const manager=new ExpeditionManager(bus,{inventory,buildSystem:{buildings:[],power:{factor:1}},
    showCompletedOperationLog:()=>show,getStage:()=>stage,getDaylight:()=>1,getVitals:()=>({oxygen:100}),getPlayerPosition:()=>({x:-18,z:26})});
  manager.restore({schema:1,active:'shelf-core',progress:{'shelf-core':{step:3,running:true,elapsed:40}}});
  return {manager,advance:()=>++stage};
}

test('local operation log lists only already completed routes in the current stage',()=>{
  const {manager,advance}=setup(true);
  assert.equal(manager.status().completedThisStage,undefined);
  assert.equal(manager.perform(),true);
  const before=manager.serialize(), result=manager.status();
  assert.deepEqual(result.completedThisStage,[{id:'shelf-core',title:'Read the Old Shoreline',perk:'Survey laser mines 20% faster'}]);
  assert(result.available.some(route=>route.id==='mast-baseline'));
  assert(!result.available.some(route=>route.id==='shelf-core'));
  assert.deepEqual(manager.serialize(),before);
  manager.restore(before); assert.deepEqual(manager.status().completedThisStage,result.completedThisStage);
  advance(); assert.equal(manager.status().completedThisStage,undefined);
  assert.deepEqual(manager.status().completed,['shelf-core']);
});

test('operation log is absent in nonlocal status even with a completed route',()=>{
  const {manager}=setup(false); assert.equal(manager.perform(),true);
  assert.equal(manager.status().completedThisStage,undefined);
  assert.deepEqual(manager.status().completed,['shelf-core']);
});
