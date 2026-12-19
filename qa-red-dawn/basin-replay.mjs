import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus.js';
import { BuildSystem } from '../src/gameplay/BuildSystem.js';
import { STAGES } from '../src/gameplay/TerraformBalance.js';
import { Stats } from '../src/player/Stats.js';
import { Inventory } from '../src/player/Inventory.js';
import { Terrain } from '../src/world/Terrain.js';
import { BASIN, advanceBasin, decodeBasin, freshBasin, planBasinAction, readBasin } from '../src/gameplay/ecology/BasinPilot.js';

export const fixture = (ecologyBasin=freshBasin()) => ({ version:4, player:{x:-26,z:-32,yaw:Math.PI,pitch:-0.24},
  environment:{dayTime:0.47,dayCount:1}, stats:{oxygen:92,hydration:55,health:100}, inventory:{items:{iron:12,silicon:5,ice:2,water_bottle:2}},
  terraform:{schema:1,stage:2,values:{pressure:830,heat:690,oxygen:0,water:0,biomass:0}}, ecologyBasin });

export function replay() {
  const stage = STAGES.findIndex(({id})=>id===BASIN.stageId);
  const bus = new EventBus();
  const terrain = new Terrain();
  const camera = { position:{ x:-26,z:-32 } };
  let basin = freshBasin();
  const viewAt = (x,z) => readBasin(basin,BASIN.stageId,x,z,terrain.getSurfaceHeightAt.bind(terrain));
  const world = { getStage:()=>stage, getDaylight:()=>1, isSubmerged:(x,z)=>viewAt(x,z).depth>BASIN.buildDepth,
    getEcologyOxygenUseFactor:(x,z)=>viewAt(x,z).oxygenUseFactor };
  const stats = new Stats(bus,world);
  const inventory = new Inventory(bus,stats);
  stats.restore(fixture().stats);
  inventory.restore(fixture().inventory);
  const build = new BuildSystem(new THREE.Scene(),bus,terrain,world,inventory,{});
  const project = () => ({ basin:structuredClone(basin), appearance:viewAt(BASIN.x,BASIN.z).appearance,
    oxygenFactor:viewAt(BASIN.x,BASIN.z).oxygenUseFactor, placement:build._validate('wind_turbine',BASIN.x,BASIN.z,camera) });
  const command = action => {
    const plan=planBasinAction(action,basin,BASIN.stageId,{ ...camera.position, ice:inventory.count('ice'),
      waterBottles:inventory.count('water_bottle'), hydration:stats.hydration });
    if (!plan) return false;
    if (plan.cost && !inventory.pay(plan.cost)) return false;
    basin=plan.state;
    if (plan.hydration) stats.addHydration(plan.hydration);
    if (plan.reward) inventory.refund(plan.reward);
    return true;
  };
  const dry=project();
  assert.equal(dry.appearance,'dry');
  assert.equal(dry.placement.valid,true);
  stats.update(1,0,camera);
  const dryOxygen=92-stats.oxygen;
  assert.equal(command('melt'),true);
  assert.equal(command('melt'),false);
  assert.equal(inventory.count('ice'),1);
  const wet=project();
  assert.equal(wet.appearance,'wet');
  assert.deepEqual(wet.placement,{valid:false,reason:'Choose dry ground'});
  assert.equal(command('drink'),true);
  assert.equal(basin.reserve,1);
  assert.ok(stats.hydration>79);
  assert.equal(command('sow'),true);
  basin=advanceBasin(basin,0.8125,BASIN.stageId);
  const partial = JSON.stringify(basin);
  const uninterrupted=advanceBasin(basin,1.1875,BASIN.stageId);
  basin=advanceBasin(decodeBasin(JSON.parse(partial)),1.1875,BASIN.stageId);
  assert.deepEqual(basin,uninterrupted);
  const green=project();
  assert.equal(green.appearance,'green');
  assert.equal(green.oxygenFactor,0.65);
  stats.oxygen=92;
  stats.update(1,0,camera);
  const greenOxygen=92-stats.oxygen;
  assert.ok(Math.abs(greenOxygen/dryOxygen - 0.65)<1e-9);
  assert.equal(command('harvest'),true);
  assert.equal(command('harvest'),false);
  assert.equal(inventory.count('water_bottle'),3);
  const wire = JSON.stringify(basin);
  const lateJoin=decodeBasin(JSON.parse(wire));
  const reload=decodeBasin(JSON.parse(wire));
  assert.equal(JSON.stringify(lateJoin),wire);
  assert.deepEqual(reload,lateJoin);
  assert.deepEqual(decodeBasin({ ...lateJoin,zoneId:'other' }),freshBasin());
  assert.equal(advanceBasin(basin,20,'flora'),basin);
  assert.equal(viewAt(0,0).oxygenUseFactor,1);
  assert.equal(world.isSubmerged(0,0),false);
  return { dry,wet,green, dryOxygen,greenOxygen, saved:reload, newcomer:lateJoin, inventory:inventory.serialize(), hydration:stats.hydration };
}
