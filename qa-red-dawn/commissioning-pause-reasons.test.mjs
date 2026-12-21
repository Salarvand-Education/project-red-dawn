import assert from 'node:assert/strict';
import {test} from 'node:test';
import {EventBus} from '../src/core/EventBus.js';
import {ExpeditionManager} from '../src/gameplay/ExpeditionManager.js';
import {Inventory} from '../src/player/Inventory.js';

function rig(showCommissioningHold=true, elapsed=12, running=true) {
  const bus=new EventBus(),inventory=new Inventory(bus),buildSystem={buildings:[],power:{factor:0.5}};
  const env={daylight:1,player:{x:0,z:0},oxygen:0};
  const manager=new ExpeditionManager(bus,{inventory,buildSystem,getStage:()=>2,getDaylight:()=>env.daylight,
    getPlayerPosition:()=>env.player,getVitals:()=>({oxygen:env.oxygen}),showCommissioningHold:()=>showCommissioningHold});
  manager.restore({schema:1,active:'storm-reserve',progress:{'storm-reserve':{step:3,elapsed,running}}});
  const step=()=>manager.status().current.step;
  const addEquipment=()=>buildSystem.buildings.push({kind:'thermal_generator',x:-17,z:-51});
  return {manager,buildSystem,env,step,addEquipment};
}

test('timer notes identify only gates that actually stop elapsed time',()=>{
  const {manager,buildSystem,env,step,addEquipment}=rig();
  const before=manager.serialize();
  assert.deepEqual(step().timerBlockers,['local-thermal_generator','power','darkness']);
  assert.deepEqual(manager.serialize(),before);
  addEquipment();buildSystem.power.factor=1;
  assert.deepEqual(step().timerBlockers,['darkness']);
  manager.update(1);assert.equal(step().elapsed,12);
  env.daylight=0;
  assert.equal(step().timerBlockers,undefined);
  assert(step().checks.some(check=>check.id==='range'&&!check.ok));
  assert(step().checks.some(check=>check.id==='oxygen'&&!check.ok));
  manager.update(1);assert.equal(step().elapsed,13);
  buildSystem.power.factor=0.61;manager.update(1);
  assert.equal(step().elapsed,13);assert.deepEqual(step().timerBlockers,['power']);
  buildSystem.power.factor=1;manager.update(59);assert.equal(step().elapsed,72);
  env.daylight=1;buildSystem.buildings.length=0;assert.equal(step().timerBlockers,undefined);
  assert.equal(manager.qualifies(2),false);
});

test('not started, time complete, and out of scope expose no timer notice',()=>{
  assert.equal(rig(true,0,false).step().timerBlockers,undefined);
  assert.equal(rig(true,72).step().timerBlockers,undefined);
  assert.equal(rig(false).step().timerBlockers,undefined);
});
