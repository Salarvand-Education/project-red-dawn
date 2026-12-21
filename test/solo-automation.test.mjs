import test from 'node:test';
import assert from 'node:assert/strict';
import {SoloAutomation} from '../src/gameplay/SoloAutomation.js';
import {Inventory} from '../src/player/Inventory.js';
import {EventBus} from '../src/core/EventBus.js';

function rig(x=18,z=4) { return {kind:'extractor_t1',x,z}; }
function crate(x=23,z=4) { return {kind:'field_crate',x,z}; }
function fixture({showCrateCapacity=()=>false}={}) {
  let time=0, stage=1, submerged=false;
  const grid={produced:20,consumed:14};
  const buildings=[];
  const inventory=new Inventory(new EventBus(),null);
  const nodes=[{id:'iron_0',type:'iron',x:20,z:4,alive:true,remaining:4,max:4}, {id:'silicon_0',type:'silicon',x:29,z:4,alive:true,remaining:4,max:4}, {id:'silicate_0',type:'silicate',x:45,z:4,alive:true,remaining:4,max:4}];
  const resources={nodes,mine(node,at) {
    if (!node.alive || node.remaining<1) return {ok:false};
    if (--node.remaining===0) { node.alive=false; node.respawnAt=at+120; }
    return {ok:true};
  }};
  const auto=new SoloAutomation({resources,buildings:()=>buildings,inventory,corePower:()=>grid,stage:()=>stage,submerged:()=>submerged,showCrateCapacity});
  function play(seconds) {
    for(let i=0;i<seconds*4;i++) {
      time+=.25;
      for(const n of nodes) if (n.respawnAt&&n.respawnAt<=time) {
        n.remaining=n.max; n.alive=true; n.respawnAt=0;
      }
      auto.update(.25,time);
    }
  }
  function manual(node) { if (!resources.mine(node,time).ok) return false; auto.discover(node); inventory.add(node.type,1); return true; }
  function place(b) {
    const check=auto.placement(b.kind,b.x,b.z);
    if (!check.ok) return check;
    buildings.push(b); assert.equal(auto.placed(b,check.vein),true); return check;
  }
  return {grid,auto,nodes,inventory,buildings,play,manual,place,setStage:s=>stage=s,flood:()=>submerged=true};
}

