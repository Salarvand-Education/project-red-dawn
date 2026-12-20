import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/core/Engine.js';

// Drive just the scheduler deterministically; actual WebGL is covered in browser QA.
function mock(t) {
  const callbacks=new Map(), updates=[];
  let next=0, frames=0;
  t.mock.method(globalThis,'requestAnimationFrame',callback=>{
    const id=++next;callbacks.set(id,callback);return id;
  });
  t.mock.method(globalThis,'cancelAnimationFrame',id=>callbacks.delete(id));
  const engine=Object.assign(Object.create(Engine.prototype),{
    canvas:{clientWidth:640,clientHeight:300}, camera:{updateProjectionMatrix(){}},
    maxPixelRatio:1.5, bus:{emit(){}}, renderer:{render(){frames++;},setPixelRatio(){},setSize(){}},
    running:false,paused:true,_raf:null,_last:0,_elapsed:0,_fpsFrames:0,_fpsTime:0,_forceRender:true,
    systems:[{update(dt){updates.push(dt);}}],
  });
  engine._tick=engine._tick.bind(engine);
  return {engine,updates,callbacks,frames:()=>frames,frame(now){
    assert.equal(callbacks.size,1);const [handle,callback]=callbacks.entries().next().value;
    callbacks.delete(handle);callback(now);
  }};
}

// Node has no requestAnimationFrame or window. These globals are private to this test file's worker.
globalThis.requestAnimationFrame=()=>{};
globalThis.cancelAnimationFrame=()=>{};
globalThis.window={devicePixelRatio:1};

test('paused title draws once, then sleeps until resize or a visibility invalidation',t=>{
  const {engine,updates,callbacks,frames,frame}=mock(t);
  engine.resize();assert.equal(callbacks.size,0,'resize before start never schedules');
  engine.start();engine.start();frame(116);
  assert.equal(frames(),1);assert.equal(callbacks.size,0);
  engine.resize();engine.resize();engine._handleVisibility();frame(132);
  assert.equal(frames(),2);assert.equal(callbacks.size,0);assert.deepEqual(updates,[]);
});

test('active frames stay live, pause clears the queue, and stop cancels pending work',t=>{
  const {engine,updates,callbacks,frames,frame}=mock(t);
  engine.start();frame(116);
  engine.setPaused(false);frame(132);frame(148);
  assert.equal(updates.length,2);assert.equal(frames(),3);
  engine.setPaused(true);frame(164);
  assert.equal(callbacks.size,0);assert.equal(updates.length,2);assert.equal(frames(),4);
  engine.setPaused(false);assert.equal(callbacks.size,1);
  engine.stop();assert.equal(callbacks.size,0);
  engine.resize();assert.equal(callbacks.size,0);
  engine.start();frame(172);assert.equal(updates.length,3);assert.equal(frames(),5);
  engine.stop();assert.equal(callbacks.size,0);
});

test('an update error does not remove the next active frame',t=>{
  const {engine,callbacks,frame}=mock(t);
  engine.systems=[{update(){throw new Error('test error');}}];
  engine.start();engine.setPaused(false);
  assert.throws(()=>frame(116),/test error/);assert.equal(callbacks.size,1);
  engine.stop();assert.equal(callbacks.size,0);
});

test('a restored context invalidates a paused frame once without advancing the simulation',t=>{
  const {engine,updates,callbacks,frames,frame}=mock(t);
  engine.start();frame(116);
  assert.equal(callbacks.size,0);
  engine._invalidateRender();engine._invalidateRender();
  assert.equal(callbacks.size,1);
  frame(132);
  assert.equal(frames(),2);assert.equal(callbacks.size,0);assert.deepEqual(updates,[]);
  engine.stop();engine._invalidateRender();
  assert.equal(callbacks.size,0);
});
