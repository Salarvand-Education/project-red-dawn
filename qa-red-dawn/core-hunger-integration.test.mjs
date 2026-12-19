import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from './harness.mjs';

const near=(a,b)=>assert(Math.abs(a-b)<1e-7,`${a} vs ${b}`);
const legacy={oxygen:100,hydration:60,health:100};

test('actual saved Stats keeps the legacy no-opt-in shape and does not add a hunger HUD payload',()=>{
  const game=createGame();
  game.stats.restore(legacy);
  assert.deepEqual(game.stats.serialize(),legacy);
  assert.equal(Object.hasOwn(game.stats.getSnapshot(),'hunger'),false);
  game.pose(20,20);
  game.stats.update(15,0,game.camera);
  assert.equal(game.stats.health,100);
  assert.equal(Object.hasOwn(game.stats.serialize(),'hunger'),false);
});

test('the existing ration can feed at full health, and is consumed only if food or health changes',()=>{
  const game=createGame();
  game.inventory.add('field_ration',2);
  game.stats.restore({...legacy,hunger:{schema:1,mode:'relaxed',food:65}});
  assert(game.inventory.useSlot(2).ok);
  assert.equal(game.stats.hunger.food,100);
  assert.equal(game.stats.health,100);
  assert(!game.inventory.useSlot(2).ok);
  assert.equal(game.inventory.count('field_ration'),1);
  game.stats.setHungerMode('off');
  assert(!game.inventory.useSlot(2).ok);
  assert.equal(game.inventory.count('field_ration'),1);
  const restored=createGame();
  restored.stats.restore(game.stats.serialize());
  assert.equal(restored.stats.hunger.mode,'off');
  assert.equal(restored.stats.hunger.food,100);
});

test('empty food damages from actual Stats unless in the pod; revive provides a nonzero recovery window',()=>{
  const game=createGame();
  const starving={...legacy,health:60,hunger:{schema:1,mode:'standard',food:0}};
  game.stats.restore(starving);
  game.pose(20,20);
  game.stats.update(2,0,game.camera);
  near(game.stats.health,55);
  game.stats.revive();
  assert.equal(game.stats.hunger.food,60);
  assert(game.stats.health>0 && game.stats.oxygen>0 && game.stats.hydration>0);
  game.stats.restore(starving);
  game.pose(0,0);
  game.stats.update(3,0,game.camera);
  assert.equal(game.stats.hunger.food,6);
  assert(game.stats.health>=60);
});
