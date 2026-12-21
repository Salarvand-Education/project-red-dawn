import test from 'node:test';
import assert from 'node:assert/strict';
import {SoloFabricator} from '../src/gameplay/SoloFabricator.js';
import {CRAFT_RECIPES} from '../src/gameplay/Recipes.js';
import {Inventory} from '../src/player/Inventory.js';
import {EventBus} from '../src/core/EventBus.js';

function make({cobalt=5, ice=4, configs=CRAFT_RECIPES, power=4, buildings=null, stock=null, showInputShortfall=()=>true}={}) {
  const [crate,fab,fab2]=buildings??[{kind:'field_crate',x:21,z:6},{kind:'fabricator_t1',x:25,z:6},{kind:'fabricator_t1',x:29,z:6}];
  const all=[crate,fab,fab2];
  const values=stock??{cobalt,ice};
  const inventory=new Inventory(new EventBus(),null);
  let stage=2; const flooded=new Set();
  const a=new SoloFabricator({buildings:()=>all,readStock:(c,i)=>c===crate?(values[i]??0):0,
    spendStock(c,cost) {if(c!==crate||Object.entries(cost).some(([id,n])=>(values[id]??0)<n))return false;
      for(const [id,n] of Object.entries(cost)) values[id]-=n;return true;},
    sparePower:()=>power,stage:()=>stage,submerged:(x,z)=>flooded.has(`${x}:${z}`),inventory,recipes:configs,showInputShortfall});
  a.placed(fab);a.placed(fab2);
  const run=seconds=>{for(let i=0;i<seconds*4;i++)a.update(.25);};
  const get=(b=fab)=>a.inspect(b);
  const link=(b=fab,recipe='oxygen_capsule')=>{assert.equal(a.operation(b,'source',get(b).sources[0].id).ok,true);assert.equal(a.operation(b,'recipe',recipe).ok,true);};
  return {a,stage:s=>stage=s,flood:(b=crate)=>flooded.add(`${b.x}:${b.z}`),power:s=>power=s,crate,fab,fab2,all,values,inventory,run,get,link};
}
function cobaltEquivalent(f) {
  return f.values.cobalt + 2*(f.inventory.count('oxygen_capsule')+f.get().output.reduce((n,row)=>n+row.quantity,0)+f.get(f.fab2).output.reduce((n,row)=>n+row.quantity,0));
}

