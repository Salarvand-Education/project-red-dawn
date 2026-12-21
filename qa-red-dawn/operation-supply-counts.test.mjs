import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { Inventory } from '../src/player/Inventory.js';

function setup(local) {
  const bus=new EventBus(), inventory=new Inventory(bus,{});
  inventory.add('cobalt',1);inventory.add('ice',5);
  const manager=new ExpeditionManager(bus,{inventory,showOperationSupplyCounts:()=>local,getStage:()=>0,
    getPlayerPosition:()=>({x:-18,z:26}),getVitals:()=>({oxygen:100}),getDaylight:()=>1,buildSystem:{buildings:[],power:{factor:1}}});
  manager.restore({schema:1,active:'shelf-core',progress:{'shelf-core':{step:1}}});
  return {manager,inventory};
}

test('supply counts reflect current carried stock without paying or bypassing the stock check',()=>{
  const {manager,inventory}=setup(true);
  const before=manager.serialize();
  const need=manager.status().current.step;
  assert.deepEqual(need.supplyCounts,[{id:'cobalt',have:1,need:2},{id:'ice',have:5,need:2}]);
  assert.equal(need.ready,false);assert.equal(need.checks.find(x=>x.id==='stock').ok,false);
  assert.equal(manager.perform(),false);assert.deepEqual(manager.serialize(),before);
  inventory.add('cobalt',1);
  const ready=manager.status().current.step;assert.equal(ready.supplyCounts[0].have,2);assert.equal(ready.ready,true);
  assert.deepEqual(manager.serialize(),before);assert.equal(inventory.count('cobalt'),2);assert.equal(inventory.count('ice'),5);
  assert.equal(manager.perform(),true);assert.equal(inventory.count('cobalt'),0);assert.equal(inventory.count('ice'),3);
  assert.equal(manager.status().current.step.supplyCounts,undefined);
});

test('nonlocal step keeps its original stock check without the detailed counts',()=>{
  const {manager}=setup(false);const step=manager.status().current.step;
  assert.equal(step.supplyCounts,undefined);assert.equal(step.checks.find(x=>x.id==='stock').label,'Carry 2 Cobalt, 2 Ice');
});
