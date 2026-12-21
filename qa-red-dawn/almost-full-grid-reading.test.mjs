import assert from 'node:assert/strict';
import {test} from 'node:test';
import {almostFullGridReading} from '../src/ui/AlmostFullGridReading.js';

test('an actual grid shortfall stays distinguishable around the rounded full-supply boundary',()=>{
  assert.deepEqual(almostFullGridReading({low:true,factor:16.95/17,produced:16.95,consumed:17}),
    {available:'16.95',demand:'17',sameRoundedValue:false});
  assert.deepEqual(almostFullGridReading({low:true,factor:16.999/17,produced:16.999,consumed:17}),
    {available:'17',demand:'17',sameRoundedValue:true});
  assert.equal(almostFullGridReading({low:true,factor:.99499,produced:99.499,consumed:100}),null);
  assert.equal(almostFullGridReading({low:false,factor:1,produced:17,consumed:17}),null);
  assert.equal(almostFullGridReading({low:false,factor:.999999999,produced:16.999999999,consumed:17}),null);
});
