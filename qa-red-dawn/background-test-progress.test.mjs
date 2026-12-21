import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { ExpeditionManager } from '../src/gameplay/ExpeditionManager.js';
import { Inventory } from '../src/player/Inventory.js';

function setup(enable, elapsed = 18) {
  const bus = new EventBus(), inventory = new Inventory(bus, {});
  const manager = new ExpeditionManager(bus, {inventory, buildSystem:{buildings:[],power:{factor:1}},
    showBackgroundTests:()=>enable, getStage:()=>0, getDaylight:()=>1, getVitals:()=>({oxygen:100}),
    getPlayerPosition:()=>({x:-18,z:26})});
  manager.restore({schema:1,active:'mast-baseline',progress:{'shelf-core':{step:3,running:true,elapsed},'mast-baseline':{step:0,running:false,elapsed:0}}});
  const background = id => manager.status().available.find(route => route.id === id).backgroundTest;
  return {manager,background};
}

test('alternate commissioning reports its current saved time without switching, completing or granting credit', () => {
  const {manager,background}=setup(true);
  const save=manager.serialize();
  assert.deepEqual(background('shelf-core'),{elapsed:18,seconds:40});
  assert.equal(background('mast-baseline'),undefined);
  assert.deepEqual(manager.serialize(),save);
  manager.update(25);
  assert.deepEqual(background('shelf-core'),{elapsed:40,seconds:40});
  assert.equal(manager.qualifies(0),false);
  assert.equal(manager.active,'mast-baseline');
  assert.equal(manager.start('shelf-core'),true);
  assert.equal(background('shelf-core'),undefined);
  assert.equal(manager.status().current.step.elapsed,40);
});

test('alternate commissioning adds no report fields when the feature is off', () => {
  const {background}=setup(false,40);
  assert.equal(background('shelf-core'),undefined);
  assert.equal(background('mast-baseline'),undefined);
});
