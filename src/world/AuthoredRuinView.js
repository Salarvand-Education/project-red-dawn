import * as THREE from 'three';
import { archiveLinked, hasRuinBlueprint, hasRuinDownlink, RUIN, RUIN_PANEL_DEPTH } from '../gameplay/AuthoredRuin.js';

export function createAuthoredRuinView(scene, terrain) {
  const group = new THREE.Group();
  group.name = RUIN.title;
  const bounds = [];
  const dark = new THREE.MeshStandardMaterial({ color: '#414650', roughness: .87 });
  const rust = new THREE.MeshStandardMaterial({ color: '#90644d', roughness: .94 });
  const signal = new THREE.MeshStandardMaterial({ color: '#ffcb79', emissive: '#ffb55e', emissiveIntensity: .6 });
  const exit = new THREE.MeshStandardMaterial({ color: '#baf5de', emissive: '#80d5bb', emissiveIntensity: .48 });
  const consoleScreen = new THREE.MeshStandardMaterial({ color: '#ffd586', emissive: '#efad5e', emissiveIntensity: .68 });
  function box(x,y,z,w,h,d,material, solid=false) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    m.position.set(x,y,z);
    if (solid) bounds.push(new THREE.Box3().setFromCenterAndSize(m.position, new THREE.Vector3(w,h,d)));
    group.add(m);
    return m;
  }
  for (const [x0,z0,x1,z1] of RUIN.walls) {
    const x=(x0+x1)/2, z=(z0+z1)/2;
    const low=Math.min(terrain.getHeightAt(x0,z0),terrain.getHeightAt(x1,z1),terrain.getHeightAt(x,z))-.42;
    const high=Math.max(terrain.getHeightAt(x0,z0),terrain.getHeightAt(x1,z1),terrain.getHeightAt(x,z))+1.95;
    const w=Math.max(x1-x0,RUIN_PANEL_DEPTH), d=Math.max(z1-z0,RUIN_PANEL_DEPTH);
    box(x,(high+low)/2,z,w,high-low,d,dark,true);
    box(x,high-.13,z,w+.04,.18,d+.04,rust);
  }
  function strip(x,z,material) {
    box(x,terrain.getHeightAt(x,z)+.03,z,.55,.06,.55,material);
  }
  const { entrance, vestibule, terminal, fallback } = RUIN;
  for (let x=vestibule.x+.5; x<=entrance.x+.5; x+=.75) strip(x,vestibule.z,signal);
  for (let z=vestibule.z+.75; z<terminal.z; z+=.75) strip(vestibule.x,z,signal);
  for (let z=terminal.z+.65; z<=fallback.z+.65; z+=.75) strip(fallback.x,z,exit);
  for (const [x,z,mat] of [[entrance.x-.5,entrance.z-1.05,signal],[entrance.x-.5,entrance.z+1.05,signal],
    [fallback.x-1.18,fallback.z-.75,exit],[fallback.x+1.18,fallback.z-.75,exit]]) {
    const y=terrain.getHeightAt(x,z);
    box(x,y+1.32,z,.14,.55,.14,mat);
  }
  const { x,z } = RUIN.terminal;
  const y=terrain.getHeightAt(x,z);
  box(x,y+.44,z,.75,.88,.30,rust);
  box(x,y+.92,z,.9,.25,.4,dark);
  box(x,y+1.05,z-.025,.73,.065,.26,consoleScreen);
  const archiveMat = new THREE.MeshStandardMaterial({ color: '#bdd6ef', emissive: '#4f82b4', emissiveIntensity: .45 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: '#dae8f4', emissive: '#acc6d8', emissiveIntensity: .55 });
  const recorder = RUIN.archive.targets.maintenance, downlink = RUIN.archive.targets.downlink;
  const recY = terrain.getHeightAt(recorder.x,recorder.z), downY = terrain.getHeightAt(downlink.x,downlink.z);
  box(recorder.x,recY+.45,recorder.z,.52,.90,.5,dark);
  box(recorder.x,recY+.93,recorder.z,.72,.095,.62,archiveMat);
  const post = box(downlink.x,downY+.4,downlink.z,.24,.8,.24,rust);
  const plate = box(downlink.x,downY+.84,downlink.z,.56,.19,.37,beaconMat);
  const setArchiveState = state => {
    consoleScreen.emissive.set(hasRuinBlueprint(state) ? '#70c0a9' : '#efad5e');
    archiveMat.emissive.set(state?.evidence?.includes('maintenance') ? '#70c0a9' : '#4f82b4');
    post.visible = plate.visible = archiveLinked(state);
    beaconMat.emissive.set(hasRuinDownlink(state) ? '#70c0a9' : '#acc6d8');
  };
  setArchiveState(null);
  scene.add(group);
  return { bounds, setArchiveState };
}
