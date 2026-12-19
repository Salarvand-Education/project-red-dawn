import assert from 'node:assert/strict';
import { RIM_BLADES,stageBlade } from '../src/world/BasinFoliage.js';
import { test } from 'node:test';
import { replay } from '../qa-red-dawn/basin-replay.mjs';
test('Southwest Basin replay: real placement/suit/inventory effects and exact state on restore and join projection', replay);

test('rim reed blades keep their angles and open on staggered visual curves', () => {
  assert.ok(RIM_BLADES.every((blade,index,all)=>index===0||blade.b>all[index-1].b));
  assert.equal(stageBlade(.12,RIM_BLADES[2].b).height,0);
  assert.ok(stageBlade(.12,RIM_BLADES[0].b).height>0);
  for(const blade of RIM_BLADES){
    assert.equal(stageBlade(blade.b,blade.b).height,0);
    assert.deepEqual(stageBlade(1,blade.b),{height:1,open:1,green:1});
    let prior=stageBlade(0,blade.b);
    for(let i=1;i<=56;i++){
      const pose=stageBlade(i/56,blade.b);
      assert.ok(pose.height>=prior.height && pose.open>=prior.open && pose.green>=prior.green);
      assert.ok(pose.height-prior.height<.13);
      prior=pose;
    }
  }
});
