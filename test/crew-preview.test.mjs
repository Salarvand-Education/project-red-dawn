import assert from 'node:assert/strict';
import test from 'node:test';
import {mountOfflineCrewPreview} from '../src/coop/offline-preview.js';
import {roomMachine,roomCraft,roomSupply} from '../src/coop/relay-catalog.js';
import {bindCrewWorld} from '../src/coop/world.js';

const nodes=()=>{const map=new Map();return {documentElement:{classList:{add() {}}},addEventListener(){},getElementById(id){if(!map.has(id))map.set(id,{hidden:true,focus(){},addEventListener(k,f){this[k]=f;}});return map.get(id);}};};
test('co-op off mounts no preview UI and cannot request an update',()=>{
 const doc={getElementById(){throw Error('must not inspect DOM when off');}};
 const adapter=mountOfflineCrewPreview({doc,requested:false});
 assert.equal(adapter.active,false);assert.equal(adapter.open,false);assert.equal(adapter.requestWorld('build',{}),false);
});
test('explicit offline preview opens and closes UI without room activity',()=>{
 const doc=nodes(),adapter=mountOfflineCrewPreview({doc,requested:true});
 doc.getElementById('rd-coop-entry').click();
 assert.equal(adapter.open,true);assert.match(doc.getElementById('rd-coop-status').textContent,/Relay off/);
 assert.equal(adapter.requestCampaign({kind:'survey'}),false);assert.equal(adapter.active,false);
 doc.getElementById('rd-coop-close').click();assert.equal(adapter.open,false);
});
test('client uses only pinned relay catalog IDs, never solo additions',()=>{
 for(const id of ['wind_turbine','climate_array','restoration_hub'])assert(roomMachine(id));
 for(const id of ['habitat','foundation','window','locker','ceiling_light','fabricator','ore_extractor','__proto__'])assert(!roomMachine(id));
 assert(roomCraft('oxygen_capsule'));assert(roomCraft('jetpack_upgrade'));assert(!roomCraft('field_ration'));
 assert(roomSupply('water_bottle'));assert(!roomSupply('field_ration'));assert(!roomSupply(null));
});
test('solo-only IDs and costs cannot grant a room build even if visible to the solo client',()=>{
 const builds=[];
 const build={nextId:1,terrain:{getHeightAt:()=>0},placeAt(...args){builds.push(args);this.nextId++;return true;},_validate:()=>({valid:true})};
 const room=bindCrewWorld({resources:{nodes:[]},build,inventory:{restore(){}},itemTable:{},buildingTable:{wind_turbine:{},locker:{}},buildCosts:{wind_turbine:{},locker:{}},startItems:{},allowedMachine:roomMachine});
 assert(room.snapshot({rev:1,nodes:{},buildings:[[1,'wind_turbine',0,0,0],[2,'locker',2,2,0]],items:{}}));
 assert.deepEqual(builds, [['wind_turbine',0,0,0]]);
 assert.equal(room.verify({kind:'build',a:{kind:'locker',x:0,z:0},p:[0,0,0,0]}),'action');
});
