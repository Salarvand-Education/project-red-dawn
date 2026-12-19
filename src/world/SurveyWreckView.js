import * as THREE from 'three';
import { WRECK_WALL } from '../gameplay/SurveyWreck.js';

export function createSurveyWreckView(scene, terrain, plan) {
  const root = new THREE.Group();
  root.name = 'Survey Wreck';
  const materials = {};
  for (const [id,color,emissive] of [
    ['bulkhead','#465865','#152029'],['edge','#a77d55','#241b10'],['out','#c0e3ff','#587da6'],
    ['entrance','#ffe097','#c89232'],['gate','#cb6c65','#61271a'],['ready','#9ee6cb','#256b59'],['card','#cab5fa','#624389'],['tray','#f2d27e','#75562e'],
  ]) materials[id]=new THREE.MeshStandardMaterial({color,emissive,emissiveIntensity:.56,roughness:.86});
  const solids=[];
  let doorBox;
  function makeBox(x,y,z,w,h,d,material) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),materials[material]);
    mesh.position.set(x,y,z);root.add(mesh);return mesh;
  }
  const ground=(x,z)=>terrain.getHeightAt(x,z);
  function span(s,isGate=false) {
    const {ax,az,bx,bz}=s;
    const x=(ax+bx)/2,z=(az+bz)/2;
    const y0=Math.min(ground(ax,az),ground(x,z),ground(bx,bz))-.38;
    const y1=Math.max(ground(ax,az),ground(x,z),ground(bx,bz))+2.2;
    const w=Math.max(WRECK_WALL,Math.abs(bx-ax)),d=Math.max(WRECK_WALL,Math.abs(bz-az));
    const wall=makeBox(x,(y0+y1)/2,z,w,y1-y0,d,isGate?'gate':'bulkhead');
    const bound=new THREE.Box3().setFromCenterAndSize(wall.position,new THREE.Vector3(w,y1-y0,d));
    if (isGate) doorBox=bound;
    else {
      solids.push(bound);
      makeBox(x,y1-.08,z,w+.04,.14,d+.04,'edge');
    }
    return wall;
  }
  for(const segment of plan.walls) span(segment);
  const shutter=span(plan.shutter,true);
  function post(x,z,light, height=1.6) {
    const y=ground(x,z);
    makeBox(x,y+height/2,z,.24,height,.24,'edge');
    return makeBox(x,y+height+.08,z,.49,.18,.40,light);
  }
  for (const s of [-1,1]) {
    post(plan.entrance.x+s*.95,plan.entrance.z-.44,'entrance',2.3);
    post(plan.fallback.x+plan.keySide*.49,plan.fallback.z+s*.95,'out',1.6);
  }
  const key=post(plan.byId.card.x,plan.byId.card.z,'card',.85);
  const canister=post(plan.byId.vault.x,plan.byId.vault.z,'tray',.9);
  scene.add(root);
  return {
    update(state) {
      shutter.visible=!state.key;
      key.material=materials[state.key?'ready':'card'];
      canister.material=materials[state.salvaged?'ready':'tray'];
      return state.key ? solids : [...solids,doorBox];
    },
    dispose() {
      root.removeFromParent();
      root.traverse(node=>node.geometry?.dispose());
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}
