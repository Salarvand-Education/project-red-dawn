import assert from 'node:assert/strict';
import test from 'node:test';
import { automationTakeFit } from '../src/gameplay/AutomationTakeFit.js';

test('take count respects both contained reservations and suit capacity',()=>{
  assert.deepEqual(automationTakeFit(12,2,15),{free:10,quantity:10,full:false});
  assert.deepEqual(automationTakeFit(12,2,1),{free:10,quantity:1,full:false});
  assert.deepEqual(automationTakeFit(12,2,0),{free:10,quantity:0,full:true});
  assert.deepEqual(automationTakeFit(12,12,0),{free:0,quantity:0,full:false});
  assert.deepEqual(automationTakeFit(12,2),{free:10,quantity:10,full:false});
});
