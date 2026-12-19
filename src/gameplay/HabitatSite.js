import * as THREE from 'three';
import { CORRIDOR_LENGTH, CORRIDOR_WALLS, CORRIDOR_WIDTH, EDGE, EXTENSION_REACH, HABITAT, HABITAT_LAMP, HabitatLayout, LOCKER, ROOF, WINDOW, roomLocal, roomWallsFor } from './HabitatLayout.js';
import { inspectLocker, transferLocker } from './HabitatLocker.js';

const LAMP_LENS = new THREE.MeshStandardMaterial({color:'#ffe9bd',emissive:'#ffcb83',emissiveIntensity:1.8});
const MATERIAL = {
  deck:new THREE.MeshStandardMaterial({color:'#3b4b58', roughness:.75}),
  shell:new THREE.MeshStandardMaterial({color:'#d8d6bf', roughness:.78}),
  base:new THREE.MeshStandardMaterial({color:'#344248', roughness:.85}),
  trim:new THREE.MeshStandardMaterial({color:'#ce4b25', roughness:.7}),
  field:new THREE.MeshStandardMaterial({color:'#5cd6e5', emissive:'#257784', emissiveIntensity:.9}),
  glass:new THREE.MeshStandardMaterial({color:'#a7eafb', transparent:true, opacity:.24, depthWrite:false, roughness:.2}),
};
const add = (group,mat, x,y,z,w,h,d) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  m.position.set(x,y,z);
  group.add(m);
};

function partMesh(kind, material, room) {
  const g = new THREE.Group();
  const m = material ? Object.fromEntries(Object.keys(MATERIAL).map(k=>[k,material])) : MATERIAL;
  if (kind==='foundation' || kind==='extension') {
    add(g,m.base,0,-.23,0,4.8,.29,4.8);
    add(g,m.deck,0,-.07,0,4.8,.14,4.8);
    for (const x of [-2,2]) for (const z of [-2,2]) add(g,m.base,x,-.43,z,.4,.55,.4);
    for (const x of [-2.28,2.28]) add(g,m.trim,x,.026,0,.09,.05,4.52);
  } else if (kind==='shell') {
    for (const w of roomWallsFor(room)) {
      if (room?.window && w.x===0 && w.z===WINDOW.rear) {
        const side=(w.w-WINDOW.width)/2;
        for (const direction of [-1,1]) add(g,m.shell,direction*(WINDOW.width+side)/2,ROOF/2,w.z,side,ROOF,w.d);
        add(g,m.shell,0,WINDOW.bottom/2,w.z,WINDOW.width,WINDOW.bottom,w.d);
        add(g,m.shell,0,(ROOF+WINDOW.top)/2,w.z,WINDOW.width,ROOF-WINDOW.top,w.d);
      } else add(g,m.shell,w.x,1.425,w.z,w.w,2.85,w.d);
      add(g,m.base,w.x,.22,w.z,w.w+.016,.42,w.d+.016);
    }
    add(g,m.shell,0,2.54,2.32,1.76,.62,.16);
    if (room?.leftDoor) add(g,m.shell,-2.32,2.54,0,.16,.62,1.76);
    add(g,m.base,0,2.94,0,4.8,.18,4.8);
    add(g,m.trim,0,2.73,2.42,4.78,.1,.09);
    add(g,m.trim,0,2.7,-2.42,4.78,.1,.09);
  } else if (kind==='window') {
    const paneHeight=WINDOW.top-WINDOW.bottom;
    const mid=(WINDOW.top+WINDOW.bottom)/2;
    add(g,m.glass,0,mid,WINDOW.rear,WINDOW.width,paneHeight,.14);
    for (const y of [WINDOW.bottom,WINDOW.top]) add(g,m.base,0,y,WINDOW.rear,WINDOW.width+.11,.08,.22);
    for (const x of [-WINDOW.width/2,WINDOW.width/2]) {
      add(g,m.base,x,mid,WINDOW.rear,.08,paneHeight,.22);
      add(g,m.field,x,mid,WINDOW.rear+.126,.045,paneHeight*.62,.022);
    }
  } else if (kind==='lamp') {
    const {z,mountY,lensY,cone,range}=HABITAT_LAMP;
    add(g,m.base,0,mountY,z,.84,.14,.46);
    for (const x of [-.39,.39]) add(g,m.trim,x,lensY+.015,z,.07,.08,.32);
    add(g,material ?? LAMP_LENS,0,lensY,z,.7,.08,.34);
    // No light in the build preview. The small downward cone stays inside the room.
    if (!material) {
      const lamp=new THREE.SpotLight('#ffdcad',420,range,cone,.55,1.5);
      lamp.position.set(0,lensY-.045,z);
      lamp.target.position.set(0,0,z);
      g.add(lamp,lamp.target);
    }
  } else if (kind==='locker') {
    const {x,z,w,d,height}=LOCKER;
    const front=x-w/2;
    add(g,m.base,x,height/2,z,w,height,d);
    add(g,m.shell,front-.009,height/2,z,.038,height-.11,d-.09);
    for (const y of [.13,height-.13]) add(g,m.trim,front-.037,y,z,.025,.09,d-.14);
    add(g,m.field,front-.04,1.25,z-.24,.029,.12,.048);
    add(g,m.base,front-.066,1.01,z-.22,.1,.29,.075);
  } else if (kind==='connector' || kind==='branchConnector') {
    add(g,m.deck,0,-.078,0,CORRIDOR_WIDTH,.15,CORRIDOR_LENGTH);
    add(g,m.base,0,2.34,0,CORRIDOR_WIDTH,.14,CORRIDOR_LENGTH);
    for (const w of CORRIDOR_WALLS) {
      add(g,m.shell,w.x,1.15,w.z,w.w,2.3,w.d);
      add(g,m.trim,w.x,2.03,w.z,w.w+.045,.085,w.d-.045);
      add(g,m.field,w.x*.91,1.83,w.z,.028,.045,.68);
    }
  } else {
    // The pressure field is drawn along the frame. Nothing visible spans the walk-through opening.
    const frame=(mat,x,y,z,w,h,d)=>kind==='leftDoor' ? add(g,mat,-z,y,x,d,h,w) : add(g,mat,x,y,z,w,h,d);
    for (const x of [-.86,.86]) {
      frame(m.base,x,1.11,2.39,.13,2.22,.23);
      frame(m.field,x,1.11,2.52,.05,2.15,.055);
    }
    frame(m.field,0,2.23,2.48,1.74,.075,.09);
  }
  return g;
}

