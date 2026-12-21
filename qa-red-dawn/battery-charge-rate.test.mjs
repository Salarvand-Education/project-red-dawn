import assert from 'node:assert/strict';
import test from 'node:test';
import { batteryChargeRate } from '../src/ui/BatteryChargeRate.js';

test('current input is explicit without rounding a positive charge to zero',()=>{
  assert.equal(batteryChargeRate(5,true),'Charging at 5\u00a0kW');
  assert.equal(batteryChargeRate(2.14,true),'Charging at 2.1\u00a0kW');
  assert.equal(batteryChargeRate(.04,true),'Charging at <0.1\u00a0kW');
  assert.equal(batteryChargeRate(0,true),'');
  assert.equal(batteryChargeRate(5,false),'Charging');
  assert.equal(batteryChargeRate(undefined,true),'');
});
