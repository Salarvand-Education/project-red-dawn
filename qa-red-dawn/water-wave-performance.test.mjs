import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { Water } from '../src/world/Water.js';

const terrain={getHeightAt:(x,z)=>Math.sin(x*.04+z*.1)-2};
const water=()=>new Water(new Scene(),terrain);
function originalWave(base, level, elapsed) {
  const result=new Float32Array(base);
  const amp=.05+.09*level;
  for(let i=0;i<result.length;i+=3){
    const x=base[i],z=base[i+2];
    result[i+1]=Math.sin(x*.18+elapsed*1.1)*amp+
      Math.cos(z*.15-elapsed*.8)*amp+
      Math.sin((x+z)*.09+elapsed*.6)*amp*.7;
  }
  return result;
}

test('visible water preserves every original vertex at several levels and times',()=>{
  const w=water(), position=w.geometry.attributes.position;
  for(const level of [.1,.51,.94,1]){
    w.setLevelInstant(level);
    for(const t of [0,1/60,.17,10,83,404,10000]){
      w.update(1/60,t);
      assert.equal(w.mesh.visible,true);
      assert.deepEqual(position.array,originalWave(w.basePositions,level,t));
      assert.equal(w.getLevel(),w.lowLevel+(w.highLevel-w.lowLevel)*level);
    }
  }
});

test('flat water skips normal uploads, smooth water still updates them',()=>{
  const w=water(),{normal,position}=w.geometry.attributes;
  const initialPos=position.version, initialNormal=normal.version;
  w.update(1/60,1);
  assert.equal(w.mesh.visible,false);assert.equal(position.version,initialPos);
  w.setLevelInstant(1);
  w.update(1/60,2,{position:new Vector3(250,0,0)});
  assert.equal(position.version,initialPos,'far camera does not advance mesh vertices');
  w.update(1/60,2);
  assert.equal(normal.version,initialNormal);assert.equal(position.version,initialPos+1);
  w.mesh.material.flatShading=false;
  w.update(1/60,3);
  assert.equal(position.version,initialPos+2);assert.ok(normal.version>initialNormal);
});
