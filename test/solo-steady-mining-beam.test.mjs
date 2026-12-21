import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera,Scene,Vector3 } from 'three';
import { EventBus } from '../src/core/EventBus.js';
import { Interaction } from '../src/gameplay/Interaction.js';

test('reduced motion removes only mining beam width flicker and follows preference changes',()=>{
  const camera=new PerspectiveCamera(),scene=new Scene(),point=new Vector3(0,0,-3);
  const interaction=new Interaction({bus:new EventBus(),camera,scene});
  const {beam,beamOuter:outer,beamInner:inner}=interaction;
  let reduce=false;interaction.reduceMiningMotion=()=>reduce;
  const sample=t=>{
    interaction._updateBeam(camera,point,t);
    return {width:outer.scale.x,end:beam.position.toArray(),aim:beam.quaternion.toArray(),
      length:outer.scale.y,core:inner.scale.toArray(),color:outer.material.color.getHex(),opacity:outer.material.opacity};
  };
  const low=sample(3*Math.PI/(2*46)),high=sample(Math.PI/(2*46));
  assert.ok(high.width-low.width>.02);
  reduce=true;
  const steady=sample(.5);
  assert.equal(steady.width,.055);
  for(const time of [0,.05,2,5])assert.deepEqual(sample(time),steady);
  assert.deepEqual({...high,width:.055},steady);
  reduce=false;
  assert.deepEqual(sample(Math.PI/(2*46)),high);
  assert.equal(beam.visible,false,'The width calculation does not own beam visibility');
});
