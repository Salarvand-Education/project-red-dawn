import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';

function setup(stage, local) {
  const manager=new ExpeditionManager(new EventBus(),{getStage:()=>stage,showExpeditionEmptyStatus:()=>local});
  const restore=steps=>manager.restore({schema:1,active:null,progress:Object.fromEntries(Object.entries(steps).map(([id,step])=>[id,{step}]))});
  return {manager,restore};
}

test('empty expedition status distinguishes completed routes from a stage with no assigned routes',()=>{
  const local=setup(0,true);
  local.restore({'mast-baseline':4});assert.equal(local.manager.status().emptyOperationState,undefined);
  local.restore({'mast-baseline':4,'shelf-core':4});assert.equal(local.manager.status().emptyOperationState,'all-completed');
  assert.equal(local.manager.status().qualifies,true);
  const end=setup(5,true);end.restore({'mast-baseline':4});
  assert.equal(end.manager.status().emptyOperationState,'none-authored');assert.equal(end.manager.status().qualifies,true);
});

test('empty expedition copy is not sent to nonlocal HUD',()=>{
  const {manager,restore}=setup(0,false);restore({'mast-baseline':4,'shelf-core':4});
  assert.equal(manager.status().emptyOperationState,undefined);assert.equal(manager.status().qualifies,true);
});
