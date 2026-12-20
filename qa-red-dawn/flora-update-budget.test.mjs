import assert from 'node:assert/strict';
import test from 'node:test';
import { Props } from '../src/world/Props.js';
import { Terrain } from '../src/world/Terrain.js';

test('a flora plateau avoids dirty uploads while newly growing species still update',()=>{
  const props=new Props(new Terrain());
  props.setFloraInstant(.65);
  const grass=props._floraMeshes.find(entry=>entry.mesh.name==='FloraGrass').mesh;
  const trees=props._floraMeshes.find(entry=>entry.mesh.name==='FloraTrees').mesh;
  const grassBytes=grass.instanceMatrix.array.slice(), grassVersion=grass.instanceMatrix.version;
  const initialTrees=trees.instanceMatrix.array.slice(), treeVersion=trees.instanceMatrix.version;
  props.setFloraTarget(1);
  for(let i=0;i<120;i++)props.update(1/60);
  assert.equal(grass.instanceMatrix.version,grassVersion);assert.deepEqual(grass.instanceMatrix.array,grassBytes);
  assert(trees.instanceMatrix.version>treeVersion);assert.notDeepEqual(trees.instanceMatrix.array,initialTrees);
  assert.equal(props.floraGroup.visible,true);
});

test('instant reset and reopen retain the original matrices, bounds and visibility',()=>{
  const a=new Props(new Terrain());const b=new Props(new Terrain());
  const path=[0,.005,.22,.42,.65,1,.65,.1,0,1];
  for(const value of path){
    a.setFloraInstant(value);
    for(const entry of b._floraMeshes)entry.appliedGrow=null; // force the previous full update path
    b.setFloraInstant(value);
    assert.equal(a.floraGroup.visible,b.floraGroup.visible);
    for(let i=0;i<a._floraMeshes.length;i++){
      const one=a._floraMeshes[i].mesh,two=b._floraMeshes[i].mesh;
      assert.deepEqual(one.instanceMatrix.array,two.instanceMatrix.array);
      assert(one.boundingSphere.equals(two.boundingSphere));assert.equal(one.visible,two.visible);
    }
  }
});