test('requires stage, explicit crate and an allowed existing recipe; jetpack and distant crate forbidden',()=>{
  const f=make(); assert.equal(f.get().blockCode,'no_recipe');
  assert.equal(f.a.operation(f.fab,'recipe','jetpack_upgrade').ok,false);
  assert.equal(f.a.operation(f.fab,'source','field_crate:200:200').code,'no_source');
  f.stage(1); assert.equal(f.a.operation(f.fab,'recipe','water_bottle').ok,false);
  f.stage(2); assert.equal(f.a.operation(f.fab,'recipe','water_bottle').ok,true);
  assert.equal(f.get().blockCode,'no_source');
  f.link(f.fab,'water_bottle'); f.run(16); assert.equal(f.values.ice,3);
  assert.deepEqual(f.get().output.map(r=>r.id),['water_bottle']);
});
test('cap, reserve and conservation across repeat fabrication and collection',()=>{
  const f=make();f.link();f.a.operation(f.fab,'target',1);
  const initial=cobaltEquivalent(f); f.run(16);
  assert.equal(f.values.cobalt,3);assert.equal(f.get().used,1);assert.equal(f.get().blockCode,'output_target');
  f.run(16);assert.equal(f.values.cobalt,3);
  f.a.operation(f.fab,'take','oxygen_capsule'); assert.equal(f.inventory.count('oxygen_capsule'),1);
  f.run(16);assert.equal(f.get().used,1);assert.equal(f.values.cobalt,1);
  f.a.operation(f.fab,'take','oxygen_capsule'); f.run(16);
  assert.equal(f.get().blockCode,'no_inputs');assert.equal(f.values.cobalt,1);assert.equal(cobaltEquivalent(f),initial);
});
test('competing fabricators reserve once, input stays visible, and cancel releases before another batch',()=>{
  const f=make({cobalt:3,power:8});f.link();f.link(f.fab2);
  f.run(2);assert.equal(f.a.held(f.crate,'cobalt'),2);assert.equal(f.get().progress,2);
  assert.equal(f.get(f.fab2).blockCode,'no_inputs');assert.equal(f.values.cobalt,3);
  assert.equal(f.a.removal(f.fab).code,'not_empty');
  assert.equal(f.a.operation(f.fab,'recipe','water_bottle').code,'batch_active');
  assert.equal(f.a.operation(f.fab,'cancel').ok,true);assert.equal(f.a.held(f.crate,'cobalt'),0);
  f.run(16);assert.equal(f.get(f.fab2).used,1);assert.equal(f.get().blockCode,'paused');assert.equal(f.values.cobalt,1);
});
test('brownout, pause, and flooded crate conserve the batch and never catch up offline',()=>{
  const f=make({power:0});f.link();f.run(10);
  assert.equal(f.get().blockCode,'no_power');assert.equal(f.a.held(f.crate,'cobalt'),0);
  f.power(4);f.run(8);assert.equal(f.a.held(f.crate,'cobalt'),2);
  f.power(0);f.run(20);assert.equal(f.get().progress,8);assert.equal(f.values.cobalt,5);
  f.power(4);f.a.operation(f.fab,'toggle');f.run(20);assert.equal(f.get().progress,8);
  f.a.operation(f.fab,'toggle');f.flood();f.run(16);assert.equal(f.get().blockCode,'no_source');
  assert.equal(f.get().progress,8);assert.equal(f.values.cobalt,5);
});
test('exact resume uses source anchor and valid recipe signature, malformed or changed recipe releases progress',()=>{
  const f=make();f.link();f.run(13);
  const snap=JSON.parse(JSON.stringify(f.a.serialize()));
  const next=make({stock:{...f.values}});next.a.restore(snap);
  assert.deepEqual(next.a.serialize(),snap);assert.equal(next.a.held(next.crate,'cobalt'),2);
  next.run(3);assert.equal(next.get().used,1);assert.equal(next.values.cobalt,3);
  const modified={...CRAFT_RECIPES,oxygen_capsule:{...CRAFT_RECIPES.oxygen_capsule,cost:{cobalt:3}}};
  const newRecipe=make({configs:modified,stock:{...f.values}});newRecipe.a.restore(snap);
  assert.equal(newRecipe.get().reserved,false);assert.equal(newRecipe.get().progress,0);assert.equal(newRecipe.values.cobalt,5);
  next.a.restore(undefined);assert.equal(next.get().used,0);assert.equal(next.get().blockCode,'no_recipe');
});
test('field count reads finished output only and follows real collection',()=>{
  const f=make();
  assert.equal(f.a.readyOutputCount(f.crate),null);
  assert.equal(f.a.readyOutputCount(f.fab),0);
  f.link(); f.run(8);
  assert.equal(f.get().reserved,true);
  assert.equal(f.a.readyOutputCount(f.fab),0);
  f.run(24);
  assert.equal(f.a.readyOutputCount(f.fab),2);
  assert.equal(f.a.readyOutputCount(f.fab2),0);
  f.inventory.add('oxygen_capsule',999);
  assert.equal(f.a.operation(f.fab,'take','oxygen_capsule').code,'bag_full');
  assert.equal(f.a.readyOutputCount(f.fab),2);
  f.inventory.remove('oxygen_capsule',1);
  assert.equal(f.a.operation(f.fab,'take','oxygen_capsule').quantity,1);
  assert.equal(f.a.readyOutputCount(f.fab),1);
  f.inventory.remove('oxygen_capsule',1);
  assert.equal(f.a.operation(f.fab,'take','oxygen_capsule').quantity,1);
  assert.equal(f.a.readyOutputCount(f.fab),0);
});
test('full suit leaves fabricated output intact and first Fabricator consumes only its available 4 kW',()=>{
  const f=make({power:4});f.link();f.link(f.fab2,'water_bottle');f.run(16);
  assert.equal(f.get().used,1);assert.equal(f.get(f.fab2).blockCode,'no_power');
  f.inventory.add('oxygen_capsule',999);
  assert.equal(f.a.operation(f.fab,'take','oxygen_capsule').code,'bag_full');
  assert.equal(f.get().used,1);
  f.inventory.remove('oxygen_capsule',1); assert.equal(f.a.operation(f.fab,'take','oxygen_capsule').quantity,1);
  assert.equal(f.get().used,0);
});


test('input shortfall reflects the shared keep floor and other holds, not the size of the recipe alone',()=>{
  const f=make({cobalt:4,power:8});f.link();f.link(f.fab2);
  f.a.operation(f.fab2,'keep',2);
  f.run(1);
  assert.equal(f.get().reserved,true);
  assert.equal(f.get().inputs[0].missing,0);
  assert.deepEqual(f.get(f.fab2).inputs[0],{name:'cobalt',perBatch:2,available:4,held:2,floor:2,missing:2});
  assert.equal(f.get(f.fab2).blockCode,'no_inputs');
  assert.equal(f.values.cobalt,4);
  f.a.operation(f.fab,'cancel');
  assert.equal(f.get(f.fab2).inputs[0].missing,0);
  f.run(16);
  assert.equal(f.get(f.fab2).used,1);assert.equal(f.values.cobalt,2);
  assert.equal(f.get(f.fab2).inputs[0].missing,2);
  f.a.operation(f.fab2,'toggle');
  assert.equal(f.get(f.fab2).inputs[0].missing,0);
  f.flood();f.a.operation(f.fab2,'toggle');
  assert.equal(f.get(f.fab2).blockCode,'no_source');
  assert.equal(f.get(f.fab2).inputs[0].missing,0);
  const preview=make({cobalt:2,showInputShortfall:()=>false});preview.link();
  assert.equal(preview.get().blockCode,'no_inputs');assert.equal(preview.get().inputs[0].missing,0);
});
