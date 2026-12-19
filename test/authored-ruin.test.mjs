import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus.js';
import { Terrain } from '../src/world/Terrain.js';
import { LandingPod, POD } from '../src/world/LandingPod.js';
import { Props } from '../src/world/Props.js';
import { Resources } from '../src/gameplay/Resources.js';
import { createSolidWorld } from '../src/world/SolidWorld.js';
import { EXPEDITIONS, EXPEDITION_SITES } from '../src/gameplay/TerraformBalance.js';
import { claimRuin, newRuinState, restoreRuin, RUIN, ruinBlocksMove, ruinReservesBuild } from '../src/gameplay/AuthoredRuin.js';

test('Signal Shelter is optional and sits outside both stage-zero operation footprints', () => {
  const route = EXPEDITIONS.find(r => r.id === RUIN.routeId);
  assert.equal(route.stage,0);
  assert.ok(route.steps.every(s => s.site !== RUIN.id));
  assert.equal(EXPEDITIONS.length,10);
  // Ruin reserve must not impinge on either early operation site.
  for (const id of ['wind-mast','core-shelf']) {
    const {x,z,radius} = EXPEDITION_SITES.find(site=>site.id===id);
    for(let a=0;a<Math.PI*2;a+=.07) assert.equal(ruinReservesBuild(x+Math.cos(a)*radius,z+Math.sin(a)*radius),false);
  }
});

test('real solid-world graph has paths from pod to mast and both ways into and out of the records bay', () => {
  const scene = new THREE.Scene(), terrain = new Terrain(), bus = new EventBus();
  const pod = new LandingPod(scene,terrain), props = new Props(terrain), resources = new Resources(scene,bus,terrain);
  const solids=createSolidWorld(pod,props,resources,()=>[]);
  const key=(x,z)=>`${x},${z}`;
  function route(start,end,closeEntrance) {
    const todo=[[start.x,start.z]], seen=new Set([key(start.x,start.z)]);
    for (let j=0;j<todo.length;j++) {
      const [x,z]=todo[j];
      if (Math.hypot(x-end.x,z-end.z)<.46) return true;
      for(const [dx,dz] of [[0,.25],[-.25,0],[.25,0],[0,-.25]]) {
        const nx=x+dx,nz=z+dz,k=key(nx,nz);
        if (seen.has(k) || nx < 0 || nx > 22 || nz < 10 || nz > 33 || (closeEntrance && nx>11.5 && nx<13 && nz>23 && nz<26)) continue;
        if (solids(x,z,nx,nz) || ruinBlocksMove(x,z,nx,nz,.25)) continue;
        seen.add(k);todo.push([nx,nz]);
      }
    }
    return false;
  }
  const mastApproach={x:17.75,z:13};
  assert.ok(route(POD.spawn, mastApproach));
  assert.ok(route(mastApproach,RUIN.entrance));
  assert.ok(route(RUIN.entrance,RUIN.terminal));
  assert.ok(route(RUIN.terminal,RUIN.entrance));
  assert.ok(route(RUIN.terminal,RUIN.fallback,true));
  assert.ok(route(RUIN.fallback,RUIN.terminal,true));
  assert.ok(route(RUIN.fallback,POD.spawn,true));
  assert.ok(ruinBlocksMove(4.6,24.5,4.25,24.5));
});

test('blueprint is one-time and restored from a committed snapshot; rejection leaves it claimable', () => {
  let writes=0, saved='';
  const commit = next => { writes++; saved=JSON.stringify(next); return true; };
  const clean=newRuinState();
  assert.equal(claimRuin(clean,RUIN.entrance,commit).outcome,'out-of-range');
  assert.equal(claimRuin(clean,RUIN.terminal,()=>false).outcome,'save-failed');
  assert.equal(claimRuin(clean,RUIN.terminal,commit).outcome,'awarded');
  assert.equal(claimRuin(restoreRuin(JSON.parse(saved)),RUIN.terminal,commit).outcome,'claimed');
  assert.equal(writes,1);
});
