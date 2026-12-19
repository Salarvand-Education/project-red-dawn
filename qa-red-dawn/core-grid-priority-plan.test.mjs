import assert from 'node:assert/strict';
import test from 'node:test';
import { planPriorityGrid } from '../src/gameplay/GridPriorityPlan.js';
import { GridBattery, GRID_BATTERY } from '../src/gameplay/GridBattery.js';
import { computePower } from '../src/gameplay/Machines.js';

const plan=options=>planPriorityGrid({enabled:true,generation:0,seconds:1,loads:[],...options});
const loads=[{id:'optional',demand:4,priority:'deferred'}, {id:'life',demand:2,priority:'essential'},
  {id:'research',demand:4}, {id:'support',demand:1,priority:'essential'}];
const near=(a,b,t=1e-9)=>assert(Math.abs(a-b)<=t,`${a} != ${b}`);
const rates=snapshot=>Object.fromEntries(snapshot.allocations.map(row=>[row.id,row.factor]));

test('legacy/off preserves exact actual proportional snapshot including battery metadata',()=>{
  const existing=computePower([{kind:'wind_turbine'},{kind:'heater_t1'},{kind:'heater_t1'}],0,3);
  const battery=new GridBattery();
  battery.restore({schema:1,installed:true,energy:.5});
  const baseline=battery.apply(existing,2);
  assert.equal(baseline.factor,.875);
  assert.equal(baseline.low,true);
  const state=battery.serialize();
  for (const opts of [{},{enabled:false},{enabled:'true'},{enabled:0}]) {
    const out=planPriorityGrid({...opts,baseline,generation:-Infinity,loads:[null]});
    assert.equal(out.mode,'legacy');
    assert.strictEqual(out.power,baseline);
    assert.deepEqual(battery.serialize(),state);
  }
});

test('tiers serve in order, share a shortage proportionally and recover without stored locks',()=>{
  const half=plan({generation:1.5,loads});
  assert.deepEqual(rates(half),{life:.5,support:.5,research:0,optional:0});
  assert.equal(half.unserved,9.5);
  assert.deepEqual(half,plan({generation:1.5,loads:loads.slice().reverse()}));
  assert.deepEqual(rates(plan({generation:5,loads})),{life:1,support:1,research:.5,optional:0});
  assert.deepEqual(rates(plan({generation:9,loads})),{life:1,support:1,research:1,optional:.5});
  assert.deepEqual(rates(plan({generation:12,loads})),{life:1,support:1,research:1,optional:1});
  assert.deepEqual(rates(plan({generation:0,loads})),{life:0,support:0,research:0,optional:0});
});

test('dispatch budgets by demand, battery energy over the step and the transfer ceiling independently',()=>{
  const active=Object.freeze({energy:100,maxDischarge:8});
  let result=plan({generation:1,seconds:3,battery:active,loads});
  assert.equal(result.discharging,GRID_BATTERY.maxTransfer);
  assert.equal(result.energyUsed,15);
  assert.equal(result.served,6);
  result=plan({generation:3,seconds:4,battery:{energy:1},loads});
  assert.equal(result.discharging,.25);
  assert.equal(result.energyUsed,1);
  assert.equal(result.served,3.25);
  result=plan({generation:1,seconds:2,battery:{energy:99,maxDischarge:.7},loads});
  near(result.discharging,.7);
  near(result.energyUsed,1.4);
  result=plan({generation:10.5,seconds:2,battery:active,loads});
  near(result.discharging,.5);
  near(result.energyUsed,1);
  result=plan({generation:13,seconds:2,battery:active,loads});
  assert.equal(result.discharging,0);
  assert.equal(result.energyUsed,0);
  assert.equal(result.demand,result.served);
  assert.deepEqual(active,{energy:100,maxDischarge:8});
});

test('zero-demand loads require no budget; invalid snapshots fail closed without any writes',()=>{
  const dry=plan({loads:[{id:'idle',priority:'essential',demand:0}]});
  assert.equal(dry.served,0);
  assert.deepEqual(rates(dry),{idle:1});
  assert.equal(plan({generation:NaN}).reason,'invalid_supply');
  assert.equal(plan({seconds:0}).reason,'invalid_supply');
  assert.equal(plan({battery:{energy:301}}).reason,'invalid_battery');
  assert.equal(plan({battery:{energy:4,maxDischarge:NaN}}).reason,'invalid_battery');
  assert.equal(plan({loads:[...loads,loads[0]]}).reason,'invalid_load');
  assert.equal(plan({loads:[{id:'a',priority:'unknown',demand:1}]}).reason,'invalid_load');
  assert.equal(plan({loads:[{id:'a',demand:-1}]}).reason,'invalid_load');
  assert.equal(plan({loads:[{id:'a',demand:Number.MAX_VALUE},{id:'b',demand:Number.MAX_VALUE}]}).reason,'demand_overflow');
});

test('conserves generated and battery-served power across variable mixed tiers and time steps',()=>{
  for (let i=1;i<140;i++) {
    const generation=(i*7%121)/10, seconds=(i*3%29+1)/11, energy=(i*5%41)/3;
    const cases=loads.map((row,j)=>({...row,demand:(i*17+j*41)%145/15}));
    const snapshot=plan({generation,seconds,battery:{energy},loads:cases});
    assert(snapshot.ok);
    near(snapshot.demand,snapshot.served+snapshot.unserved);
    assert(snapshot.served<=snapshot.available+1e-9);
    assert(snapshot.discharging<=GRID_BATTERY.maxTransfer+1e-9);
    assert(snapshot.energyUsed<=energy+1e-9);
    near(snapshot.energyUsed,snapshot.discharging*seconds);
    for (const allocation of snapshot.allocations) {
      assert(allocation.factor>=0 && allocation.factor<=1+1e-9);
      near(allocation.served,allocation.demand*allocation.factor);
    }
    assert.deepEqual(snapshot,plan({generation,seconds,battery:{energy},loads:cases.slice().reverse()}));
  }
});