function place(group, room) {
  group.position.set(room.x,room.y,room.z);
  group.rotation.y=room.turn*Math.PI/2;
  group.updateMatrixWorld(true);
}

function dispose(group,scene) {
  scene.remove(group);
  group.traverse(obj => { if (obj.isMesh) obj.geometry.dispose(); });
}

export class HabitatSite {
  constructor(scene, world, inventory) {
    this.scene=scene;
    this.layout=new HabitatLayout(world);
    this.inventory=inventory;
    this.ray=new THREE.Raycaster();
    this.dir=new THREE.Vector3();
    this.parts=[];
    this.ghost=null;
  }
  get isPlacing() { return Boolean(this.ghost); }
  get cameraPieces() { return this.parts; }

  sync() {
    for (const part of this.parts) dispose(part.group,this.scene);
    this.parts=[];
    for (const r of this.layout.rooms) {
      for (const kind of ['foundation','shell','seal','leftDoor','window','locker','lamp']) {
        if (kind!=='foundation' && !r[kind]) continue;
        const group=partMesh(kind,null,r);
        place(group,r);
        group.userData.habitat={room:r,kind};
        const part={group,room:r,kind,x:r.x,z:r.z,radius:EDGE*Math.SQRT2};
        this.parts.push(part);
        this.scene.add(group);
      }
    }
    for (const r of this.layout.connectors) {
      const kind=r.branch?'branchConnector':'connector', group=partMesh(kind);
      place(group,r);
      group.userData.habitat={room:r,kind};
      this.parts.push({group,room:r,kind,x:r.x,z:r.z,radius:Math.hypot(CORRIDOR_WIDTH,CORRIDOR_LENGTH)/2});
      this.scene.add(group);
    }
  }

  start(kind) {
    if (!Object.hasOwn(HABITAT,kind) || !this.inventory.canAfford(HABITAT[kind].cost)) return false;
    this.cancel();
    const mat=new THREE.MeshBasicMaterial({color:0x65d19c,transparent:true,opacity:.32,depthWrite:false});
    const group=partMesh(kind,mat);
    this.ghost={kind,mat,group,turn:0,pose:null};
    this.scene.add(group);
    return true;
  }
  cancel() {
    if (!this.ghost) return;
    dispose(this.ghost.group,this.scene);
    this.ghost.mat.dispose();
    this.ghost=null;
  }
  rotate() { if (this.ghost?.kind==='foundation') this.ghost.turn=(this.ghost.turn+1)%4; }

