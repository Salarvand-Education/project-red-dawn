import test from 'node:test';
import assert from 'node:assert/strict';
import { CondenserWater } from '../src/gameplay/CondenserWater.js';
import { createGame } from './harness.mjs';

const unit = (id,x=14,z=18,rotY=0) => ({id,kind:'condenser',x,z,rotY});
const full = {stage:2,factor:1};

test('normal condenser operation yields local bottles without opening any stage or power behavior', () => {
  const a = createGame(), b = createGame();
  const sidecar = new CondenserWater();
  for (const game of [a,b]) {
    game.terra.stage = 2;
    game.build.placeAt('condenser',14,18);
    game.build.placeAt('wind_turbine',15,22);
    game.build.placeAt('wind_turbine',18,25);
  }
  for (let i=0;i<121;i++) {
    a.tick(0.5,{simulateSurvival:false});
    b.tick(0.5,{simulateSurvival:false});
    sidecar.update(0.5,b.build.buildings,{stage:b.terra.stage,factor:b.build.power.factor});
  }
  assert.deepEqual(a.build.power,b.build.power);
  assert.deepEqual(a.terra.serialize(),b.terra.serialize());
  assert.deepEqual(a.inventory.serialize(),b.inventory.serialize());
  assert.equal(sidecar.inspect(b.build.buildings[0],full).bottles,1);
});

test('partial power scales the timer, zero and locked stages pause, and the output buffer caps at four', () => {
  const water = new CondenserWater(), c = unit(1);
  water.update(100,[c],{stage:1,factor:1});
  water.update(100,[c],{stage:2,factor:0});
  assert.deepEqual(water.inspect(c,{...full,factor:0}),{bottles:0,capacity:4,percent:0,running:false,power:0,secondsUntilBottle:null});
  water.update(60,[c],{stage:2,factor:0.5});
  assert.equal(water.inspect(c,full).percent,50);
  water.update(30,[c],full);
  assert.equal(water.inspect(c,full).bottles,1);
  water.update(360,[c],full);
  assert.deepEqual(water.inspect(c,full),{bottles:4,capacity:4,percent:0,running:false,power:100,secondsUntilBottle:null});
});

test('a full pocket does not lose a bottle or the saved buffer; drawing works without grid power', () => {
  const stack = createGame().inventory;
  stack.restore({items:{water_bottle:999}});
  const water = new CondenserWater(), c = unit(1);
  water.update(120,[c],full);
  const before = water.serialize([c]);
  const pocket = stack.serialize();
  assert.equal(water.draw(c,stack).reason,'output_full');
  assert.deepEqual(water.serialize([c]),before);
  assert.deepEqual(stack.serialize(),pocket);
  stack.remove('water_bottle');
  water.update(120,[c],{...full,factor:0});
  assert.deepEqual(water.draw(c,stack),{ok:true});
  assert.equal(stack.count('water_bottle'),999);
  assert.equal(water.inspect(c,full).bottles,1);
});

test('buffers and partial production reload on stable placements, not recycled runtime IDs or touching neighbors', () => {
  const water = new CondenserWater(), a = unit(1,14.123,18,0.785398), b = unit(2,22,18);
  water.update(91,[a],full);
  water.update(29,[a,b],{...full,factor:0.5});
  const saved = JSON.parse(JSON.stringify(water.serialize([a,b])));
  const reloaded = new CondenserWater(), va = unit(55,14.12,18,0.785), vb = unit(56,22,18);
  reloaded.restore(saved,[vb,va]);
  assert.deepEqual(reloaded.inspect(va,full),water.inspect(a,full));
  assert.deepEqual(reloaded.inspect(vb,full),water.inspect(b,full));
  assert.equal(reloaded.inspect(unit(1,22,18),full).bottles,0);
  reloaded.update(0,[vb],full);
  assert.equal(reloaded.inspect(va,full).bottles,0);
  reloaded.restore(saved,[va,unit(99,14.12,18,0.785)]);
  assert.equal(reloaded.inspect(va,full).bottles,0);
  reloaded.restore({schema:1,entries:[{key:'2200:1800:0',bottles:5,progress:0}]},[vb]);
  assert.equal(reloaded.serialize([vb]),undefined);
});

test('next bottle estimate uses saved work and exact delivered power without advancing production', () => {
  const water = new CondenserWater(), c = unit(1);
  water.restore({schema:1, entries:[{key:'1400:1800:0', bottles:0, progress:45}]}, [c]);
  const saved = water.serialize([c]);
  assert.equal(water.inspect(c, full).secondsUntilBottle, 15);
  assert.equal(water.inspect(c, {...full, factor:0.375}).secondsUntilBottle, 40);
  assert.equal(water.inspect(c, {...full, factor:0.025}).secondsUntilBottle, 600);
  assert.equal(water.inspect(c, {...full, stage:1}).secondsUntilBottle, null);
  assert.deepEqual(water.serialize([c]), saved);
});
