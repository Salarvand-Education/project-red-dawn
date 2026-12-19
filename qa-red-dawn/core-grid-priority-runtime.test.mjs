import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from './harness.mjs';
import { GridBattery } from '../src/gameplay/GridBattery.js';
import { GridPrioritySettings } from '../src/gameplay/GridPrioritySettings.js';
import { distributeGridPower, factorForLoad, outpostCanRefill } from '../src/gameplay/GridPriorityRuntime.js';
import { CondenserWater } from '../src/gameplay/CondenserWater.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { BALANCE, EXPEDITION_SITES, MACHINES, STAGES, machineUnlocked } from '../src/gameplay/TerraformBalance.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const allowed=Object.keys(MACHINES).filter(kind=>MACHINES[kind].powerUse>0);
function rig(stage=0,enabled=true) {
  const g=createGame(), settings=new GridPrioritySettings(allowed);
  g.terra.restore({schema:1,stage,values:Object.assign({},...STAGES.slice(0,stage).map(p=>p.gate))});
  settings.setEnabled(enabled);
  g.build.world.gridPriorityEnabled=()=>settings.enabled;
  g.build.world.allocateGridPriority=(p,l)=>distributeGridPower(p,l,settings);
  g.build.world.isOxygenOutpostNear=(x,z)=>outpostCanRefill(g.build.power,g.build.buildings,b=>machineUnlocked(b.kind,g.terra.stage),x,z,
    BALANCE.survival.outpostRadius,BALANCE.power.outpostMinFactor);
  const place=(kind,x=25+g.build.buildings.length*4,z=16)=>g.build.placeAt(kind,x,z);
  const step=(dt=1)=>g.tick(dt,{simulateSurvival:false});
  return {g,settings,place,step};
}

test('legacy without a policy never adds a save field or changes proportional machine behavior',()=>{
  const a=rig(0,false), b=rig(0,false);
  delete b.g.build.world.gridPriorityEnabled; delete b.g.build.world.allocateGridPriority;
  for(const f of [a,b])for(const kind of ['wind_turbine','drill_t1','heater_t1','crafting_station'])f.place(kind);
  for(const daylight of [0,1,.5]) {
    a.g.environment.daylight=b.g.environment.daylight=daylight;
    a.step();b.step();assert.deepEqual(a.g.build.power,b.g.build.power);assert.deepEqual(a.g.terra.serialize(),b.g.terra.serialize());
    assert.deepEqual(a.g.terra.rates,b.g.terra.rates);
  }
  assert.equal(a.settings.serialize(),undefined);
  a.settings.restore({schema:1,enabled:true,overrides:{oxygen_outpost:'deferred',bogus:'essential',heater_t1:'bad'}});
  assert.deepEqual(a.settings.serialize(),{schema:1,enabled:true,overrides:{oxygen_outpost:'deferred'}});
  a.settings.setEnabled(false);
  assert.deepEqual(a.settings.serialize(),{schema:1,enabled:false,overrides:{oxygen_outpost:'deferred'}});
  a.settings.restore(undefined);assert.equal(a.settings.serialize(),undefined);
});

test('effective machine allocation, animations, per-device planetary output exactly once, and recovery',()=>{
  const f=rig(); const wind=f.place('wind_turbine'), drill=f.place('drill_t1'), heater=f.place('heater_t1'), station=f.place('crafting_station');
  f.settings.setTier(drill.kind,'essential');f.settings.setTier(station.kind,'deferred');
  const speeds={};
  for(const b of [wind,drill,heater,station]){
    const real=b.api.update;b.api.update=(dt,t,ctx)=>{speeds[b.kind]=ctx.speed;return real(dt,t,ctx);};
  }
  f.step();const {power}=f.g.build;
  near(power.factor,5/7);assert.equal(factorForLoad(power,drill),1);near(factorForLoad(power,heater),2/3);assert.equal(factorForLoad(power,station),0);
  assert.deepEqual(speeds,{wind_turbine:1,drill_t1:1,heater_t1:2/3,crafting_station:0});
  near(f.g.terra.values.pressure,.075);near(f.g.terra.values.heat,.06*(2/3));
  f.g.build.world.getExpeditionPerks=()=>({demand:{heater_t1:1}}); f.step();
  assert.equal(f.g.build.power.priority.groups.get('heater_t1').demand,2);
  assert.equal(factorForLoad(f.g.build.power,heater),1);
  f.place('wind_turbine');f.step();assert.equal(factorForLoad(f.g.build.power,station),1);assert.equal(f.g.build.power.factor,1);
});

test('two machines at the same tier share shortfall by requested kW',()=>{
  const f=rig();f.place('wind_turbine');const a=f.place('drill_t1'),b=f.place('drill_t1'),c=f.place('heater_t1');
  f.settings.setTier('heater_t1','deferred');f.step();
  near(factorForLoad(f.g.build.power,a),5/6);near(factorForLoad(f.g.build.power,b),5/6);assert.equal(factorForLoad(f.g.build.power,c),0);
  near(f.g.terra.rates.pressure,.15*(5/6));assert.equal(f.g.terra.rates.heat,0);
});

