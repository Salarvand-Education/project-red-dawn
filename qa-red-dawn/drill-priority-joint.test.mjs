import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from './harness.mjs';
import { GridBattery } from '../src/gameplay/GridBattery.js';
import { GridPrioritySettings } from '../src/gameplay/GridPrioritySettings.js';
import { distributeGridPower } from '../src/gameplay/GridPriorityRuntime.js';

const equal=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const fleet=[{kind:'drill_t1',x:22,z:22,rotY:0,retrofit:'eco'},
  {kind:'drill_t1',x:26,z:22,rotY:0,retrofit:'high_flow'},
  {kind:'heater_t1',x:30,z:22,rotY:0}];
const blue={schema:1,stage:1,values:{pressure:64,heat:50,water:0,oxygen:0,biomass:0}};

test('same real machine loads and outputs with one reserve debit before and after reload',()=>{
  const g=createGame(), world=g.build.world;
  const reserve=new GridBattery(), settings=new GridPrioritySettings(['heater_t1','drill_t1']);
  g.terra.restore(blue);
  world.hasRetrofitResearch=()=>true;
  world.gridPriorityEnabled=()=>settings.enabled;
  world.allocateGridPriority=(power,loads)=>distributeGridPower(power,loads,settings);
  let positiveSteps=0;
  world.applyGridReserve=(raw,dt)=>{if(dt>0)positiveSteps++;return reserve.apply(raw,dt);};
  settings.setEnabled(true);
  settings.setTier('heater_t1','essential');
  reserve.restore({schema:1,installed:true,energy:40});
  g.build.restore(fleet);
  const prove=()=>{
    const {raw,loads}=g.build.sampleGrid(0);
    const byMode=Object.fromEntries(loads.map(({building,kw})=>[building.retrofit??building.kind,kw]));
    assert.deepEqual(byMode,{eco:2,high_flow:5,heater_t1:3});
    const before=reserve.energy;
    g.build.allocateGrid(reserve.apply(raw),loads);
    assert.equal(reserve.energy,before,'zero-time preview must not spend energy');
    const pressure=g.terra.values.pressure, heat=g.terra.values.heat, steps=positiveSteps;
    g.tick(1,{simulateSurvival:false});
    assert.equal(positiveSteps,steps+1);
    assert.equal(reserve.energy,before-5);
    const power=g.build.power;
    equal(power.factor,.5);
    for(const {building} of loads) equal(power.priority.byBuilding.get(building).factor,building.kind==='heater_t1'?1:2/7);
    equal(g.terra.values.pressure-pressure,(.075+.120)*2/7);
    equal(g.terra.values.heat-heat,.060);
    assert.equal(g.terra.counts.drill_t1,2);
  };
  prove();
  const rows=g.build.serialize(), energy=reserve.serialize(), policy=settings.serialize();
  assert.deepEqual(rows,fleet);
  g.build.restore([...rows].reverse());
  reserve.restore(energy);
  settings.restore(policy);
  prove();
  settings.setEnabled(false);
  const p=g.terra.values.pressure, h=g.terra.values.heat, b=reserve.energy;
  g.tick(1,{simulateSurvival:false});
  assert.equal(g.build.power.priority,undefined);
  assert.equal(reserve.energy,b-5);
  equal(g.terra.values.pressure-p,(.075+.120)*.5);
  equal(g.terra.values.heat-h,.060*.5);
});
