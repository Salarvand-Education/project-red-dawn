import assert from 'node:assert/strict';
import test from 'node:test';
import { fabricatorBatchMeter } from '../src/gameplay/FabricatorBatchMeter.js';

test('reserved fabrication shows exact powered time with a whole-second description',()=>{
  const view=Object.freeze({reserved:true,cycle:16,progress:7.75,enabled:false});
  assert.deepEqual(fabricatorBatchMeter(view),{max:16,value:7.75,description:'7 of 16 powered seconds'});
  assert.deepEqual(fabricatorBatchMeter({...view,progress:0}),{max:16,value:0,description:'0 of 16 powered seconds'});
});

test('no powered meter after cancellation, completion, or invalid time',()=>{
  const state={reserved:true,cycle:16,progress:7.75};
  for(const changed of [{reserved:false},{progress:16},{progress:NaN},{progress:-1},{cycle:0}]){
    assert.equal(fabricatorBatchMeter({...state,...changed}),null);
  }
});
