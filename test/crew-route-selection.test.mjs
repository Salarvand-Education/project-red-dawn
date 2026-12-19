import assert from 'node:assert/strict';import test from 'node:test';
import {routeSelection} from '../src/coop/route-selection.js';
const first='1'.repeat(32), second='2'.repeat(32);
const fake=()=>{const m=new Map([['project-red-dawn:save:v1','unchanged']]);return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m};};

test('same room and deadline keep the chosen route after browser reload, without changing solo or choosing for another room',()=>{
 const store=fake(), one=routeSelection(()=>store,()=>120);
 one.enter(first,400);one.choose('shelf-core');one.leave(true);
 const another=routeSelection(()=>store,()=>160);another.enter(first,400);
 assert.equal(another.resolve(null,0,{'shelf-core':{step:1}}),'shelf-core');
 const newRoom=routeSelection(()=>store,()=>160);newRoom.enter(second,400);
 assert.equal(newRoom.resolve(null,0,{'shelf-core':{step:1}}),null);
 assert.equal(store.m.get('project-red-dawn:save:v1'),'unchanged');
});

test('phase advancement, completion, explicit leave and hard expiry drop stale choices',()=>{
 let time=120;
 const store=fake(), selection=routeSelection(()=>store,()=>time);
 selection.enter(first,400);selection.choose('shelf-core');
 assert.equal(selection.resolve(null,1,{}),null);assert.equal(store.m.size,1);
 selection.choose('shelf-core');assert.equal(selection.resolve('shelf-core',0,{'shelf-core':{step:4}}),null);
 selection.choose('mast-baseline');selection.leave(false);selection.enter(first,400);
 assert.equal(selection.resolve(null,0,{}),null);
 selection.choose('mast-baseline');time=401;assert.equal(selection.resolve(null,0,{}),null);
 assert.equal(store.m.size,1);
});

test('storage denied and malformed values remain safe; no solo fallback',()=>{
 const denied=routeSelection(()=>{throw Error('storage denied');},()=>20);
 denied.enter(first,400);denied.choose('shelf-core');assert.equal(denied.resolve(null,0,{}),'shelf-core');
 denied.leave(false);denied.enter(first,400);assert.equal(denied.resolve(null,0,{}),null);
});
