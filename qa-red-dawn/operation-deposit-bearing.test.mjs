import assert from 'node:assert/strict';
import test from 'node:test';
import { operationDepositHints } from '../src/gameplay/OperationDepositHint.js';

test('operation target hints query only missing materials and do not assume a deposit is available',()=>{
  const queries=[];
  const args={cost:{cobalt:2,ice:2,iron:4,unknown:1},inventory:{count:id=>id==='iron'?4:0},position:{x:10,z:10},
    resources:{nearest:(id,x,z)=>{queries.push([id,x,z]);return id==='cobalt'?{node:{x:13,z:6},distance:5}:null;}},
    typeOf:id=>({cobalt:{name:'Cobalt'},ice:{name:'Ice'},iron:{name:'Iron'}}[id]),
    direction:(x,z)=>{assert.deepEqual([x,z],[3,-4]);return 'front right';}};
  assert.deepEqual(operationDepositHints(args),['Nearest Cobalt deposit: 5 m front right.','No available Ice deposit found.']);
  assert.deepEqual(queries,[['cobalt',10,10],['ice',10,10]]);
  assert.deepEqual(operationDepositHints({...args,cost:null}),[]);
});

test('near a live deposit the hint avoids an arbitrary direction',()=>{
  const args={cost:{cobalt:2},inventory:{count:()=>0},position:{x:10,z:10},resources:{nearest:()=>({node:{x:10,z:10},distance:0})},
    typeOf:()=>({name:'Cobalt'}),direction:()=>assert.fail('no meaningful bearing at the deposit')};
  assert.deepEqual(operationDepositHints(args),['Nearest Cobalt deposit: less than 1 m away.']);
});
