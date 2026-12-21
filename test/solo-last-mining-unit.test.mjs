import assert from 'node:assert/strict';
import test from 'node:test';
import {miningUnitsLabel} from '../src/gameplay/Interaction.js';

test('the solo prompt identifies only the one-unit boundary without changing normal counts or preview',()=>{
  assert.equal(miningUnitsLabel(0,true),'0 left');
  assert.equal(miningUnitsLabel(1,true),'Last unit');
  assert.equal(miningUnitsLabel(1,false),'1 left');
  assert.equal(miningUnitsLabel(1,undefined),'1 left');
  assert.equal(miningUnitsLabel(2,true),'2 left');
  assert.equal(miningUnitsLabel(17,true),'17 left');
});
