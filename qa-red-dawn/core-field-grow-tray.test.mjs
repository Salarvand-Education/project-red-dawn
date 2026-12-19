import test from 'node:test';
import assert from 'node:assert/strict';
import { FieldGrowTray } from '../src/gameplay/FieldGrowTray.js';
import { createGame } from './harness.mjs';

const grid = {factor:1,stationPresent:true};

test('starter kit is optional, atomic and limited to a single ration and seed per save', () => {
  const {inventory} = createGame();
  const tray = new FieldGrowTray();
  assert.equal(tray.serialize(),undefined);
  inventory.restore({items:{field_ration:999}});
  assert.equal(tray.claim(inventory).reason,'output_full');
  assert.equal(tray.serialize(),undefined);
  assert.equal(inventory.count('sprout_seed'),0);
  inventory.remove('field_ration');
  assert(tray.claim(inventory).ok);
  assert.equal(inventory.count('sprout_seed'),1);
  assert.equal(inventory.count('field_ration'),999);
  const restored = new FieldGrowTray();
  restored.restore(JSON.parse(JSON.stringify(tray.serialize())));
  assert.equal(restored.claim(inventory).reason,'kit_claimed');
  assert.equal(inventory.count('sprout_seed'),1);
});

test('one planted seed makes recurring rations and does not grow without an operating station', () => {
  const {inventory} = createGame();
  const tray = new FieldGrowTray();
  assert(tray.claim(inventory).ok);
  assert(tray.plant(inventory).ok);
  assert.equal(inventory.count('sprout_seed'),0);
  assert.equal(tray.plant(inventory).reason,'plant_unavailable');
  tray.update(90,{factor:1,stationPresent:false});
  tray.update(90,{factor:0,stationPresent:true});
  assert.equal(tray.snapshot(grid).percent,0);
  tray.update(45,{factor:0.5,stationPresent:true});
  assert.equal(tray.snapshot(grid).percent,50);
  const afterReload = new FieldGrowTray();
  afterReload.restore(JSON.parse(JSON.stringify(tray.serialize())));
  afterReload.update(22.5,grid);
  assert.equal(afterReload.snapshot(grid).rations,1);
  assert(afterReload.harvest(inventory).ok);
  assert.equal(inventory.count('field_ration'),2);
  afterReload.update(300,grid);
  assert.equal(afterReload.snapshot(grid).rations,3);
  assert.equal(afterReload.snapshot(grid).percent,0);
});

test('failed harvest keeps buffer, stock, seed and persistence unchanged', () => {
  const {inventory} = createGame();
  const tray = new FieldGrowTray();
  assert(tray.claim(inventory).ok);
  assert(tray.plant(inventory).ok);
  tray.update(45,grid);
  inventory.add('field_ration',999);
  const before = tray.serialize();
  assert.equal(tray.harvest(inventory).reason,'output_full');
  assert.deepEqual(tray.serialize(),before);
  assert.equal(inventory.count('field_ration'),999);
  const corrupt = new FieldGrowTray();
  corrupt.restore({...before,rations:100,progress:200});
  assert.deepEqual(corrupt.serialize(),{schema:1,kitClaimed:true,planted:true,rations:0,progress:0});
});

test('ration appears only when carried and works on slot 3 if the suit accepts it', () => {
  const { inventory } = createGame();
  assert.equal(inventory.getHotbar()[2].id,null);
  inventory.add('field_ration');
  assert.equal(inventory.getHotbar()[2].id,'field_ration');
  let health = 65;
  inventory.stats = { addHealth:amount => { health += amount; return true; } };
  assert(inventory.useSlot(2).ok);
  assert.equal(health,87);
  assert.equal(inventory.count('field_ration'),0);
  assert.equal(inventory.useSlot(2).empty,true);
});