  aimExtension(camera) {
    camera.getWorldDirection(this.dir);
    const {x,y,z}=camera.position;
    let selected=null, best=EXTENSION_REACH;
    for (const room of this.layout.rooms) {
      if (!room.shell || !room.seal) continue;
      const apertures=room.leftDoor ? [['front', room.turn],['left',(room.turn+3)%4]] : [['front',room.turn]];
      for (const [sourcePort,turn] of apertures) {
        const aperture=sourcePort==='front' ? room : {...room,turn};
        const from=roomLocal(aperture,x,z), next=roomLocal(aperture,x+this.dir.x,z+this.dir.z);
        const dz=next.z-from.z;
        if (from.z<=EDGE || dz>=-1e-5) continue;
        const distance=(EDGE-from.z)/dz;
        if (distance>=best) continue;
        const across=from.x+distance*(next.x-from.x), up=y+distance*this.dir.y-room.y;
        if (Math.abs(across)>.76 || up<.1 || up>2.2) continue;
        selected={sourceId:room.id,sourcePort};
        best=distance;
      }
    }
    if (!selected) return undefined;
    // The opening itself is empty; ordinary mesh picks reject other habitat pieces in front of it.
    const occluder=this.pick(camera,EXTENSION_REACH);
    return occluder && occluder.distance<best-.035 ? undefined : selected;
  }

  preview(camera) {
    if (!this.ghost) return null;
    camera.getWorldDirection(this.dir);
    const length=Math.hypot(this.dir.x,this.dir.z) || 1;
    const {x,z}=camera.position;
    const pose={x:x+5.1*this.dir.x/length,z:z+5.1*this.dir.z/length,turn:this.ghost.turn,player:camera.position};
    if (this.ghost.kind==='extension') Object.assign(pose,this.aimExtension(camera));
    this.ghost.pose=pose;
    const result=this.layout.candidate(this.ghost.kind,pose);
    const funded=this.inventory.canAfford(HABITAT[this.ghost.kind].cost);
    const after={ok:result.ok && funded,reason:funded ? result.reason : 'Not enough materials.'};
    const r=result.anchor ?? {...pose, y:this.layout.world.height(pose.x,pose.z)+.1};
    place(this.ghost.group,r);
    this.ghost.mat.color.setHex(after.ok ? 0x65d19c : 0xe16156);
    return {...after,label:HABITAT[this.ghost.kind].label,rotate:this.ghost.kind==='foundation'};
  }
  confirm(camera) {
    if (!this.ghost) return {ok:false,reason:'No habitat part selected.'};
    this.preview(camera);
    const result=this.layout.install(this.ghost.kind,this.ghost.pose,this.inventory);
    if (result.ok) { this.cancel(); this.sync(); }
    return result;
  }
  pick(camera,reach) {
    camera.getWorldDirection(this.dir);
    this.ray.set(camera.position,this.dir);
    this.ray.far=reach;
    const hits=this.ray.intersectObjects(this.parts.map(p=>p.group),true);
    const hit=hits[0];
    if (!hit) return null;
    let object=hit.object;
    while (object && !object.userData.habitat) object=object.parent;
    return object ? {...object.userData.habitat,distance:hit.distance} : null;
  }
  lockerStatus(room,player) {
    if (!room?.locker || !this.layout.rooms.includes(room) || !player ||
      !this.layout.insideFootprint(room,player.x,player.z,-.13) || player.y<=room.y || player.y>=room.y+ROOF) return null;
    return inspectLocker(room.locker);
  }
  lockerTransfer(room,player,direction,id,qty) {
    if (!this.lockerStatus(room,player)) return {ok:false,reason:'Step inside the room to use its locker.'};
    return transferLocker(room,this.inventory,direction,id,qty);
  }
  remove({room,kind},player) {
    if (kind==='locker' && !this.lockerStatus(room,player)) return {ok:false,reason:'Step inside the room to dismantle its locker.'};
    const result=this.layout.remove(room,kind,player,this.inventory);
    if (result.ok) this.sync();
    return result;
  }
  reset() { this.cancel(); this.layout.reset(); this.sync(); }
  restore(data) { this.cancel(); this.layout.restore(data); this.sync(); }
}
