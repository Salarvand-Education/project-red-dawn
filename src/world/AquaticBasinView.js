import * as THREE from 'three';
import { BASIN } from '../gameplay/ecology/BasinPilot.js';

const matrix=new THREE.Object3D();
function faceted(points,faces) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(faces.flatMap(face=>face.flatMap(i=>points[i])),3));
  geometry.computeVertexNormals();
  return geometry;
}
function models() {
  const body=faceted([[-.22,0,0],[.05,.075,0],[.18,.025,0],[.025,0,-.086],[.025,0,.086],[-.28,0,0],[-.34,.011,-.07],[-.34,.011,.07],[0,-.065,0]],
    [[0,3,1],[0,1,4],[1,3,2],[1,2,4],[0,8,3],[2,3,8],[0,4,8],[2,8,4],[5,6,7]]);
  const frog=faceted([[-.12,0,-.075],[-.12,0,.075],[.075,0,-.075],[.075,0,.075],[-.055,.126,0],[.098,.072,-.06],[.098,.072,.06],[-.095,.02,-.17],[-.095,.02,.17],[.12,.021,0]],
    [[0,2,4],[0,4,1],[1,4,3],[4,2,5],[4,5,6],[4,6,3],[5,9,6],[0,7,4],[1,4,8],[0,1,2],[1,3,2]]);
  return {body,frog};
}
function group(geometry,color,count,emissive='#000000') {
  const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color,emissive,roughness:.77,side:THREE.DoubleSide}),count);
  mesh.frustumCulled=false;
  mesh.visible=false;
  return mesh;
}
export function makeAquaticView(scene,terrain) {
  const {body,frog}=models();
  const school=group(body,'#416b64',7,'#102d24');
  const shore=group(frog,'#829944',6,'#1d2c08');
  school.name='Aquatic pilot fish representatives';
  shore.name='Aquatic pilot marsh frogs';
  scene.add(school,shore);
  const shores=[];
  for(let i=0;i<80;i++){
    const angle=i*2.399963;
    const radius=4.4+(i*13%37)*.075;
    const x=BASIN.x+Math.cos(angle)*radius,z=BASIN.z+Math.sin(angle)*radius;
    const y=terrain.getSurfaceHeightAt(x,z);
    if(y>BASIN.waterY+.03&&y<BASIN.waterY+.39)shores.push({x,z,y,angle});
  }
  let clock=0;
  return { update(active,aqua,surface,position,dt){
    if(dt>0)clock=(clock+dt)%720;
    const near=(position.x-BASIN.x)**2+(position.z-BASIN.z)**2<24**2;
    school.visible=active&&near&&aqua.fish>0;
    shore.visible=active&&near&&aqua.frogs>0;
    if(school.visible){
      school.count=Math.min(7,Math.max(1,Math.round(aqua.fish/12)));
      for(let i=0;i<school.count;i++){
        const angle=clock*(.54+.035*i)+i*2.399963;
        const x=BASIN.x+.56+(1.05+.11*i)*Math.cos(angle),z=BASIN.z+(1.05+.06*i)*Math.sin(angle);
        matrix.position.set(x,surface+.006+.011*Math.sin(clock*2.6+i),z);
        matrix.rotation.set(0,-angle-Math.PI/2,.04*Math.sin(clock*2+i));
        matrix.scale.setScalar(.77+.11*(i%3));
        matrix.updateMatrix(); school.setMatrixAt(i,matrix.matrix);
      }
      school.instanceMatrix.needsUpdate=true;
    }
    if(shore.visible){
      const dry=shores.filter(p=>p.y>surface+.025);
      shore.count=Math.min(dry.length,6,Math.max(1,Math.round(aqua.frogs/11)));
      for(let i=0;i<shore.count;i++){
        const p=dry[(i*3+1)%dry.length];
        const jump=Math.max(0,Math.sin(clock*.93+i*1.7)-.77)*.40;
        matrix.position.set(p.x,p.y+.012+jump,p.z);
        matrix.rotation.set(0,p.angle,.10*Math.sin(clock*.9+i));
        matrix.scale.setScalar(.78+.10*(i%3));
        matrix.updateMatrix(); shore.setMatrixAt(i,matrix.matrix);
      }
      shore.instanceMatrix.needsUpdate=true;
    }
  } };
}
