import assert from 'node:assert/strict';
import test from 'node:test';
import { fabricatorCollectControl } from '../src/gameplay/FabricatorCollectControl.js';

test('Fabricator collection advertises the exact fit without changing other modes',()=>{
  assert.deepEqual(fabricatorCollectControl(3,'Water Bottle',1),{label:'Collect 1',accessible:'Collect 1: Water Bottle',disabled:false});
  assert.deepEqual(fabricatorCollectControl(2,'Water Bottle',10),{label:'Collect 2',accessible:'Collect 2: Water Bottle',disabled:false});
  assert.deepEqual(fabricatorCollectControl(3,'Water Bottle',0),{label:'Suit stack full',accessible:'Suit stack full for Water Bottle',disabled:true});
  assert.deepEqual(fabricatorCollectControl(3,'Water Bottle'),{label:'Collect',accessible:null,disabled:false});
});
