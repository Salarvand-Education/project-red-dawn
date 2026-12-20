import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, PerspectiveCamera } from 'three';
import { HabitatSite } from '../src/gameplay/HabitatSite.js';

const R=(id,x,z,turn,extra={})=>({id,x,z,y:.09,turn,shell:true,seal:true,...extra});
const fixture={schema:1,rooms:[R(1,26,24,0,{leftDoor:true}),R(2,26,30,2,{lamp:true}),R(3,20,24,1)],
  connectors:[{a:1,b:2}],branchLinks:[{a:1,b:3}]};
const inventory={exchange:()=>({ok:true})};
const world={height:()=>0,submerged:()=>false,blocked:()=>false};
const setup=()=>{const scene=new Scene(),site=new HabitatSite(scene,world,inventory);site.restore(fixture);return {site,scene};};
const part=(site,room,kind)=>site.cameraPieces.find(p=>p.room===room&&p.kind===kind)?.group;
const countDispose = groups=>{let count=0;const seen=new Map();for(const g of groups)g.traverse(n=>{if(n.isMesh){seen.set(n.geometry,0);n.geometry.addEventListener('dispose',()=>{count++;seen.set(n.geometry,seen.get(n.geometry)+1);});}});return {count:()=>count,seen};};

test('editing one room retains other geometry, links, and lamp while refreshing the ray pick',()=>{
  const {site,scene}=setup(); const [room]=site.layout.rooms; const shell=part(site,room,'shell');
  const retained=site.cameraPieces.filter(p=>p.group!==shell).map(p=>p.group), monitor=countDispose(retained);
  const old=countDispose([shell]);
  const camera=new PerspectiveCamera(); camera.position.set(26,1.65,19); camera.lookAt(26,1.65,24); camera.updateMatrixWorld(true);
  assert.equal(site.pick(camera,8).kind,'shell');
  assert(site.layout.install('window',{x:26,z:24,player:camera.position},inventory).ok);
  site.sync();
  assert.equal(shell.parent,null);assert.equal(old.count(),old.seen.size);assert.equal(monitor.count(),0);
  const pieces=site.cameraPieces.map(p=>p.group);assert(retained.every(g=>pieces.includes(g)&&g.parent===scene));
  assert.equal(site.pick(camera,8).kind,'window');
  assert(site.remove({room,kind:'window'},camera.position).ok);
  assert.equal(site.pick(camera,8).kind,'shell');assert.equal(monitor.count(),0);
  assert.deepEqual(site.layout.serialize().connectors,fixture.connectors);
  assert.deepEqual(site.layout.serialize().branchLinks,fixture.branchLinks);
});

test('vertical edits rebuild only the affected roof and deck; loading replaces old room objects',()=>{
  const {site,scene}=setup();const [room]=site.layout.rooms;
  const pose={x:26,z:24,sourceId:1,player:{x:26,y:1.7,z:19}};
  const originalShell=part(site,room,'shell');
  assert(site.layout.install('upper',pose,inventory).ok);site.sync();
  assert.equal(originalShell.parent,null);
  const shell=part(site,room,'shell'),upper=part(site,room,'upper');
  assert(site.layout.install('stair',pose,inventory).ok);site.sync();
  assert.equal(part(site,room,'shell'),shell);assert.equal(upper.parent,null);
  const opened=part(site,room,'upper'),stair=part(site,room,'stair');assert.ok(stair);
  assert(site.remove({room,kind:'stair'},pose.player).ok);
  assert.equal(opened.parent,null);assert.equal(stair.parent,null);assert.equal(part(site,room,'shell'),shell);
  const beforeLoad=countDispose(site.cameraPieces.map(p=>p.group));
  site.restore(fixture);
  assert.notEqual(site.layout.rooms[0],room);assert.equal(beforeLoad.count(),beforeLoad.seen.size);
  assert.equal(scene.children.length,site.cameraPieces.length);
  site.reset();assert.equal(scene.children.length,0);assert.equal(site.cameraPieces.length,0);
});
