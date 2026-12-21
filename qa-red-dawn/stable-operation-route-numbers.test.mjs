import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';

test('local route ordering remains stable after earlier routes are completed and restarts per stage',()=>{
  let stage=0,local=true;
  const manager=new ExpeditionManager(new EventBus(),{getStage:()=>stage,showStableRouteNumbers:()=>local});
  const view=()=>manager.status().available.map(({id,routeNumber})=>[id,routeNumber]);
  assert.deepEqual(view(),[['mast-baseline',1],['shelf-core',2]]);
  manager.restore({schema:1,active:null,progress:{'mast-baseline':{step:4}}});
  assert.deepEqual(view(),[['shelf-core',2]]);
  stage=1;assert.deepEqual(view(),[['ridge-calibration',1],['ravine-air',2]]);
  local=false;assert.deepEqual(view(),[['ridge-calibration',undefined],['ravine-air',undefined]]);
});
