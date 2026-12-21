import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';

test('expedition rate report reflects only completed current-stage operations',()=>{
  let stage=0;
  const manager=new ExpeditionManager(new EventBus(),{getStage:()=>stage});
  const restore=steps=>manager.restore({schema:1,active:null,progress:Object.fromEntries(Object.entries(steps).map(([id,step])=>[id,{step}]))});
  assert.equal(manager.status().acceleration,1);
  restore({'mast-baseline':3,'shelf-core':3});assert.equal(manager.status().acceleration,1);
  restore({'mast-baseline':4,'shelf-core':3});assert.equal(Math.round((manager.status().acceleration-1)*100),14);
  restore({'mast-baseline':4,'shelf-core':4});assert.equal(Math.round((manager.status().acceleration-1)*100),24);
  assert(manager.status().qualifies);
  stage=1;assert.equal(manager.status().acceleration,1);assert(!manager.status().qualifies);
});
