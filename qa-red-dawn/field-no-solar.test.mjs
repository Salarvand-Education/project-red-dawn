import assert from 'node:assert/strict';
import test from 'node:test';
import {STAGES,daylightAt} from '../src/gameplay/TerraformBalance.js';
import {createGame} from './harness.mjs';

const baseline=stage=>Object.assign({},...STAGES.slice(0,stage).map(phase=>phase.gate));
const stage4={schema:1,stage:4,values:{...baseline(4),oxygen:5100,biomass:3900},fieldJobsDone:[0]};
const dusk=daylightAt((17+32/60)/24);
const buildList=(...kinds)=>kinds.map((kind,index)=>({kind,x:index*7,z:0}));
const capture=bus=>{let record;bus.on('terraform:stats',data=>{record=data.fieldJob;});return ()=>record;};

test('no-solar job keeps darkness, three arrays and 92% aggregate while blocking active solar only in local solo',()=>{
  const {terra,build,environment,bus,inventory}=createGame();
  const report=capture(bus);terra.options.requireNoActiveSolarField=()=>true;
  terra.restore(stage4);inventory.restore({items:{}});
  build.buildings=buildList(...Array(3).fill('ecosystem_array'),'thermal_generator','thermal_generator','solar_panel');
  terra.counts.ecosystem_array=3;
  environment.daylight=dusk;build.power.factor=1;terra.publish();
  assert.equal(report().title,'Maintain the arrays without solar power');
  assert.equal(report().ready,false);
  assert.match(report().detail,/Wait until solar panels stop generating/);
  assert.equal(terra.completeFieldJob(),false);
  assert.deepEqual(terra.fieldJobsDone,[0]);
  terra.options.requireNoActiveSolarField=()=>false;terra.publish();
  assert.equal(report().ready,true);
  assert.doesNotMatch(report().detail,/stop generating/);
  terra.options.requireNoActiveSolarField=()=>true;
  build.buildings=build.buildings.filter(b=>b.kind!=='solar_panel');terra.publish();
  assert.equal(report().ready,true,'non-solar dusk still qualifies');
  build.buildings.push(...buildList('solar_panel'));environment.daylight=0;terra.publish();
  assert.equal(report().ready,true,'idle solar panels need not be removed');
  terra.counts.ecosystem_array=2;terra.publish();assert.equal(report().ready,false);
  terra.counts.ecosystem_array=3;build.power.factor=.9199;terra.publish();assert.equal(report().ready,false);
  build.power.factor=.92;environment.daylight=.16;build.buildings.pop();terra.publish();assert.equal(report().ready,true);
  environment.daylight=.1601;terra.publish();assert.equal(report().ready,false);
  assert.match(report().detail,/Run the check at night/);
  environment.daylight=0;build.buildings.push(...buildList('solar_panel'));terra.publish();
  assert.equal(terra.completeFieldJob(),true);assert.deepEqual(terra.fieldJobsDone,[0,1]);
  assert.equal(inventory.count('spore'),4);assert.equal(inventory.count('cobalt'),2);
  terra.restore({...stage4,fieldJobsDone:[0,1]});terra.publish();
  assert.doesNotMatch(report().title,/Maintain the arrays/);assert.deepEqual(terra.fieldJobsDone,[0,1]);
});

test('stage two night reserve still accepts the old low-light cutoff and power from all sources',()=>{
  const {terra,build,environment,bus}=createGame();
  const report=capture(bus);terra.options.requireNoActiveSolarField=()=>true;
  terra.restore({schema:1,stage:2,values:{...baseline(2),water:880},fieldJobsDone:[0]});
  build.buildings=buildList('thermal_generator','solar_panel');
  terra.counts.thermal_generator=1;environment.daylight=dusk;build.power.factor=.9;terra.publish();
  assert.equal(report().title,'Prove the nighttime reserve grid');
  assert.equal(report().ready,true);
  assert.equal(terra.completeFieldJob(),true);assert.deepEqual(terra.fieldJobsDone,[0,1]);
});
