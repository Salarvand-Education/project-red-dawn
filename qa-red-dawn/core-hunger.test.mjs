import assert from 'node:assert/strict';
import test from 'node:test';
import { Hunger,HUNGER_MODES,RATION_FOOD } from '../src/player/Hunger.js';

const near=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} vs ${b}`);

test('never-enabled or old saves have no hunger effects, UI data, or additive save fields',()=>{
  const needs=new Hunger();
  needs.restore(undefined);
  assert.equal(needs.mode,'off');
  assert.equal(needs.tick(12000,false),0);
  assert.equal(needs.food,100);
  assert.equal(needs.eat(),false);
  assert.equal(needs.snapshot(),undefined);
  assert.equal(needs.serialize(),undefined);
});

test('two opt-in choices have distinct rates; only the fraction of a tick spent empty causes damage',()=>{
  const relaxed=new Hunger(), standard=new Hunger();
  assert(relaxed.setMode('relaxed') && standard.setMode('standard'));
  assert.equal(relaxed.tick(100,false),0);
  assert.equal(standard.tick(100,false),0);
  near(relaxed.food,93);
  near(standard.food,86);
  standard.food=1;
  const duration=10;
  const damage=standard.tick(duration,false);
  near(damage,(duration-1/HUNGER_MODES.standard.rate)*HUNGER_MODES.standard.damage);
  assert.equal(standard.food,0);
  assert(standard.snapshot().low);
});

test('safe-zone emergency calories cap, revive floor and ration give separate recovery choices',()=>{
  const needs=new Hunger();
  needs.setMode('standard');
  needs.tick(1000,false);
  assert.equal(needs.food,0);
  assert.equal(needs.tick(30,true),0);
  assert.equal(needs.food,30);
  assert.equal(needs.tick(30,true),0);
  assert.equal(needs.food,30);
  assert(needs.eat());
  assert.equal(needs.food,30+RATION_FOOD);
  needs.tick(1000,false);
  needs.revive();
  assert.equal(needs.food,60);
  assert(needs.eat());
  assert.equal(needs.food,95);
  assert(needs.eat());
  assert.equal(needs.food,100);
  assert.equal(needs.eat(),false);
});

test('leaving hunger Off after opt-in pauses, saves and resumes the exact level, not free refills',()=>{
  const needs=new Hunger();
  needs.setMode('standard');
  needs.tick(100,false);
  const food=needs.food;
  needs.setMode('off');
  needs.tick(1000,false);
  assert.equal(needs.food,food);
  assert.equal(needs.snapshot(),undefined);
  const restored=new Hunger();
  restored.restore(JSON.parse(JSON.stringify(needs.serialize())));
  assert.equal(restored.mode,'off');
  assert.equal(restored.food,food);
  assert(restored.setMode('relaxed'));
  assert.equal(restored.food,food);
  assert.equal(restored.setMode('boost_all'),false);
  restored.restore({schema:1,mode:'bad',food:0});
  assert.equal(restored.mode,'off');
  assert.equal(restored.serialize(),undefined);
  restored.restore({schema:1,mode:'standard',food:120});
  assert.equal(restored.food,100);
});
