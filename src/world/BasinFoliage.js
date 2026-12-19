import * as THREE from 'three';
import { BASIN } from '../gameplay/ecology/BasinPilot.js';

// Zal reference 00: stone-seam blades, broken rim reed arcs, folded fan islands.
// Reference 01: a fixed crown and five stages of each blade opening. No gameplay timing lives here.
const ease = (a,b,x) => { const p=Math.max(0,Math.min(1,(x-a)/(b-a))); return p*p*(3-2*p); };
export const RIM_BLADES = Object.freeze([
  { a:-0.30, h:.72, r:.48, w:.080, b:0.00 }, { a:2.97, h:.40, r:.35, w:.063, b:.04 },
  { a:1.30, h:.86, r:.23, w:.102, b:.18 }, { a:-1.93, h:.51, r:.45, w:.067, b:.34 },
  { a:2.10, h:.66, r:.41, w:.088, b:.47 }, { a:0.59, h:.57, r:.36, w:.074, b:.59 },
  { a:-1.12, h:1.03, r:.19, w:.114, b:.69 },
].map(Object.freeze));
const SEAM_BLADES = [
  {a:-.55,h:.14,r:.19,w:.05,b:0}, {a:2.52,h:.10,r:.15,w:.046,b:0}, {a:.92,h:.24,r:.065,w:.058,b:0},
];
const CLUMPS = [
  { x:-32.5,z:-18.2,radius:2.9,count:7 }, { x:-20.5,z:-17.2,radius:2.5,count:8 }, { x:-32.4,z:-26.4,radius:1.8,count:4 },
];
const RIM_ARCS = [ [0.1,.84,9], [1.12,1.84,8], [2.50,3.59,13], [5.18,5.46,4] ];
const vector = (x,y,z) => [x,y,z];
const SEAM_LIGHT=new THREE.Color('#7c874b');
const SEAM_DARK=new THREE.Color('#4b542e');
const SEAM_EDGE=new THREE.Color('#a3ad76');
const SHADE = new THREE.Color('#2c4f2b');
const IMMATURE = new THREE.Color('#637143');
const ANCHOR = new THREE.Color('#455b35');
const GROWN = new THREE.Color('#4fa33c');
const FACE = new THREE.Color();
const RIDGE = new THREE.Color();
const makeStem=(a,h,r,b)=>({ a,h,r,w:.016,b,stem:true });

export function stageBlade(progress,birth) {
  const height=ease(birth,Math.min(.99,birth+.25),progress);
  const open=ease(birth+.04,Math.min(1,birth+.32),progress);
  return { height, open, green:ease(.24,.94,progress) };
}

function scatter() {
  const roots=[];
  const add=(kind,x,z,scale,yaw)=>roots.push({kind,x,z,scale,yaw});
  for(const [x,z,theta] of [[-28.9,-27.1,1.1],[-32.3,-24.1,3.6],[-23.8,-16.8,2.4],[-21.5,-26.9,4.1],[-31.8,-20.4,0.7]]){
    add('seam',x,z,.86,theta); add('seam',x+.32,z+.16,.60,theta+1.7);
  }
  for(const [start,end,count] of RIM_ARCS) for(let i=0;i<count;i++){
    const jitter=Math.sin((i+start)*4.32)*.041;
    const angle=start+(end-start)*(i+.5)/count+jitter;
    const r=6.05 + .88*Math.sin((i+end)*2.33);
    add('reed',BASIN.x + Math.cos(angle)*r,BASIN.z+Math.sin(angle)*r,.55+.39*((i*19)%23)/23,angle+.7*i);
  }
  for(const island of CLUMPS)for(let i=0;i<island.count;i++){
    const a=i*2.399963;
    const r=island.radius*Math.sqrt((i+.4)/island.count);
    add('fan',island.x+Math.cos(a)*r,island.z+Math.sin(a)*r,.62+.42*((i*31)%17)/17,a);
  }
  return roots;
}

function fronds(writer,anchor,age) {
  const {kind,root,scale,yaw,index}=anchor;
  if (kind==='seam') {
    for(const leaf of SEAM_BLADES) writer.blade(root,yaw,leaf,{height:1,open:1,green:0},scale,kind);
  } else if (kind==='reed') {
    const lag=((index*13)%21)/128;
    for(const leaf of RIM_BLADES)writer.blade(root,yaw,leaf,stageBlade(age,leaf.b+lag),scale,kind);
  } else {
    const lag=((index*7)%19)/150;
    for(const [i,stem] of [makeStem(.3,.72,.35,.49),makeStem(2.55,.84,.30,.55),makeStem(4.35,1.05,.28,.63)].entries()){
      const p=stageBlade(age,stem.b+lag);
      writer.blade(root,yaw,stem,p,scale,kind);
      const theta=stem.a+yaw;
      for(const f of [.48,.71,.90]){
        if(p.height<=.01)continue;
        const along=stem.r*f**1.57*scale*p.height*(.20+.80*p.open);
        const branch=vector(root[0]+Math.cos(theta)*along,root[1]+stem.h*f*(.12+.88*p.height)*scale,root[2]+Math.sin(theta)*along);
        const tip=f>.8;
        for(const side of [-1,1]){
          const birth=stem.b+lag+.035+(.97-f)*.09;
          const leaf={ a:stem.a+side*(tip?.49:1.21),h:tip?.25:.16,r:tip?.29:.25,w:tip?.137:.103,b:birth,fan:true,fork:i%2 };
          const leafPose=stageBlade(age,birth);
          // The branch grows outward from the same stem, and each split lobe opens independently.
          writer.blade(branch,yaw,leaf,leafPose,scale,kind);
        }
      }
    }
  }
}

