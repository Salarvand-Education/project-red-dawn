import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame } from './harness.mjs';
import { GridBattery } from '../src/gameplay/GridBattery.js';
import { computePower } from '../src/gameplay/Machines.js';
import { createDrillRetrofits, DRILL_RETROFITS, projectMachineDefinition, RETROFIT_BENCH } from '../src/gameplay/MachineRetrofits.js';
import { MACHINES, STAGES } from '../src/gameplay/TerraformBalance.js';

const stock = {filter_mesh:3,titanium:8,cobalt:4,silicate:2};
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8,`${a} should equal ${b}`);
function fixture() {
  const game = createGame();
  let research = false;
  const player = {x:22,y:0,z:25};
  game.build.world.hasRetrofitResearch = () => research;
  const service = createDrillRetrofits({build:game.build,inventory:game.inventory,
    playerPosition:() => player, researchComplete:game.build.world.hasRetrofitResearch});
  const blue = () => game.terra.restore({schema:1,stage:1,values:{...STAGES[0].gate}});
  const drill = game.build.placeAt('drill_t1',22,22);
  const other = game.build.placeAt('drill_t1',26,22);
  const bench = () => game.build.placeAt(RETROFIT_BENCH.kind,19,25);
  return { ...game,player,service,drill,other,bench,blue,certify:() => { research=true; } };
}

test('drill retrofit checks stage, real expedition research, bench kind, live target, range and water', () => {
  const g=fixture();
  g.inventory.restore({items:stock});
  assert.match(g.build.lockReason(RETROFIT_BENCH.kind),/Blue Sky/);
  assert.match(g.service.lock(g.drill),/Blue Sky/);
  g.blue();
  const station=g.build.placeAt('crafting_station',19,25);
  assert.match(g.service.lock(g.drill),/complete a Barren Wasteland expedition/i);
  assert.equal(g.build.startPlacement(RETROFIT_BENCH.kind),false);
  g.certify();
  assert.equal(g.build.lockReason(RETROFIT_BENCH.kind),'');
  assert.match(g.service.lock(g.drill),/Place a dry Retrofit Bench/);
  g.build.remove(station,{refund:false});
  g.bench();
  g.player.z=33;
  assert.match(g.service.lock(g.drill),/Move within/);
  g.player.z=25;
  assert.equal(g.service.lock(g.drill),'');
  assert.match(g.service.lock({...g.drill}),/placed Drill/);
  g.build.world.isSubmerged=(x,z)=>x===22 && z===22;
  assert.match(g.service.lock(g.drill),/above water/);
  g.build.world.isSubmerged=(x,z)=>x===19 && z===25;
  assert.match(g.service.lock(g.drill),/dry Retrofit Bench/);
  assert.equal(g.service.perform(g.drill,'high_flow').ok,false);
  assert.deepEqual(g.inventory.items,stock);
});

test('fit/removal is atomic per drill; duplicate work, a full refund stack, and early dismantle are blocked', () => {
  const g=fixture(); g.blue(); g.certify(); g.bench();
  g.inventory.restore({items:{titanium:1}});
  assert.equal(g.service.perform(g.drill,'high_flow').reason,'insufficient_inputs');
  assert.equal(g.drill.retrofit,null);
  assert.deepEqual(g.inventory.items,{titanium:1});
  g.inventory.restore({items:stock});
  assert.equal(g.service.perform(g.drill,'high_flow',{dryRun:true}).ok,true);
  assert.deepEqual(g.inventory.items,stock);
  assert.equal(g.service.perform(g.drill,'high_flow').ok,true);
  assert.deepEqual(g.inventory.items,{filter_mesh:2,titanium:5,cobalt:2,silicate:2});
  assert.equal(g.service.perform(g.drill,'eco').ok,false);
  assert.equal(g.service.perform(g.drill,'high_flow').ok,false);
  assert.equal(g.other.retrofit,null);
  assert.equal(g.build.remove(g.drill),false);
  assert.ok(g.build.byId.has(g.drill.id));
  g.inventory.add('filter_mesh',997);
  assert.equal(g.service.perform(g.drill,'remove').reason,'output_full');
  assert.equal(g.drill.retrofit,'high_flow');
  assert.equal(g.inventory.count('filter_mesh'),999);
  g.inventory.remove('filter_mesh',997);
  assert.equal(g.service.perform(g.drill,'remove').ok,true);
  assert.deepEqual(g.inventory.items,stock);
  assert.equal(g.service.perform(g.drill,'remove').ok,false);
  assert.equal(g.build.remove(g.drill),true);
  assert.ok(!g.build.byId.has(g.drill.id));
});

