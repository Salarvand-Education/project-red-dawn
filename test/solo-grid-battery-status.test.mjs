import assert from 'node:assert/strict';
import test from 'node:test';
import { batteryReserveSummary } from '../src/ui/GridBatteryStatus.js';

const pack = (energy, charging = 0, discharging = 0) => Object.freeze({ energy, capacity: 300, charging, discharging });

test('reserve duration follows the committed draw and stored energy, not capacity or total demand', () => {
  assert.deepEqual(batteryReserveSummary(pack(120, 0, 4)), { percent: 40,
    detail: 'Discharging. Estimated time to empty: 30 s at the current draw.' });
  assert.match(batteryReserveSummary(pack(300, 0, 4)).detail, /1 min 15 s/);
  assert.match(batteryReserveSummary(pack(0.4, 0, 4)).detail, /less than 1 s/);
  assert.match(batteryReserveSummary(pack(250, 0, 0.1)).detail, /more than 10 min/);
});

test('charge fill time follows spare capacity and avoids phantom estimates for a stopped battery', () => {
  assert.deepEqual(batteryReserveSummary(pack(120, 5)), { percent: 40,
    detail: 'Charging. Estimated time to full: 36 s at the current rate.' });
  assert.match(batteryReserveSummary(pack(0, 5)).detail, /^Charging/);
  assert.match(batteryReserveSummary(pack(0, 0, 4)).detail, /^Empty\./);
  assert.match(batteryReserveSummary(pack(300)).detail, /^Full\./);
  assert.match(batteryReserveSummary(pack(120)).detail, /^On standby\./);
  assert.equal(batteryReserveSummary(undefined), null);
  assert.equal(batteryReserveSummary({ ...pack(120), capacity: 0 }), null);
});


test('optional flow copy displays the actual transferred kW while leaving the estimate and idle copy intact', () => {
  assert.deepEqual(batteryReserveSummary(pack(120, 5), true), { percent: 40,
    detail: 'Charging at 5 kW. Estimated time to full: 36 s at the current rate.' });
  assert.deepEqual(batteryReserveSummary(pack(120, 0, 4), true), { percent: 40,
    detail: 'Discharging at 4 kW. Estimated time to empty: 30 s at the current draw.' });
  assert.match(batteryReserveSummary(pack(120, 3.126), true).detail, /^Charging at 3\.13 kW\./);
  assert.match(batteryReserveSummary(pack(120, 0, 0.004), true).detail, /^Discharging at less than 0\.01 kW\./);
  for (const battery of [undefined, pack(0), pack(120), pack(300, 5)]) {
    assert.deepEqual(batteryReserveSummary(battery, true), batteryReserveSummary(battery));
  }
});
