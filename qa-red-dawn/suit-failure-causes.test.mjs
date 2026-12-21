import assert from 'node:assert/strict';
import {test} from 'node:test';
import {EventBus} from '../src/core/EventBus.js';
import {Stats} from '../src/player/Stats.js';

function rig(initial, position={x:30,y:0,z:21}) {
  const bus=new EventBus(),records=[];
  bus.on('stats:died', data=>records.push(data));
  const stats=new Stats(bus,{getDaylight:()=>1,getStage:()=>0});stats.restore(initial);
  const tick=(dt=.12)=>stats.update(dt,0,{position});
  return {stats,tick,records};
}

test('fatal survival tick reports the resources that actually did damage, once',()=>{
  const {stats,tick,records}=rig({health:.01,oxygen:0,hydration:0,hunger:{schema:1,mode:'standard',food:0}});
  tick();tick();assert.deepEqual(records,[{depleted:['oxygen','hydration','food']}]);
  stats.revive();assert.equal(stats.health,75);assert.equal(stats.hunger.food,60);
});

test('not-empty or disabled meters cannot be named as causes',()=>{
  const off=rig({health:.01,oxygen:0,hydration:80,hunger:{schema:1,mode:'off',food:0}});off.tick();
  assert.deepEqual(off.records,[{depleted:['oxygen']}]);
  const fed=rig({health:.01,oxygen:80,hydration:80,hunger:{schema:1,mode:'standard',food:1}});fed.tick();assert.deepEqual(fed.records,[]);
  const pod=rig({health:.01,oxygen:0,hydration:0,hunger:{schema:1,mode:'standard',food:0}},{x:0,y:0,z:0});pod.tick();
  assert.deepEqual(pod.records,[]);
});
