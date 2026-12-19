import assert from 'node:assert/strict';
import test from 'node:test';
import { HabitatLayout } from '../src/gameplay/HabitatLayout.js';
import { createGame } from './harness.mjs';

function addRoom(game) {
  game.inventory.restore({items:{iron:30,titanium:8,silicon:6,cobalt:6}});
  const layout=new HabitatLayout({height:()=>0,submerged:()=>false,blocked:()=>false});
  for (const kind of ['foundation','shell','seal']) assert(layout.install(kind,{x:14,z:20,player:{x:14,z:26}},game.inventory).ok);
  return layout;
}

test('actual suit refills in an unpowered habitat but does not inherit the pod water supply', () => {
  const game=createGame();
  const layout=addRoom(game);
  game.stats.world.isHabitatSafe=position=>layout.insideSafe(position);
  game.stats.restore({oxygen:50,hydration:50,health:50});
  game.pose(14,20);
  game.stats.update(1,0,game.camera);
  assert.equal(game.stats.oxygen,70);
  assert(game.stats.hydration<50);
  game.pose(14,24);
  game.stats.update(1,0,game.camera);
  assert(game.stats.oxygen<70);
});

test('old-style placement will not overlap a built habitat, but neighboring machines still build normally', () => {
  const game=createGame();
  const room=addRoom(game);
  game.build.world.habitatBlocksPlacement=(x,z,radius)=>room.overlaps(x,z,radius);
  const before=game.inventory.serialize();
  assert.equal(game.place('wind_turbine',14,20),false);
  assert.deepEqual(game.inventory.serialize(),before);
  assert.deepEqual(game.build.buildings,[]);
  assert(game.place('wind_turbine',23,24));
  game.tick();
  assert.equal(game.build.power.produced,5);
});
