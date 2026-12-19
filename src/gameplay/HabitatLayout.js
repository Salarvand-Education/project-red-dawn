export const HABITAT = Object.freeze({
  foundation: {label:'Habitat Foundation', cost:{iron:3,titanium:1}},
  shell: {label:'Habitat Room', cost:{iron:4,titanium:2}},
  seal: {label:'Pressure Door', cost:{silicon:2,cobalt:1}},
});
export const EDGE = 2.4;
export const ROOF = 2.85;
const PLAYER_RADIUS = 0.23;
const MAX_ROOMS = 100;
const QUARTER = Math.PI / 2;
const cell = v => Math.round(v/2)*2;
const mod4 = value => ((value%4)+4)%4;
const wallDepth=(p,w) => Math.min(w.w/2+PLAYER_RADIUS-Math.abs(p.x-w.x),w.d/2+PLAYER_RADIUS-Math.abs(p.z-w.z));
const integer = v => Number.isSafeInteger(v);

// Local Z+ is a walk-through pressure doorway. The field is cosmetic; the frame is solid.
export const ROOM_WALLS = Object.freeze([
  {x:0,z:-2.32,w:4.8,d:.16}, {x:-2.32,z:0,w:.16,d:4.8}, {x:2.32,z:0,w:.16,d:4.8},
  {x:-1.64,z:2.32,w:1.52,d:.16}, {x:1.64,z:2.32,w:1.52,d:.16},
]);

export function roomLocal(anchor,x,z) {
  const a = -anchor.turn * QUARTER, dx=x-anchor.x, dz=z-anchor.z;
  return {x:dx*Math.cos(a)+dz*Math.sin(a), z:-dx*Math.sin(a)+dz*Math.cos(a)};
}

export class HabitatLayout {
  constructor(world) { this.world = world; this.reset(); }
  reset() { this.rooms = []; this.nextId = 1; }

  candidate(kind,{x,z,turn=0,player}) {
    if (!Object.hasOwn(HABITAT,kind) || !Number.isFinite(x) || !Number.isFinite(z)) return {ok:false,reason:'Invalid habitat placement.'};
    if (kind === 'foundation') {
      if (this.rooms.length >= MAX_ROOMS) return {ok:false,reason:'Habitat limit reached.'};
      x=cell(x); z=cell(z);
      if (Math.hypot(x,z) + EDGE > 80 || Math.hypot(x,z) < 11) return {ok:false,reason:'Build on level ground outside the landing zone.'};
      if (this.rooms.some(room => Math.abs(room.x-x)<EDGE*2+.25 && Math.abs(room.z-z)<EDGE*2+.25)) return {ok:false,reason:'Blocked by another habitat.'};
      const corners = [0,-EDGE,EDGE].flatMap(dx => [0,-EDGE,EDGE].map(dz => [x+dx,z+dz]));
      if (corners.some(([px,pz]) => this.world.submerged(px,pz))) return {ok:false,reason:'Choose dry ground.'};
      if (this.world.blocked(x,z,EDGE)) return {ok:false,reason:'Clear existing objects from the footprint.'};
      const floor = corners.map(([px,pz]) => this.world.height(px,pz));
      if (!floor.every(Number.isFinite) || Math.max(...floor)-Math.min(...floor)>.63) return {ok:false,reason:'Ground too uneven.'};
      const anchor = {x,z,y:Math.max(...floor)+.09,turn:mod4(turn)};
      if (player && Math.abs(player.x-x)<EDGE+.35 && Math.abs(player.z-z)<EDGE+.35) return {ok:false,reason:'Step off the foundation footprint.'};
      return {ok:true,anchor};
    }
    const room = this.rooms.filter(r => Math.hypot(r.x-x,r.z-z) <= 3.2).sort((a,b) => Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];
    if (!room) return {ok:false,reason:kind==='shell' ? 'Aim at a Habitat Foundation.' : 'Aim at a Habitat Room.'};
    if (kind === 'seal' && !room.shell) return {ok:false,reason:'Fit a Habitat Room first.',anchor:room};
    if (room[kind]) return {ok:false,reason:'This socket is occupied.',anchor:room};
    if (player && this.insideFootprint(room,player.x,player.z,.25)) return {ok:false,reason:'Step outside before fitting this part.',anchor:room};
    if (this.world.submerged(room.x,room.z)) return {ok:false,reason:'Choose a dry foundation.',anchor:room};
    return {ok:true,anchor:room};
  }

