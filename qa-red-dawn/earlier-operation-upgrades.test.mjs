import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { Inventory } from '../src/player/Inventory.js';

function setup() {
  let stage=1,local=true;
  const bus=new EventBus();
  const manager=new ExpeditionManager(bus,{inventory:new Inventory(bus,{}),showEarlierOperationUpgrades:()=>local,
    getStage:()=>stage,buildSystem:{buildings:[],power:{factor:1}},getPlayerPosition:()=>({x:0,z:0}),getVitals:()=>({oxygen:100}),getDaylight:()=>1});
  const save={schema:1,active:null,progress:{'mast-baseline':{step:3},'shelf-core':{step:4},'ridge-calibration':{step:4}}};
  manager.restore(save);
  return {manager,setStage:value=>stage=value,external:()=>local=false};
}

test('recap includes only verified perks from stages before the current one',()=>{
  const {manager,setStage}=setup(), before=manager.serialize();
  assert.deepEqual(manager.status().earlierUpgrades,[{id:'shelf-core',title:'Read the Old Shoreline',label:'Survey laser mines 20% faster'}]);
  assert(manager.status().completed.includes('ridge-calibration'));
  assert.deepEqual(manager.serialize(),before);
  setStage(2);
  assert.deepEqual(manager.status().earlierUpgrades.map(({id})=>id),['shelf-core','ridge-calibration']);
  setStage(0); assert.equal(manager.status().earlierUpgrades,undefined);
});

test('nonlocal status does not receive the upgrade recap',()=>{
  const {manager,external}=setup(); external();
  assert.equal(manager.status().earlierUpgrades,undefined);
  assert(manager.status().completed.includes('shelf-core'));
});
