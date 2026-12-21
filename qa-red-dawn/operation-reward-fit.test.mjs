import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { Inventory } from '../src/player/Inventory.js';

function setup(protectedRewards, running = false, elapsed = 0, count = 996) {
  const bus = new EventBus(), inventory = new Inventory(bus,{});
  inventory.add('silicon',count);
  const manager = new ExpeditionManager(bus,{inventory,buildSystem:{buildings:[],power:{factor:1}},
    protectRouteRewards:() => protectedRewards,getStage:()=>0,getDaylight:()=>1,getVitals:()=>({oxygen:100}),
    getPlayerPosition:()=>({x:-18,z:26})});
  manager.restore({schema:1,active:'shelf-core',progress:{'shelf-core':{step:3,running,elapsed}}});
  return {bus,inventory,manager};
}

test('a finished live test waits for inventory room without losing progress or advancing stage qualification', () => {
  const {bus,inventory,manager} = setup(true);
  let completions = 0; bus.on('expedition:completed',() => { completions++; });
  assert.equal(manager.status().current.step.ready,true,'full reward does not prevent starting the final test');
  assert.equal(manager.perform(),true); manager.update(40);
  const ready = manager.status().current.step;
  assert.equal(ready.ready,false); assert.equal(ready.rewardFull,'silicon'); assert.equal(ready.elapsed,40);
  const previous = manager.serialize();
  let missing;
  assert.equal(manager.perform(undefined,item => { missing = item; }),false);
  assert.equal(missing,'silicon'); assert.deepEqual(manager.serialize(),previous);
  assert.equal(inventory.count('silicon'),996); assert.equal(inventory.count('titanium'),0);
  assert.equal(manager.qualifies(0),false); assert.equal(manager.perks.mining,0); assert.equal(completions,0);
  inventory.remove('silicon',1);
  assert.equal(manager.status().current.step.ready,true);
  assert.equal(manager.perform(),true); assert.equal(inventory.count('silicon'),999);
  assert.equal(inventory.count('titanium'),2); assert.equal(inventory.count('water_bottle'),2);
  assert.equal(manager.qualifies(0),true); assert.equal(manager.perks.mining,.2); assert.equal(completions,1);
  assert.equal(manager.perform(),false); assert.equal(completions,1);
});

test('nonlocal mode preserves old completion behavior', () => {
  const {inventory,manager} = setup(false,true,40);
  assert.equal(manager.status().current.step.ready,true);
  assert.equal(manager.perform(),true); assert.equal(manager.qualifies(0),true);
  assert.equal(inventory.count('silicon'),999); assert.equal(inventory.count('titanium'),2);
});