test('ordinary building rows stay byte-compatible while independent drill tags restore and malformed tags do not', () => {
  const g=fixture(); g.blue(); g.certify(); g.bench();
  g.inventory.restore({items:stock});
  assert.equal(g.service.perform(g.drill,'eco').ok,true);
  const rows=g.build.serialize();
  assert.deepEqual(rows[0],{kind:'drill_t1',x:22,z:22,rotY:0,retrofit:'eco'});
  assert.deepEqual(rows[1],{kind:'drill_t1',x:26,z:22,rotY:0});
  g.build.restore([ rows[2],rows[1],rows[0] ]);
  assert.ok(g.build.buildings.every(b=>b.id!==g.drill.id && b.id!==g.other.id));
  assert.equal(g.build.buildings[1].retrofit,null);
  assert.equal(g.build.buildings[2].retrofit,'eco');
  assert.deepEqual(g.build.serialize(),[ rows[2],rows[1],rows[0] ]);
  const malformed=[{...rows[0],retrofit:'__proto__'}, {...rows[1],retrofit:{id:'eco'}},
    {...rows[0],x:35,retrofit:'high_flow'}, {...rows[0],x:35.004,retrofit:'eco'},
    {...rows[2],retrofit:'eco'}, {...rows[0],x:90,retrofit:'eco'}];
  g.build.restore(malformed);
  assert.ok(g.build.serialize().every(b=>!Object.hasOwn(b,'retrofit')));
  const unresearched=fixture(); unresearched.blue(); unresearched.build.restore(rows);
  assert.ok(unresearched.build.serialize().every(b=>!Object.hasOwn(b,'retrofit')));
  assert.deepEqual(unresearched.build.buildings.map(b=>b.kind),rows.map(row=>row.kind));
});

test('effective demand is dispatched once; a committed reserve and one brownout factor feed pressure', () => {
  const g=fixture(); g.blue(); g.certify(); g.bench(); g.inventory.restore({items:stock});
  const wind=g.build.placeAt('wind_turbine',16,25), heater=g.build.placeAt('heater_t1',29,22);
  const def=MACHINES.drill_t1;
  assert.equal(projectMachineDefinition(g.drill,def),def);
  assert.equal(computePower(g.build.buildings,0,1).consumed,9);
  assert.equal(g.service.perform(g.drill,'eco').ok,true);
  const eco=projectMachineDefinition(g.drill,def);
  assert.equal(eco.powerUse,2); close(eco.outputs.pressure,.075);
  assert.equal(computePower(g.build.buildings,0,1).consumed,8);
  g.player.x=24;
  assert.equal(g.service.perform(g.other,'high_flow').ok,true);
  const high=projectMachineDefinition(g.other,def);
  assert.equal(high.powerUse,5); close(high.outputs.pressure,.12);
  assert.equal(def.powerUse,3); close(def.outputs.pressure,.075);
  assert.equal(computePower(g.build.buildings,0,1).consumed,10);
  const observed = new Map();
  const withPerks=computePower(g.build.buildings,0,1,{demand:{drill_t1:1}},(b,kW)=>{
    assert.ok(!observed.has(b)); observed.set(b,kW);
  });
  assert.equal(withPerks.consumed,8);
  assert.equal(observed.get(g.drill),1); assert.equal(observed.get(g.other),4);
  assert.equal(observed.get(wind),0); assert.equal(observed.get(heater),3);
  const battery = new GridBattery(); battery.restore({schema:1,installed:true,energy:2});
  const preview=computePower(g.build.buildings,0,1);
  battery.apply(preview);
  assert.equal(battery.energy,2);
  let reserveCommits=0;
  g.build.world.applyGridReserve=(raw,dt)=>{if(dt>0) reserveCommits++;return battery.apply(raw,dt);};
  g.tick(1,{simulateSurvival:false});
  assert.equal(reserveCommits,1); assert.equal(battery.energy,0);
  close(g.build.power.factor,.7);
  close(g.terra.rates.pressure,(.075+.12)*.7);
  close(g.terra.values.pressure,64+(.075+.12)*.7);
  assert.equal(g.terra.counts.drill_t1,2);
  assert.equal(g.terra.stage,1);
  assert.equal(g.drill.kind,'drill_t1'); assert.equal(g.other.kind,'drill_t1');
  assert.ok(DRILL_RETROFITS.eco.cost.filter_mesh);
});