  install(kind,pose,inventory) {
    const placement=this.candidate(kind,pose);
    if (!placement.ok) return placement;
    const debit=inventory.exchange({debit:HABITAT[kind].cost});
    if (!debit.ok) return {ok:false,reason:'Not enough materials.'};
    let room=placement.anchor;
    if (kind==='foundation') {
      room={...room,id:this.nextId++,shell:false,seal:false};
      this.rooms.push(room);
    } else room[kind]=true;
    return {ok:true,room};
  }

  remove(room,kind,player,inventory) {
    if (!Object.hasOwn(HABITAT,kind) || !this.rooms.includes(room) || (kind!=='foundation' && !room[kind])) return {ok:false,reason:'Part no longer exists.'};
    if ((kind==='foundation' && room.shell) || (kind==='shell' && room.seal)) return {ok:false,reason:'Dismantle attached parts first.'};
    if (player && this.insideFootprint(room,player.x,player.z,.25)) return {ok:false,reason:'Step outside before dismantling.'};
    if (!inventory.exchange({credit:HABITAT[kind].cost}).ok) return {ok:false,reason:'Make room for the refunded habitat materials.'};
    if (kind==='foundation') this.rooms = this.rooms.filter(r => r !== room);
    else room[kind]=false;
    return {ok:true};
  }

  insideFootprint(room,x,z,padding=0) {
    const local = roomLocal(room,x,z);
    return Math.abs(local.x)<EDGE+padding && Math.abs(local.z)<EDGE+padding;
  }

  floorAt(x,z,terrainY) {
    const room=this.rooms.find(r => this.insideFootprint(r,x,z));
    return room ? Math.max(room.y,terrainY) : terrainY;
  }

  insideSafe({x,y,z}) {
    return this.rooms.some(room => room.seal && room.shell && y>room.y && y<room.y+ROOF &&
      this.insideFootprint(room,x,z,-.18) && !this.world.flooded?.(room.x,room.y,room.z));
  }

  atWall(x,z) {
    return this.rooms.some(r => r.shell && this.insideFootprint(r,x,z,.3) && ROOM_WALLS.some(w => wallDepth(roomLocal(r,x,z),w)>0));
  }

  overlaps(x,z,radius) {
    return this.rooms.some(room => Math.abs(room.x-x)<EDGE+radius && Math.abs(room.z-z)<EDGE+radius);
  }

  blocks(fx,fz,x,z) {
    if (fx===x && fz===z) return false;
    const steps=Math.max(1,Math.ceil(Math.hypot(x-fx,z-fz)/.15));
    for (const r of this.rooms) {
      if (!r.shell || Math.max(Math.abs(r.x-x),Math.abs(r.z-z))>EDGE+2) continue;
      let last=roomLocal(r,fx,fz);
      for (let i=1;i<=steps;i++) {
        const next=roomLocal(r,fx+(x-fx)*i/steps,fz+(z-fz)*i/steps);
        if (ROOM_WALLS.some(w => wallDepth(next,w)>0 && wallDepth(next,w)>wallDepth(last,w)+1e-7)) return true;
        last=next;
      }
    }
    return false;
  }

  serialize() { return this.rooms.length ? {schema:1,nextId:this.nextId,rooms:this.rooms.map(room => ({...room}))} : undefined; }

  restore(data) {
    this.reset();
    if (data?.schema!==1 || !Array.isArray(data.rooms)) return;
    for (const r of data.rooms.slice(0,MAX_ROOMS)) {
      if (!r || !integer(r.id) || r.id<1 || r.id>1000000 || !Number.isFinite(r.x) || !Number.isFinite(r.z) || r.x!==cell(r.x) || r.z!==cell(r.z) ||
          Math.hypot(r.x,r.z)<11 || Math.hypot(r.x,r.z)+EDGE>80 || !Number.isFinite(r.y) || !integer(r.turn) || r.turn<0 || r.turn>3) continue;
      if (this.rooms.some(a => a.id===r.id || (Math.abs(a.x-r.x)<EDGE*2+.25 && Math.abs(a.z-r.z)<EDGE*2+.25))) continue;
      // Revalidate vertical placement against immutable terrain to avoid floating saves.
      const samples = [0,-EDGE,EDGE].flatMap(dx => [0,-EDGE,EDGE].map(dz => this.world.height(r.x+dx,r.z+dz)));
      if (Math.abs(Math.max(...samples)+.09-r.y)>1e-5) continue;
      const shell=r.shell===true;
      this.rooms.push({id:r.id,x:r.x,z:r.z,y:r.y,turn:r.turn,shell,seal:shell && r.seal===true});
      this.nextId=Math.max(this.nextId,r.id+1);
    }
    if (integer(data.nextId) && data.nextId<=1000000) this.nextId=Math.max(this.nextId,data.nextId);
  }
}