function createWriter(positions, colors) {
  let n=0;
  const V=(point,color)=>{ positions.set(point,n*3); colors.set([color.r,color.g,color.b],n*3); n++; };
  const T=(a,b,c,ca,cb=ca,cc=ca)=>{ V(a,ca);V(b,cb);V(c,cc); };
  return { get count(){return n;}, blade(root,yaw,leaf,p,scale,kind){
    if(p.height<.002)return;
    const luminous=kind==='seam' ? SEAM_LIGHT : FACE.copy(IMMATURE).lerp(GROWN,p.green*(leaf.fan?1:.85));
    const dark=kind==='seam' ? SEAM_DARK : leaf.stem ? ANCHOR : SHADE;
    const ridge=kind==='seam' ? SEAM_EDGE : RIDGE.copy(luminous).lerp(ANCHOR,.38);
    const a=yaw+leaf.a, dx=Math.cos(a),dz=Math.sin(a);
    const height=scale*leaf.h*(.12+.88*p.height);
    const reach=scale*leaf.r*p.height*(.20+.80*p.open);
    const width=scale*leaf.w*p.height*(.12+.88*p.open);
    const widthAt=leaf.stem ? [.46,.55,.49,.26,.15] : leaf.fan ? [0,.32,1,.76,0] : [0,.59,.88,.66,0];
    const ribbon=[0,.40,.73,.92,1].map((t,i)=>{
      const distance=reach*t**1.57;
      const earlyCurve=leaf.stem ? t : t**.90;
      const tipDrop=leaf.stem?0 : (leaf.fan?.18:.11)*p.open*height*Math.max(0,t-.70)*3.33;
      const x=root[0]+dx*distance,y=root[1]+height*earlyCurve-tipDrop,z=root[2]+dz*distance;
      const halfWidth=width*widthAt[i]/2;
      const fold=halfWidth*(.90-.52*p.open);
      const notch=leaf.fan&&i===4 ? width*.13*(leaf.fork?.85:1) : 0;
      return [vector(x-dz*halfWidth,y,z+dx*halfWidth),vector(x-dx*notch,y+fold-notch,z-dz*notch),vector(x+dz*halfWidth,y,z-dx*halfWidth)];
    });
    for(let i=0;i<ribbon.length-1;i++){
      const [l,c,r]=ribbon[i], [ll,cc,rr]=ribbon[i+1];
      T(l,ll,cc,i===0?ANCHOR:luminous,luminous,ridge);T(l,cc,c,luminous,ridge,ridge);
      T(c,cc,rr,ridge,ridge,dark);T(c,rr,r,ridge,dark,dark);
    }
  } };
}

export function makeBasinFoliage(scene,terrain) {
  const roots=scatter().map((a,index)=>({ ...a,index,root:vector(a.x,terrain.getSurfaceHeightAt(a.x,a.z)+.012,a.z) }))
    .filter(a=>a.kind==='seam' ? a.root[1] > BASIN.waterY+.12 : a.root[1] > BASIN.waterY+.06);
  const cap=roots.length*26*4*12;
  const positions=new Float32Array(cap*3), colors=new Float32Array(cap*3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3).setUsage(THREE.DynamicDrawUsage));
  const plantMesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({ vertexColors:true, flatShading:true,
    roughness:.89,side:THREE.DoubleSide }));
  plantMesh.name='Basin native foliage; Zal three-stage references';
  plantMesh.frustumCulled=false;
  plantMesh.visible=false;
  plantMesh.receiveShadow=true;
  scene.add(plantMesh);
  let signature='';
  return { update(active,wet,progress,wetReveal){
    const visualStep=Math.round(progress*56);
    const revealStep=Math.round(wetReveal*16);
    const key=`${active}:${wet}:${visualStep}:${revealStep}`;
    if(key===signature)return;
    signature=key;
    plantMesh.visible=active;
    if(!active)return;
    const writer=createWriter(positions,colors);
    // Small established shore reeds show at wet stage; planted reeds develop in-place.
    // Neighboring roots stay at different ages without random state or mesh crossfades.
    for (const anchor of roots){
      if(anchor.kind!=='seam'&&!wet)continue;
      const seededProgress=visualStep/56;
      const naturalReed=anchor.kind==='reed'&&anchor.index%4===0 ? (.61+(anchor.index%5)*.045)*revealStep/16 : 0;
      const age=anchor.kind==='reed' ? naturalReed+(1-naturalReed)*seededProgress : seededProgress;
      fronds(writer,anchor,age);
    }
    geometry.setDrawRange(0,writer.count);
    geometry.attributes.position.needsUpdate = geometry.attributes.color.needsUpdate = true;
  } };
}

export function basinGroundPaint(wet,growth) {
  if(!wet)return null;
  return { key:`wet:${growth}`, patches:xforms(growth) };
}

function xforms(growth) {
  const green=growth/4;
  return [
    {x:-28.9,z:-21.2,radius:5.2,strength:.24*green,damp:.15},
    {x:-22.4,z:-20.8,radius:5.6,strength:.43*green,damp:.18},
    {x:-30.8,z:-26.7,radius:2.4,strength:.37*green,damp:.08},
    ...CLUMPS.map(({x,z,radius})=>({x,z,radius:radius+.7,strength:.72*green,damp:0})),
  ];
}
