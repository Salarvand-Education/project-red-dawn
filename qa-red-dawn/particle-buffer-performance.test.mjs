import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { ParticlePool } from '../src/core/Particles.js';

test('empty particle pool warms once, then draws only after an active burst publishes',()=>{
  const pool=new ParticlePool(new Scene(),5);
  assert.equal(pool.points.visible,true);
  pool.points.onAfterRender();assert.equal(pool.points.visible,false);
  pool.burst(0,1,2,'#ffffff',1,2,.1);
  assert.equal(pool.points.visible,false,'burst waits for next pool update as before');
  pool.update(.01);assert.equal(pool.points.visible,true);assert.equal(pool.alive,1);
  pool.update(.2);assert.equal(pool.points.visible,false);assert.equal(pool.alive,0);assert.equal(pool.positions[1],-999);
  pool.burst(2,3,4,'#666666',2);pool.update(.01);
  assert.equal(pool.points.visible,true);assert.equal(pool.alive,2);
});

test('particle movement uploads positions but colors only get dirty after a new burst',()=>{
  const pool=new ParticlePool(new Scene(),4);
  const {position,color}=pool.points.geometry.attributes;
  pool.burst(0,1,2,'#ff0000',3);
  assert.equal(color.version,0);pool.update(.01);
  const saved=pool.colors.slice();
  assert.equal(position.version,1);assert.equal(color.version,1);
  for(let i=0;i<5;i++)pool.update(.01);
  assert.equal(position.version,6);assert.equal(color.version,1);assert.deepEqual(pool.colors,saved);
  pool.burst(0,1,2,'#22ff77',3);pool.update(.01);
  assert.equal(color.version,2);assert.notDeepEqual(pool.colors,saved);assert.equal(pool.alive,4);
});
