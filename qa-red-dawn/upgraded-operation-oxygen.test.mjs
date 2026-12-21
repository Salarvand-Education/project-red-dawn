import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';

function setup(local) {
  let oxygen=17.99,oxygenCapacity=140;
  const manager=new ExpeditionManager(new EventBus(),{showUpgradedOperationOxygen:()=>local,getStage:()=>0,
    getPlayerPosition:()=>({x:26,z:18}),getVitals:()=>({oxygen,oxygenCapacity}),getDaylight:()=>1,buildSystem:{buildings:[],power:{factor:1}}});
  manager.restore({schema:1,active:'mast-baseline',progress:{'mast-baseline':{step:0}}});
  return {manager,set:(value,capacity=140)=>{oxygen=value;oxygenCapacity=capacity;},check:()=>manager.status().current.step.checks.find(x=>x.id==='oxygen')};
}

test('upgraded tank reports absolute oxygen at the exact existing operation threshold',()=>{
  const {manager,check,set}=setup(true), before=manager.serialize();
  assert.deepEqual(check(),{id:'oxygen',label:'Suit oxygen ≥ 18%',menuLabel:'Suit oxygen: 17 / 18 units needed',ok:false});
  set(18);assert.deepEqual(check(),{id:'oxygen',label:'Suit oxygen ≥ 18%',menuLabel:'Suit oxygen: 18 / 18 units needed',ok:true});
  set(112);assert.deepEqual(check(),{id:'oxygen',label:'Suit oxygen ≥ 18%',menuLabel:'Suit oxygen: 112 / 18 units needed',ok:true});
  assert.deepEqual(manager.serialize(),before);
});

test('base tanks and nonlocal checks retain the original oxygen copy',()=>{
  const local=setup(true);local.set(17,100);assert.equal(local.check().label,'Suit oxygen ≥ 18%');assert.equal(local.check().menuLabel,undefined);
  const remote=setup(false);assert.equal(remote.check().label,'Suit oxygen ≥ 18%');assert.equal(remote.check().menuLabel,undefined);
});
