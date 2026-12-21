import assert from 'node:assert/strict';
import test from 'node:test';
import {BALANCE,STAGES} from '../src/gameplay/TerraformBalance.js';
import {createGame} from './harness.mjs';

const radius=BALANCE.survival.outpostRadius;
const cutoff=BALANCE.power.outpostMinFactor;
function setup({local=true,localFactor=cutoff,wholeGrid=.4,position=radius,previouslyDone=false}={}) {
  const game=createGame();
  const outpost={kind:'oxygen_outpost',x:0,z:0},far={kind:'oxygen_outpost',x:-20,z:0};
  game.build.buildings=[outpost,far];
  game.build.power={factor:wholeGrid,priority:{mode:'priority',byBuilding:new Map([[outpost,{factor:localFactor}],[far,{factor:1}]])}};
  game.terra.options.requirePoweredFieldRefill=()=>local;
  game.terra.restore({schema:1,stage:3,values:{...Object.assign({},...STAGES.slice(0,3).map(s=>s.gate)),oxygen:500,biomass:340},fieldJobsDone:previouslyDone?[0]:[]});
  game.pose(position,0);
  let report;
  game.bus.on('terraform:stats',state=>{report=state.fieldJob;});
  game.terra.publish();
  return {game,report};
}

test('local field refill reads delivered power for an in-range outpost, not a distant outpost or the overall grid',()=>{
  const {game,report}=setup({localFactor:cutoff-.00001,wholeGrid:.99});
  assert.equal(report.ready,false);
  const values=game.inventory.serialize();
  assert.equal(game.terra.completeFieldJob(),false);
  assert.deepEqual(game.inventory.serialize(),values);
  assert.deepEqual(game.terra.serialize().fieldJobsDone,[]);
});

test('the local field check includes exact power and 7 m edges and does not adopt the longer refill radius',()=>{
  const {game,report}=setup();
  assert.equal(report.ready,true);
  const cobalt=game.inventory.count('cobalt'), oxygen=game.inventory.count('oxygen_capsule');
  assert.equal(game.terra.completeFieldJob(),true);
  assert.equal(game.inventory.count('cobalt'),cobalt+3);
  assert.equal(game.inventory.count('oxygen_capsule'),oxygen+3);
  assert.deepEqual(game.terra.serialize().fieldJobsDone,[0]);
  assert.equal(game.terra.completeFieldJob(),false);
  assert.equal(setup({position:radius+.01,localFactor:1}).report.ready,false);
});

test('preview keeps the original aggregate requirement, and old completions remain complete',()=>{
  assert.equal(setup({local:false,localFactor:0,wholeGrid:.8}).report.ready,true);
  assert.equal(setup({local:false,localFactor:1,wholeGrid:.4}).report.ready,false);
  const prior=setup({previouslyDone:true,localFactor:0,wholeGrid:.8});
  assert.notEqual(prior.report.title,'Establish a powered field refill');
  assert.deepEqual(prior.game.terra.serialize().fieldJobsDone,[0]);
});

test('a different power-gated field assignment retains its aggregate requirement',()=>{
  const {game}=setup({localFactor:1,wholeGrid:.9});
  game.terra.stage=0;
  game.terra.fieldJobsDone=[0];
  Object.assign(game.terra.values,{pressure:35,heat:27});
  game.build.buildings=[1,2,3].map(x=>({kind:'wind_turbine',x,z:0}));
  let report;game.bus.on('terraform:stats',state=>{report=state.fieldJob;});
  game.terra.publish();
  assert.equal(report.title,'Check the first grid under load');
  assert.equal(report.ready,false);
  assert.match(report.detail,/Supply at least 95% grid power/);
  game.build.power.factor=.96;
  game.terra.publish();
  assert.equal(report.ready,true);
});
