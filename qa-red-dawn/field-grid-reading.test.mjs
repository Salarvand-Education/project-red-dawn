import assert from 'node:assert/strict';
import test from 'node:test';
import {STAGES} from '../src/gameplay/TerraformBalance.js';
import {createGame} from './harness.mjs';

test('a local blocked aggregate field reading neither rounds up to the target nor changes the target',()=>{
  const {terra,build,bus}=createGame();
  build.buildings=[1,2,3].map(x=>({kind:'wind_turbine',x,z:0}));
  terra.restore({schema:1,stage:0,values:{pressure:35,heat:27},fieldJobsDone:[0]});
  let report;bus.on('terraform:stats',state=>{report=state.fieldJob;});
  terra.options.showFieldGridReading=()=>true;
  build.power.factor=.9499;terra.publish();
  assert.equal(report.title,'Check the first grid under load');
  assert.equal(report.ready,false);
  assert.match(report.detail,/Grid power is below 95%/);
  assert.equal(terra.completeFieldJob(),false);
  build.power.factor=.95;terra.publish();
  assert.equal(report.ready,true);
  assert.doesNotMatch(report.detail,/below 95%/);
  build.power.factor=.9499;terra.options.showFieldGridReading=()=>false;terra.publish();
  assert.equal(report.ready,false);
  assert.match(report.detail,/Supply at least 95% grid power/);
});

test('the nearby oxygen-outpost assignment does not reuse the aggregate reading',()=>{
  const {terra,build,bus,pose}=createGame();
  build.buildings=[{kind:'oxygen_outpost',x:0,z:0}];
  pose(0,0);
  build.power.factor=.5;
  terra.restore({schema:1,stage:3,values:{...Object.assign({},...STAGES.slice(0,3).map(s=>s.gate)),oxygen:500,biomass:340},fieldJobsDone:[]});
  let report;bus.on('terraform:stats',state=>{report=state.fieldJob;});
  terra.options.showFieldGridReading=()=>true;
  terra.publish();
  assert.equal(report.title,'Establish a powered field refill');
  assert.equal(report.ready,false);
  assert.match(report.detail,/Supply at least 55% grid power/);
  assert.doesNotMatch(report.detail,/Grid power:/);
});
