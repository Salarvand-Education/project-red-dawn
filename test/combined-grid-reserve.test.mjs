import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GridBattery,powerAfterReserve } from '../src/gameplay/GridBattery.js';

test('grid reserve and field automation cannot use the same spare kW',()=>{
  const b=new GridBattery();
  const raw={produced:12,consumed:4,factor:1,low:false};
  assert.equal(powerAfterReserve(b.apply(raw)),raw);
  b.restore({schema:1,installed:true,energy:0});
  const charging=b.apply(raw,1);
  const field=powerAfterReserve(charging);
  assert.equal(charging.battery.charging,5);
  assert.equal(charging.produced,12);
  assert.equal(field.produced-field.consumed,3);
  b.restore({schema:1,installed:true,energy:300});
  assert.equal(powerAfterReserve(b.apply(raw,1)).produced-raw.consumed,8);
  const discharge=b.apply({produced:0,consumed:4,factor:0,low:true},1);
  assert.equal(powerAfterReserve(discharge).produced-discharge.consumed,0);
  assert.equal(discharge.battery.discharging,4);
});
