import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createSoloRecovery,decodeRecovery,PRIMARY_SOLO_KEY as P,RECOVERY_SOLO_KEY as R} from '../../src/core/SoloRecovery.js';
const load=u=>readFileSync(new URL(u,import.meta.url),'utf8');
const v2=load('../fixtures/legacy-v2.json'),v3=load('./fixtures/solo-v3.json'),v4=load('./fixtures/solo-v4-commissioning.json');
const supported=d=>!!d.player;
const rig=(entries=[],reject=false)=>{const m=new Map(entries);const storage={getItem:k=>m.get(k)??null,setItem(k,v){if(reject) throw new Error('quota');m.set(k,v);}};return {m,store:createSoloRecovery(()=>storage)};};
test('copies exact v2/v3/v4 bytes; primary and settings untouched at confirmation',()=>{
 for(const raw of [v2,v3,v4]){const {m,store}=rig([[P,raw],['settings','unchanged']]);assert.deepEqual(store.archiveBeforeNew(store.snapshot()),{ok:true,archived:true});assert.equal(m.get(P),raw);assert.equal(m.get(R),raw);assert.equal(m.get('settings'),'unchanged');assert.ok(store.open(supported));}
});
test('blank primary does not delete or copy recovery',()=>{const {m,store}=rig([[R,v2]]);assert.deepEqual(store.archiveBeforeNew(store.snapshot()),{ok:true,archived:false});assert.equal(m.get(R),v2);assert.equal(m.get(P),undefined);});
test('occupied recovery can be replaced only when explicitly reviewed',()=>{const {m,store}=rig([[P,v4],[R,v3]]);const preview=store.snapshot();assert.equal(store.archiveBeforeNew(preview).reason,'occupied');assert.equal(m.get(R),v3);assert.ok(store.archiveBeforeNew(preview,true).ok);assert.equal(m.get(R),v4);assert.equal(m.get(P),v4);});
test('stale primary or recovery preview refuses the write',()=>{for(const key of [P,R]){const {m,store}=rig([[P,v4],[R,v3]]);const preview=store.snapshot();m.set(key,v2);assert.equal(store.archiveBeforeNew(preview,true).reason,'stale');assert.equal(m.get(key),v2);}});
test('quota and denied access fail without changing either checkpoint',()=>{const {m,store}=rig([[P,v4],[R,v3]],true);assert.equal(store.archiveBeforeNew(store.snapshot(),true).reason,'storage');assert.deepEqual([...m],[[P,v4],[R,v3]]);const denied=createSoloRecovery(()=>{throw Error('denied')});assert.equal(denied.snapshot().reason,'storage');assert.equal(denied.open(supported),null);});
test('independent resume and save, invalid payload rejection, stale second session',()=>{const {m,store}=rig([[P,v2],[R,v3]]);const a=store.open(supported),b=store.open(supported);assert.equal(a.initial.version,3);assert.equal(a.write('{').reason,'invalid');assert.ok(a.write(v4).ok);assert.equal(b.write(v3).reason,'stale');assert.equal(b.loadLatest().version,4);assert.ok(b.write(v3).ok);assert.equal(m.get(P),v2);assert.equal(m.get(R),v3);});
test('non-solo, future or malformed payload does not appear as playable',()=>{for(const payload of ['{',JSON.stringify({version:5,player:{}}),JSON.stringify({version:4,mode:'coop',player:{}})]) {assert.equal(decodeRecovery(payload,supported),null);assert.equal(rig([[R,payload]]).store.open(supported),null);}});
test('inspecting changed bytes never moves the recovery write cursor',()=>{
 const {m,store}=rig([[P,v2],[R,v3]]),session=store.open(supported);
 assert.equal(session.inspect().state,'current');m.set(R,v4);
 assert.deepEqual(session.inspect(),{state:'changed',checkpoint:JSON.parse(v4)});
 assert.equal(session.write(v3).reason,'stale');assert.equal(m.get(P),v2);assert.equal(m.get(R),v4);
 assert.equal(session.loadLatest().version,4);assert.equal(session.inspect().state,'current');
 assert.ok(session.write(v3).ok);assert.equal(session.inspect().state,'current');
});
test('recovery inspection distinguishes unplayable and unreadable storage',()=>{
 const {m,store}=rig([[P,v2],[R,v3]]),session=store.open(supported);
 m.delete(R);assert.deepEqual(session.inspect(),{state:'unavailable',checkpoint:null});
 m.set(R,'{');assert.deepEqual(session.inspect(),{state:'unavailable',checkpoint:null});
 let allowed=true;const changing=createSoloRecovery(()=>{if(!allowed)throw Error('denied');return {getItem:key=>key===R?v3:null};});
 const admitted=changing.open(supported);allowed=false;assert.deepEqual(admitted.inspect(),{state:'unreadable',checkpoint:null});
});
test('guarded load rejects changed bytes without moving the recovery write cursor',()=>{
 const {m,store}=rig([[P,v2],[R,v3]]);const session=store.open(supported),armed=session.loadRevision();assert.equal(armed,v3);
 const sameCheckpoint=JSON.stringify(JSON.parse(v3));assert.notEqual(sameCheckpoint,armed);m.set(R,sameCheckpoint);
 assert.equal(session.loadLatest(armed),null);assert.equal(session.write(v4).reason,'stale');
 assert.deepEqual(session.loadLatest(session.loadRevision()),JSON.parse(sameCheckpoint));assert.ok(session.write(v4).ok);assert.equal(m.get(P),v2);
});
