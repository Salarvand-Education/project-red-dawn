import * as THREE from 'three';
import { SHELF } from '../gameplay/ecology/PollinatorLink.js';

const dummy=new THREE.Object3D();
const TAU=2*Math.PI;
function foldedBlades() {
  const data=[];
  for(const [angle,height,reach,width] of [[0,.28,.30,.075],[2.15,.24,.25,.065],[4.38,.38,.31,.067]]){
    const x=Math.cos(angle),z=Math.sin(angle);
    const root=[0,0,0],tip=[x*reach,height,z*reach];
    const r=[x*reach*.55-z*width,height*.78,z*reach*.55+x*width];
    const l=[x*reach*.55+z*width,height*.78,z*reach*.55-x*width];
    const rib=[x*reach*.62,height*.92,z*reach*.62];
    data.push(...root,...l,...rib,...l,...tip,...rib,...root,...rib,...r,...r,...rib,...tip);
  }
  return facet(data);
}
function facet(data) {
  const result=new THREE.BufferGeometry();
  result.setAttribute('position',new THREE.Float32BufferAttribute(data,3));
  result.computeVertexNormals();
  return result;
}
function flower() {
  const data=[];
  for(let i=0;i<5;i++){
    const a=i*TAU/5,c=Math.cos(a),s=Math.sin(a);
    const tip=[c*.115,.016,s*.115];
    const left=[c*.08-s*.042,.026,s*.08+c*.042];
    const right=[c*.08+s*.042,.027,s*.08-c*.042];
    data.push(0,0,0,...left,...tip,0,0,0,...tip,...right);
  }
  return facet(data);
}
function insect() {
  return facet([
    -.045,0,0, .045,0,0, 0,.01,.078,
    .045,0,0, -.045,0,0, 0,.01,-.078,
    -.045,0,0, .035,0,.019, .035,0,-.019,
  ]);
}
const material=(color,emissive='#000000')=>new THREE.MeshStandardMaterial({color,emissive,roughness:.78,side:THREE.DoubleSide});
const POD = new THREE.Color('#b6a45b');
const PETAL = new THREE.Color('#ffca66');
const SPROUT = new THREE.Color('#657f46');
function instances(geometry,color,n,emissive) {
  const batch=new THREE.InstancedMesh(geometry,material(color,emissive),n);
  batch.frustumCulled=false;
  batch.visible=false;
  return batch;
}

export function makeFlowerShelf(scene,terrain) {
  const anchors=[];
  for(const [cx,cz,n] of [[-1.56,.09,8],[.60,-.48,9],[1.34,1.15,7]]){
    for(let i=0;i<n;i++){
      const a=(i+cx)*2.399963,r=.32+(i%5)*.25;
      const x=SHELF.x+cx+Math.cos(a)*r,z=SHELF.z+cz+Math.sin(a)*r;
      anchors.push({x,z,y:terrain.getSurfaceHeightAt(x,z),scale:.59+((i*13)%19)*.034,yaw:a});
    }
  }
  const plants=instances(foldedBlades(),'#529344',anchors.length);
  const stems=instances(new THREE.CylinderGeometry(.009,.013,.38,4),'#54743d',anchors.length);
  const blooms=instances(flower(),'#ffffff',anchors.length);
  const flyers=instances(insect(),'#ffdd94',7,'#422b0a');
  plants.name='Flower shelf leaf clusters';
  blooms.name='Flower shelf petals and pollen pods';
  flyers.name='Flower shelf pollinator representatives';
  scene.add(plants,stems,blooms,flyers);
  let priorKey='', clock=0;
  return { update(active,state,dt,playerPosition) {
    if(dt>0)clock=(clock+dt)%400;
    plants.visible=stems.visible=blooms.visible=active&&state.sown;
    const density=Math.round(state.flowers/4);
    const key=`${density}:${state.podTicks}:${state.harvested}`;
    if(plants.visible&&key!==priorKey){
      priorKey=key;
      for(const [index,{x,y,z,scale,yaw}] of anchors.entries()){
        const grow=scale*(.49+state.flowers*.007);
        const open=Math.min(1,Math.max(0,(state.flowers-12-(index*17)%47)/13));
        dummy.position.set(x,y+.01,z);
        dummy.rotation.set(0,yaw,0);
        dummy.scale.setScalar(grow);
        dummy.updateMatrix(); plants.setMatrixAt(index,dummy.matrix);
        dummy.position.y=y+.2*grow;
        dummy.scale.set(1,grow*(.55+open*.45),1);
        dummy.updateMatrix(); stems.setMatrixAt(index,dummy.matrix);
        dummy.position.y=y+grow*(.29+.095*open);
        dummy.rotation.set(.22*Math.sin(index),yaw,.18*Math.cos(index));
        dummy.scale.setScalar(grow*open);
        dummy.updateMatrix(); blooms.setMatrixAt(index,dummy.matrix);
        blooms.setColorAt(index,state.podTicks>=3&&!state.harvested&&index%3===0?POD:index%7===0?SPROUT:PETAL);
      }
      plants.instanceMatrix.needsUpdate=stems.instanceMatrix.needsUpdate=blooms.instanceMatrix.needsUpdate=blooms.instanceColor.needsUpdate=true;
    }
    const close=(playerPosition.x-SHELF.x)**2+(playerPosition.z-SHELF.z)**2<26**2;
    const wanted=Math.min(7,Math.round(state.pollinators/15));
    flyers.visible=active&&close&&wanted>0;
    if(!flyers.visible)return;
    flyers.count=wanted;
    for(let index=0;index<wanted;index++){
      const anchor=anchors[(index*7)%anchors.length];
      const a=clock*(2.85+index*.21)+index*TAU/7;
      dummy.position.set(anchor.x+.36*Math.cos(a),anchor.y+.55+.15*Math.sin(a*1.3),anchor.z+.26*Math.sin(a));
      dummy.rotation.set(.42*Math.sin(a*5.8),-a,.18*Math.sin(a));
      dummy.scale.setScalar(.71+index*.06);
      dummy.updateMatrix(); flyers.setMatrixAt(index,dummy.matrix);
    }
    flyers.instanceMatrix.needsUpdate=true;
  } };
}
