import test from 'node:test';
import assert from 'node:assert/strict';
import { GridBattery,GRID_BATTERY } from '../src/gameplay/GridBattery.js';
import { createGame } from './harness.mjs';

const power=(produced,consumed)=>({produced,consumed,low:consumed>produced,factor:consumed?Math.min(1,produced/consumed):1});
const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-8,`${actual} vs ${expected}`);

test('uninstalled battery has no save state and returns the exact original grid result', () => {
  const battery=new GridBattery();
  battery.restore(undefined);
  const raw=power(5,9);
  assert.equal(battery.apply(raw,120),raw);
  assert.equal(battery.serialize(),undefined);
});

test('buy/install is phase-gated and transactional, and does not mint energy', () => {
  const {inventory}=createGame();
  const battery=new GridBattery();
  inventory.restore({items:{silicate:3,magnesium:2,cobalt:1}});
  const before=inventory.serialize();
  assert.equal(battery.install(inventory,0).reason,'Unlocks at Blue Sky');
  assert.equal(battery.install(inventory,1).reason,'Not enough materials.');
  assert.deepEqual(inventory.serialize(),before);
  assert.equal(battery.serialize(),undefined);
  inventory.add('cobalt');
  assert(battery.install(inventory,1).ok);
  assert.deepEqual(inventory.serialize(),{items:{}});
  assert.equal(battery.install(inventory,1).reason,'Grid Battery already installed');
  assert.equal(battery.energy,0);
});

test('excess power charges up to 5 kW; night output is bounded by both rate and stored energy', () => {
  const battery=new GridBattery();
  battery.restore({schema:1,installed:true,energy:0});
  const dry=battery.apply(power(12,3),0);
  assert.equal(dry.battery.charging,GRID_BATTERY.maxTransfer);
  assert.equal(battery.energy,0);
  const charged=battery.apply(power(12,3),30);
  assert.equal(charged.battery.energy,150);
  assert.equal(charged.battery.discharging,0);
  const short=battery.apply(power(0,8),20);
  assert.equal(short.battery.energy,50);
  assert.equal(short.battery.discharging,5);
  assert.equal(short.factor,5/8);
  const drained=battery.apply(power(0,8),20);
  assert.equal(drained.battery.energy,0);
  assert.equal(drained.battery.discharging,2.5);
  assert.equal(battery.apply(power(0,8),20).factor,0);
});

test('charge, delivery and accepted energy conserve the grid tally across save/reload and partial ticks', () => {
  const battery=new GridBattery();
  battery.restore({schema:1,installed:true,energy:290});
  for (const [gen,demand,dt] of [[12,0,4],[4,1,12],[0,13,.04],[0,3,45],[4,4,180],[2,6,600]]) {
    const start=battery.energy;
    const read=JSON.parse(JSON.stringify(battery.serialize()));
    const replay=new GridBattery();
    replay.restore(read);
    const output=battery.apply(power(gen,demand),dt);
    assert.deepEqual(output,replay.apply(power(gen,demand),dt));
    const {charging,discharging,energy}=output.battery;
    close(start+charging*dt-discharging*dt,energy);
    assert(!(charging&&discharging) && energy>=0 && energy<=GRID_BATTERY.capacity);
    const delivered=demand*output.factor;
    const spilled=gen+discharging-delivered-charging;
    assert(spilled>=-1e-7);
    close(gen*dt+start,delivered*dt+energy+Math.max(0,spilled)*dt);
  }
  battery.restore({schema:1,installed:true,energy:Infinity});
  assert.equal(battery.energy,0);
});