test('extractor locks to one hand-sampled common vein and a second cannot claim it',()=>{
  const f=fixture(), a=rig();
  assert.equal(f.place(a).code,'no_vein');
  f.manual(f.nodes[2]);
  assert.equal(f.place(rig(45,5)).code,'no_vein');
  f.manual(f.nodes[0]);
  assert.equal(f.place(a).vein,'iron_0');
  assert.equal(f.place(rig(16,6)).code,'claimed');
  assert.equal(f.place(rig(40,4)).code,'no_vein');
  assert.equal(f.auto.inspect(a).ore,'iron');
});
test('powered ore extraction conserves remaining + output + suit and cycles only when powered',()=>{
  const f=fixture(), a=rig(); f.manual(f.nodes[0]); f.place(a);
  f.play(16); assert.equal(f.auto.inspect(a).progress,16);
  f.grid.produced=16; f.play(40);
  assert.equal(f.auto.inspect(a).progress,16);
  assert.equal(f.auto.inspect(a).code,'no_power');
  assert.equal(f.grid.consumed,14);
  f.grid.produced=20; f.play(20);
  assert.equal(f.auto.inspect(a).used,1);
  assert.equal(f.nodes[0].remaining,2);
  assert.equal(f.auto.transfer(a,'iron',12,'take').quantity,1);
  assert.equal(f.nodes[0].remaining+f.inventory.count('iron')+f.auto.inspect(a).used,4);
});
test('manual mining wins the same last unit during a cycle; extractor waits for native regrowth',()=>{
  const f=fixture(), a=rig(); f.nodes[0].remaining=2; f.manual(f.nodes[0]); f.place(a); f.play(35);
  assert.equal(f.manual(f.nodes[0]),true); f.play(2);
  assert.equal(f.auto.inspect(a).code,'depleted'); assert.equal(f.auto.inspect(a).used,0);
  f.play(119); assert.equal(f.auto.inspect(a).used,1);
  assert.equal(f.nodes[0].remaining,3);
});
test('multiple rigs allocate surplus predictably; pausing and inundation stop extraction',()=>{
  const f=fixture(), a=rig(), b=rig(33,4);
  f.manual(f.nodes[0]); f.manual(f.nodes[1]); f.place(a); f.place(b);
  f.grid.produced=17; f.play(12);
  assert.equal(f.auto.inspect(a).progress,12); assert.equal(f.auto.inspect(b).code,'no_power');
  f.auto.toggle(a); f.play(12);
  assert.equal(f.auto.inspect(a).code,'paused'); assert.equal(f.auto.inspect(b).progress,12);
  f.flood(); f.play(12);
  assert.equal(f.auto.inspect(b).code,'submerged'); assert.equal(f.auto.inspect(b).progress,12);
});
test('full extractor stops without consuming a vein and full suit cannot swallow stored ore',()=>{
  const f=fixture(), a=rig(); f.manual(f.nodes[0]); f.place(a); f.play(600);
  assert.equal(f.auto.inspect(a).used,6); assert.equal(f.auto.inspect(a).code,'no_room');
  const left=f.nodes[0].remaining;
  f.inventory.add('iron',999); assert.equal(f.auto.transfer(a,'iron',6,'take').code,'bag_full');
  assert.equal(f.auto.inspect(a).used,6);
  f.play(40); assert.equal(f.nodes[0].remaining,left);
  f.inventory.remove('iron',2);
  assert.equal(f.auto.transfer(a,'iron',6,'take').quantity,2); assert.equal(f.auto.inspect(a).used,4);
  assert.equal(f.auto.transfer(a,'iron',1,'put').code,'output_only');
});
test('capacity and text for crate transfer, nonempty deconstruction and unlock',()=>{
  const f=fixture(), b=crate(); f.place(b); f.inventory.add('iron',30);
  assert.equal(f.auto.transfer(b,'iron',30,'put').quantity,24);
  assert.equal(f.auto.inspect(b).used,24); assert.equal(f.auto.transfer(b,'iron',1,'put').code,'no_room');
  assert.equal(f.auto.removal(b).code,'not_empty');
  f.setStage(0); assert.equal(f.auto.transfer(b,'iron',1,'take').code,'locked');
  f.setStage(1); assert.equal(f.auto.transfer(b,'iron',25,'take').quantity,24);
  assert.equal(f.inventory.count('iron'),30); assert.equal(f.auto.removal(b).ok,true);
  f.auto.removed(b); assert.equal(f.auto.inspect(b),null);
});
test('legacy empty migration, new save round-trip with reidentified structures, no offline output',()=>{
  const f=fixture(), a=rig(18.003,4), b=crate();
  f.manual(f.nodes[0]); f.place(a); f.place(b); f.play(49);
  f.inventory.add('silicon',3); f.auto.transfer(b,'silicon',3,'put'); f.auto.toggle(a);
  const data=JSON.parse(JSON.stringify(f.auto.serialize()));
  const renewedA=rig(18,4), renewedB=crate();
  f.buildings.splice(0,2,renewedB,renewedA);
  f.auto.restore(data);
  assert.deepEqual(f.auto.serialize(),data);
  assert.equal(f.auto.inspect(renewedA).used,1);
  assert.equal(f.auto.inspect(renewedA).progress,13);
  assert.equal(f.auto.inspect(renewedA).code,'paused');
  assert.equal(f.auto.inspect(renewedB).used,3);
  f.auto.restore(undefined);
  assert.equal(f.auto.inspect(renewedB).used,0); assert.equal(f.auto.inspect(renewedA).code,'no_vein');
});


test('crate-full presentation follows the exact transfer limit, without changing the transfer or save',()=>{
  let show=true;
  const f=fixture({showCrateCapacity:()=>show}), b=crate();f.place(b);f.inventory.add('iron',26);
  assert.equal(f.auto.transfer(b,'iron',24,'put').quantity,24);
  assert.equal(f.auto.inspect(b).fullCrate,true);
  assert.equal(f.auto.inspect(b).status,'Ready.');
  assert.equal(f.auto.transfer(b,'iron',1,'put').code,'no_room');
  const saved=f.auto.serialize();show=false;
  assert.equal(f.auto.inspect(b).fullCrate,false);assert.deepEqual(f.auto.serialize(),saved);
  show=true;assert.equal(f.auto.transfer(b,'iron',1,'take').quantity,1);
  assert.equal(f.auto.inspect(b).fullCrate,false);
  assert.equal(f.auto.transfer(b,'iron',1,'put').quantity,1);
  assert.equal(f.auto.inspect(b).fullCrate,true);assert.deepEqual(f.auto.serialize(),saved);
  const extractor=rig();f.manual(f.nodes[0]);f.place(extractor);f.play(300);
  assert.equal(f.auto.inspect(extractor).fullCrate,false);
});
