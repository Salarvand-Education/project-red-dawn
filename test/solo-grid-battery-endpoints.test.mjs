import assert from 'node:assert/strict';
import test from 'node:test';
import { GRID_BATTERY } from '../src/gameplay/GridBattery.js';
import { batteryChargeLabel, batteryReserveSummary } from '../src/ui/GridBatteryStatus.js';

const {capacity} = GRID_BATTERY;
const battery = fractional => ({capacity, energy: capacity * fractional, charging: 0, discharging: 0});

test('local display reserves 0% and 100% for actual battery endpoints', () => {
  for (const [fraction, label] of [[0,'0%'], [.002,'<1%'], [.005,'1%'], [.504,'50%'], [.993,'99%'], [.998,'>99%'], [1,'100%']]) {
    assert.equal(batteryChargeLabel(battery(fraction), true), label);
  }
});

test('non-solo rounding and actual reserve states are unchanged', () => {
  for (const [fraction, label] of [[0,'0%'], [.002,'0%'], [.998,'100%'], [1,'100%']]) {
    assert.equal(batteryChargeLabel(battery(fraction)), label);
  }
  assert.match(batteryReserveSummary(battery(0)).detail, /^Empty\./);
  assert.match(batteryReserveSummary(battery(.002)).detail, /^On standby\./);
  assert.match(batteryReserveSummary(battery(.998)).detail, /^On standby\./);
  assert.match(batteryReserveSummary(battery(1)).detail, /^Full\./);
});
