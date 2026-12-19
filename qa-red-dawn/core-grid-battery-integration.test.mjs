import assert from 'node:assert/strict';
import test from 'node:test';
import { GridBattery } from '../src/gameplay/GridBattery.js';
import { createGame } from './harness.mjs';

const fixture=()=>{
  const game=createGame();
  game.terra.stage=1;
  game.build.placeAt('solar_panel',24,22);
  game.build.placeAt('drill_t1',20,22);
  game.build.placeAt('crafting_station',24,27);
  return game;
};

test('actual BuildSystem update remains identical when the reserve has not been installed', () => {
  const base=fixture(), withHook=fixture();
  const battery=new GridBattery();
  withHook.build.world.applyGridReserve=(raw,dt)=>battery.apply(raw,dt);
  for (const daylight of [1,0.9,.45,0]) {
    base.environment.daylight=daylight;
    withHook.environment.daylight=daylight;
    base.tick(.05); withHook.tick(.05);
    assert.deepEqual(withHook.build.power,base.build.power);
    assert.deepEqual(withHook.terra.serialize(),base.terra.serialize());
  }
  assert.equal(battery.serialize(),undefined);
});

test('daytime solar charges a purchased module; actual grid serves a load after sunset until empty', () => {
  const game=fixture();
  const battery=new GridBattery();
  battery.restore({schema:1,installed:true,energy:0});
  game.build.world.applyGridReserve=(raw,dt)=>battery.apply(raw,dt);
  game.tick(10,{simulateSurvival:false});
  assert.equal(game.build.power.battery.energy,50);
  assert.equal(game.build.power.battery.generation,12);
  game.environment.daylight=0;
  game.tick(5,{simulateSurvival:false});
  assert.equal(game.build.power.battery.generation,0);
  assert.equal(game.build.power.battery.discharging,4);
  assert.equal(game.build.power.factor,1);
  assert.equal(game.build.power.battery.energy,30);
  game.tick(10,{simulateSurvival:false});
  assert.equal(game.build.power.factor,.75);
  assert.equal(game.build.power.battery.energy,0);
  game.tick(.05,{simulateSurvival:false});
  assert.equal(game.build.power.factor,0);
  assert.equal(game.build.power.low,true);
});