test('single battery mutation, bounded discharge, empty fallback, and unaffecting zero-step preview',()=>{
  const f=rig(1);f.g.environment.daylight=0;
  const drill=f.place('drill_t1'),heater=f.place('heater_t1');f.settings.setTier(drill.kind,'essential');
  const battery=new GridBattery();battery.restore({schema:1,installed:true,energy:7});
  const applied=[];
  f.g.build.world.applyGridReserve=(raw,dt)=>{applied.push(dt);return battery.apply(raw,dt);};
  const initial=battery.serialize();
  for(let i=0;i<4;i++){
    const {raw,loads}=f.g.build.sampleGrid(0,true);const p=f.g.build.allocateGrid(battery.apply(raw),loads);
    assert.equal(p.battery.discharging,5);assert.equal(factorForLoad(p,drill),1);assert.deepEqual(battery.serialize(),initial);
  }
  f.step();assert.deepEqual(applied,[1]);assert.equal(battery.energy,2);assert.equal(f.g.build.power.battery.discharging,5);
  near(factorForLoad(f.g.build.power,heater),2/3);
  f.step();assert.deepEqual(applied,[1,1]);assert.equal(battery.energy,0);assert.equal(f.g.build.power.battery.discharging,2);
  near(factorForLoad(f.g.build.power,drill),2/3);assert.equal(factorForLoad(f.g.build.power,heater),0);
  f.step();assert.equal(factorForLoad(f.g.build.power,drill),0);assert.equal(f.g.build.power.factor,0);
  f.g.environment.daylight=1;f.place('solar_panel');f.step();assert.equal(battery.energy,5);
  assert.equal(f.g.build.power.produced-f.g.build.power.consumed-f.g.build.power.battery.charging,1,
    'only 1 kW remains for a flexible extractor or fabricator after reserve charging');
  battery.restore({schema:1,installed:true,energy:300});f.step();assert.equal(battery.energy,300);
  assert.equal(f.g.build.power.produced-f.g.build.power.consumed-f.g.build.power.battery.charging,6);
});

test('actual condenser bottles and planetary uptake follow delivered device power, not aggregate',()=>{
  const f=rig(2);f.place('wind_turbine');const con=f.place('condenser',25,10);f.place('climate_array',29,10);
  const bottles=new CondenserWater();
  const close={schema:1,entries:[{key:'2500:1000:0',progress:59.5,bottles:0}]};
  bottles.restore(close,f.g.build.buildings);f.settings.setTier('climate_array','essential');f.settings.setTier('condenser','deferred');f.step();
  const conditions=()=>({stage:2,factor:f.g.build.power.factor,factorFor:b=>factorForLoad(f.g.build.power,b)});
  bottles.update(1,f.g.build.buildings,conditions());
  assert.equal(bottles.inspect(con,{stage:2,factor:factorForLoad(f.g.build.power,con)}).bottles,0);assert.equal(f.g.terra.rates.water,0);
  f.settings.setTier('climate_array','deferred');f.settings.setTier('condenser','essential');f.step();
  assert.equal(f.g.build.power.factor,5/15);
  bottles.update(1,f.g.build.buildings,conditions());
  assert.equal(bottles.inspect(con,{stage:2,factor:factorForLoad(f.g.build.power,con)}).bottles,1);near(f.g.terra.rates.water,.18*5/8);
});

test('actual suit drains below the outpost 55% threshold and refills above it despite a low aggregate',()=>{
  const f=rig(3);f.place('solar_panel');f.place('heater_t1');const out=f.place('oxygen_outpost',40,20);
  f.settings.setTier('heater_t1','deferred');f.g.pose(out.x,out.z+2);f.g.stats.oxygen=50;
  f.g.environment.daylight=.09;f.step();near(factorForLoad(f.g.build.power,out),.54);
  f.g.stats.update(.5,1,f.g.camera);assert.equal(f.g.stats.inSafeZone,false);assert.ok(f.g.stats.oxygen<50);
  f.g.environment.daylight=.1;f.step();near(factorForLoad(f.g.build.power,out),.6);assert.ok(f.g.build.power.factor<.55);
  f.g.stats.update(.5,2,f.g.camera);assert.equal(f.g.stats.inSafeZone,true);assert.ok(f.g.stats.oxygen>50);
});

test('an essential machine cannot bypass the aggregate expedition or field job threshold',()=>{
  const f=rig();const g=f.g;
  const site=EXPEDITION_SITES.find(x=>x.id==='wind-mast');
  f.place('wind_turbine',site.x+1,site.z+1);const drill=f.place('drill_t1',site.x+3,site.z+2);
  f.place('heater_t1',site.x+5,site.z+3);f.place('heater_t1',site.x+5,site.z-3);
  f.settings.setTier('drill_t1','essential');f.settings.setTier('heater_t1','deferred');g.pose(site.x,site.z);
  const ex=new ExpeditionManager(g.bus,{inventory:g.inventory,buildSystem:g.build,getPlayerPosition:()=>g.camera.position,
    getDaylight:()=>g.environment.daylight,getStage:()=>g.terra.stage,getVitals:()=>g.stats.getSnapshot()});
  assert.ok(ex.start('mast-baseline'));assert.ok(ex.perform());f.step();
  assert.equal(factorForLoad(g.build.power,drill),1);near(g.build.power.factor,5/9);assert.equal(ex.perform(),false);
  f.place('wind_turbine');f.step();assert.ok(ex.perform());
  f.place('wind_turbine');for(let i=0;i<4;i++)f.place('heater_t1');
  g.terra.values.pressure=33;g.terra.values.heat=25;f.step();
  let report;g.bus.on('terraform:stats',v=>{report=v;});g.terra.publish();
  assert.match(report.fieldJob.detail,/Supply at least 95% grid power/);assert.equal(report.fieldJob.ready,false);
});

test('an adapter/snapshot mismatch falls safely back to aggregate rather than claiming full service',()=>{
  const s=new GridPrioritySettings(allowed);s.setEnabled(true);
  const b={kind:'drill_t1'}, p={produced:1,consumed:3,factor:1/3,low:true};
  const grid=distributeGridPower(p,[{building:b,kw:2}],s);
  assert.equal(grid.priority.mode,'fallback');near(factorForLoad(grid,b),1/3);
  s.setEnabled(false);assert.equal(distributeGridPower(p,null,s),p);
});
