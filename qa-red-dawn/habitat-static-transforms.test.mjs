import assert from 'node:assert/strict';
import test from 'node:test';
import {PerspectiveCamera,Scene,Vector3} from 'three';
import {HabitatSite} from '../src/gameplay/HabitatSite.js';

const world={height:()=>0,submerged:()=>false,blocked:()=>false};
const inventory={canAfford:()=>true,exchange:()=>({ok:true})};
const position=mesh=>mesh.getWorldPosition(new Vector3());

test('fixed habitat mesh transforms still follow the live scene parent',()=>{
  const scene=new Scene(), site=new HabitatSite(scene,world,inventory);
  site.restore({schema:1,rooms:[{id:1,x:26,z:24,y:.09,turn:1,shell:true,seal:true,window:true,lamp:true}]});
  const part=site.cameraPieces.find(p=>p.kind==='window');assert.ok(part);
  assert.equal(part.group.matrixAutoUpdate,true);
  const mesh=part.group.children[0];assert.equal(mesh.matrixAutoUpdate,false);
  const frozen=mesh.matrix.toArray();const start=position(mesh);
  scene.position.set(4,1,-3);scene.rotation.y=.6;scene.updateMatrixWorld();
  assert.deepEqual(mesh.matrix.toArray(),frozen);
  assert.deepEqual(position(mesh),part.group.localToWorld(mesh.position.clone()));
  assert.notDeepEqual(position(mesh),start);
});

test('static ghost children do not prevent foundation preview translation or rotation',()=>{
  const site=new HabitatSite(new Scene(),world,inventory);
  const camera=new PerspectiveCamera();camera.position.set(22,1.7,35);camera.lookAt(22,1.7,25);camera.updateMatrixWorld(true);
  assert(site.start('foundation'));assert(site.preview(camera).ok);
  const root=site.ghost.group, child=root.children[2], p=position(child), m=child.matrix.toArray();
  site.rotate();camera.position.x+=8;camera.lookAt(30,1.7,25);camera.updateMatrixWorld(true);
  assert(site.preview(camera).ok);
  assert.equal(root.rotation.y,Math.PI/2);
  assert.notDeepEqual(position(child),p);
  assert.deepEqual(child.matrix.toArray(),m);
  assert.deepEqual(position(child),root.localToWorld(child.position.clone()));
  assert(site.confirm(camera).ok);
  assert.equal(site.ghost,null);
});
