import assert from 'node:assert/strict';
import test from 'node:test';
import { CRAFT_RECIPES, craftSupplies, recipeStageLock } from '../src/gameplay/Recipes.js';
import { REFINED_SUPPLY_RECIPES } from '../src/gameplay/RefinedRecipes.js';
import { createGame } from './harness.mjs';
import { ITEMS,RESOURCE_IDS } from '../src/player/Inventory.js';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';

const stock={silicate:2,magnesium:2,cobalt:5,brine:5};
const make=()=>{const {inventory}=createGame(); inventory.restore({items:stock}); return inventory;};

test('manufacturing graph has known inputs, one earlier intermediate and two output branches', () => {
  assert(!RESOURCE_IDS.includes('filter_mesh'));
  assert.equal(ITEMS.filter_mesh.kind,'component');
  const reachable=new Set(['silicate','magnesium','cobalt','brine']);
  for(const id of ['filter_mesh','oxygen_batch','filtered_water_batch']) {
    const recipe=REFINED_SUPPLY_RECIPES[id];
    assert(Object.keys(recipe.cost).every(k=>reachable.has(k) && Object.hasOwn(ITEMS,k)));
    assert(Object.hasOwn(ITEMS,recipe.output));
    reachable.add(recipe.output);
  }
  assert(reachable.has('oxygen_capsule') && reachable.has('water_bottle'));
});

test('one pressed bundle can feed either branch; both recipes consume exactly one mesh', () => {
  const inv=make();
  assert.equal(craftSupplies(inv,'oxygen_batch',{stage:1}).reason,'insufficient_inputs');
  assert(craftSupplies(inv,'filter_mesh',{stage:1}).ok);
  assert.equal(inv.count('filter_mesh'),2);
  assert(craftSupplies(inv,'oxygen_batch',{stage:1}).ok);
  assert.equal(inv.count('filter_mesh'),1);
  const fromSave=createGame().inventory;
  fromSave.restore(JSON.parse(JSON.stringify(inv.serialize())));
  assert(craftSupplies(fromSave,'filtered_water_batch',{stage:2}).ok);
  assert.deepEqual(fromSave.serialize().items,{silicate:1,magnesium:1,cobalt:2,brine:2,oxygen_capsule:2,water_bottle:4});
});

test('stages are enforced for preview and commit even with all materials; rejects are lossless', () => {
  const inv=make();
  const before=inv.serialize();
  assert.match(recipeStageLock('filter_mesh',0),/Blue Sky/);
  assert.match(recipeStageLock('filtered_water_batch',1),/Clouds & Rain/);
  assert.equal(craftSupplies(inv,'filter_mesh',{stage:0}).reason,'stage_locked');
  assert.equal(craftSupplies(inv,'filter_mesh',{stage:'1'}).reason,'stage_locked');
  assert.equal(craftSupplies(inv,'filtered_water_batch',{stage:1,dryRun:true}).reason,'stage_locked');
  assert.deepEqual(inv.serialize(),before);
  inv.restore({items:{...stock,filter_mesh:999}});
  assert.equal(craftSupplies(inv,'filter_mesh',{stage:1}).reason,'output_full');
  inv.restore({items:{...stock,filter_mesh:2,oxygen_capsule:998,water_bottle:996}});
  const full=inv.serialize();
  assert.equal(craftSupplies(inv,'oxygen_batch',{stage:1}).reason,'output_full');
  assert.equal(craftSupplies(inv,'filtered_water_batch',{stage:2}).reason,'output_full');
  assert.deepEqual(inv.serialize(),full);
});

test('the default capsule and water recipes are unchanged and require no tech research', () => {
  assert.deepEqual(CRAFT_RECIPES.oxygen_capsule.cost,BALANCE.recipeCosts.oxygen_capsule);
  assert.deepEqual(CRAFT_RECIPES.water_bottle.cost,BALANCE.recipeCosts.water_bottle);
  assert.equal(recipeStageLock('water_bottle',0),'');
  assert.equal(recipeStageLock('oxygen_capsule',0),'');
});
