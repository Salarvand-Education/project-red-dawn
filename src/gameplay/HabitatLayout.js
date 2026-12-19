import { restoreLocker } from './HabitatLocker.js';
import { VERTICAL, landVertical, verticalClear, verticalSupports, walkVertical } from './HabitatVerticalRuntime.js';

const FOUNDATION_COST = {iron:3,titanium:1};
const CONNECTOR_COST = {iron:2,titanium:1,silicon:1};
export const HABITAT = Object.freeze({
  foundation: {label:'Habitat Foundation', cost:FOUNDATION_COST},
  extension: {label:'Snap Extension Foundation', cost:FOUNDATION_COST},
  shell: {label:'Habitat Room', cost:{iron:4,titanium:2}},
  seal: {label:'Pressure Door', cost:{silicon:2,cobalt:1}},
  leftDoor: {label:'Left Pressure Door', cost:{silicon:2,cobalt:1}},
  connector: {label:'Pressure Connector', cost:CONNECTOR_COST},
  branchConnector: {label:'Side Pressure Connector', cost:CONNECTOR_COST},
  window: {label:'Sealed Window', cost:{silicon:3,titanium:1}},
  locker: {label:'Habitat Locker', cost:{iron:2,titanium:1}},
  lamp: {label:'Battery Ceiling Light', cost:{silicon:2,cobalt:1}},
  upper: {label:'Upper Habitat Room', cost:{iron:6,titanium:3,silicon:2}},
  stair: {label:'Sealed Habitat Stairs', cost:{iron:3,titanium:2,cobalt:1}},
});
export const EDGE = 2.4;
export const EXTENSION_REACH = 6.5;
export const ROOF = 2.85;
export const WINDOW = Object.freeze({width:2.2,bottom:.97,top:2.13,rear:-2.32});
export const LOCKER = Object.freeze({x:2.07,z:.76,w:.5,d:.84,height:1.82});
export const HABITAT_LAMP = Object.freeze({z:.68, mountY:2.76, lensY:2.64, cone:.53, range:3.08, limit:12});
export const CORRIDOR_LENGTH = 1.24;
export const CORRIDOR_WIDTH = 1.92;
const ROOM_SPACING = 6;
const HALL_SNAP_RADIUS = 3.1;
const HALL_MAX_STEP = .3;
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

const LEFT_DOOR_WALLS=Object.freeze(ROOM_WALLS.flatMap(w=>w.x===-2.32 && w.z===0 ?
  [-1,1].map(sign=>({x:w.x,z:sign*1.64,w:.16,d:1.52})) : [w]));
export const roomWallsFor=room=>room?.leftDoor ? LEFT_DOOR_WALLS : ROOM_WALLS;

export const CORRIDOR_WALLS = Object.freeze([-1,1].map(direction => ({x:direction*.89,z:0,w:.14,d:CORRIDOR_LENGTH})));

export function roomLocal(anchor,x,z) {
  const a = -anchor.turn * QUARTER, dx=x-anchor.x, dz=z-anchor.z;
  return {x:dx*Math.cos(a)+dz*Math.sin(a), z:-dx*Math.sin(a)+dz*Math.cos(a)};
}

function connectorBetween(a,b) {
  if (!a?.seal || !b?.seal || mod4(a.turn+2)!==b.turn || Math.abs(a.y-b.y)>HALL_MAX_STEP) return null;
  const relative=roomLocal(a,b.x,b.z);
  if (Math.abs(relative.x)>1e-5 || Math.abs(relative.z-ROOM_SPACING)>1e-5) return null;
  return { x:(a.x+b.x)/2, z:(a.z+b.z)/2, y:Math.max(a.y,b.y), turn:a.turn,
    a:a.id, b:b.id, seal:true, connector:true };
}

function sideConnectorBetween(a,b) {
  if (!a?.seal || !a.leftDoor || !b?.seal || a===b || Math.abs(a.y-b.y)>HALL_MAX_STEP) return null;
  const turn=mod4(a.turn+3);
  if (mod4(turn+2)!==b.turn) return null;
  const relative=roomLocal({...a,turn},b.x,b.z);
  if (Math.abs(relative.x)>1e-5 || Math.abs(relative.z-ROOM_SPACING)>1e-5) return null;
  return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,y:Math.max(a.y,b.y),turn,a:a.id,b:b.id,seal:true,connector:true,branch:true};
}

export class HabitatLayout {
  constructor(world) { this.world = world; this.reset(); }
  reset() { this.rooms = []; this.connectors=[]; this.stacks=new Map(); this.nextId = 1; }

  connected(roomId,port='front') {
    return this.connectors.some(c=>c.branch ? (port==='left' ? c.a===roomId : c.b===roomId)
      : port==='front' && (c.a===roomId || c.b===roomId));
  }

  connectorCandidate(x,z,player,branch=false) {
    let nearest=null;
    let distance=HALL_SNAP_RADIUS;
    const positions=new Map(this.rooms.filter(room=>room.seal).map(room=>[`${room.x}:${room.z}`,room]));
    for (const room of this.rooms) {
      if (!room.seal || (branch && !room.leftDoor)) continue;
      const yaw=(branch ? mod4(room.turn+3) : room.turn)*QUARTER;
      const x2=room.x+Math.round(ROOM_SPACING*Math.sin(yaw));
      const z2=room.z+Math.round(ROOM_SPACING*Math.cos(yaw));
      const other=positions.get(`${x2}:${z2}`);
      if (!other || (!branch && other.id<=room.id)) continue;
      const c=branch ? sideConnectorBetween(room,other) : connectorBetween(room,other);
      if (!c) continue;
      const delta=Math.hypot(c.x-x,c.z-z);
      if (delta<distance) { nearest=c; distance=delta; }
    }
    if (!nearest) return {ok:false,reason:branch ? 'Aim between a Left Pressure Door and a facing front Pressure Door.'
      : 'Aim between two facing Pressure Doors, six metres apart on level ground.'};
    if (this.connected(nearest.a,branch?'left':'front') || this.connected(nearest.b)) return {ok:false,reason:'A doorway already has a connector.',anchor:nearest};
    const ends=this.rooms.filter(r=>r.id===nearest.a || r.id===nearest.b);
    if (this.world.submerged(nearest.x,nearest.z) || [nearest,...ends].some(r=>this.world.flooded?.(r.x,r.y,r.z)))
      return {ok:false,reason:'Choose two dry rooms and a dry gap.',anchor:nearest};
    if (this.world.height(nearest.x,nearest.z)>nearest.y+.06) return {ok:false,reason:'The ground rises through the corridor.',anchor:nearest};
    if (this.world.blocked(nearest.x,nearest.z,CORRIDOR_WIDTH/2)) return {ok:false,reason:'Clear existing objects from the gap.',anchor:nearest};
    if (player && this.insideFootprint(nearest,player.x,player.z,.25)) return {ok:false,reason:'Step out of the gap before fitting the connector.',anchor:nearest};
    return {ok:true,anchor:nearest};
  }

  extensionCandidate(sourceId,player,sourcePort='front') {
    if (sourcePort!=='front' && sourcePort!=='left') return {ok:false,reason:'Invalid doorway.'};
    const source=this.rooms.find(room=>room.id===sourceId && room.shell && room.seal && (sourcePort==='front' || room.leftDoor));
    if (!source) return {ok:false,reason:'Aim through an existing Pressure Door from outside.'};
    if (this.connected(source.id,sourcePort)) return {ok:false,reason:'This doorway already has a connector.'};
    const doorTurn=sourcePort==='left' ? mod4(source.turn+3) : source.turn;
    const yaw=doorTurn*QUARTER, fx=Math.round(Math.sin(yaw)), fz=Math.round(Math.cos(yaw));
    const x=source.x+ROOM_SPACING*fx, z=source.z+ROOM_SPACING*fz, turn=mod4(doorTurn+2);
    const placement=this.candidate('foundation',{x,z,turn,player});
    if (!placement.ok) return placement;
    const {anchor}=placement;
    if (player && (roomLocal({...source,turn:doorTurn},player.x,player.z).z<=EDGE ||
        Math.hypot(player.x-x,player.z-z)>EXTENSION_REACH)) {
      return {ok:false,reason:'Stand near the expansion space and face the doorway.',anchor};
    }
    const midX=(x+source.x)/2, midZ=(z+source.z)/2, midY=Math.max(anchor.y,source.y);
    if (this.world.submerged(source.x,source.z) || this.world.submerged(midX,midZ) ||
        [source,anchor,{x:midX,y:midY,z:midZ}].some(r=>this.world.flooded?.(r.x,r.y,r.z))) {
      return {ok:false,reason:'Choose a dry doorway, dry foundation and dry gap.',anchor};
    }
    if (Math.abs(source.y-anchor.y)>HALL_MAX_STEP) return {ok:false,reason:'Foundation height does not match the doorway.',anchor};
    if (!(this.world.height(midX,midZ)<=midY+.06)) return {ok:false,reason:'The ground rises through the future corridor.',anchor};
    if (this.world.blocked(midX,midZ,CORRIDOR_WIDTH/2)) return {ok:false,reason:'Clear existing objects from the future corridor.',anchor};
    return placement;
  }

  stackCandidate(kind,sourceId,player) {
    const lower=this.rooms.find(r=>r.id===sourceId && r.shell);
    if (!lower) return {ok:false,reason:'Aim at a supported Habitat Room.'};
    const stack=this.stacks.get(lower.id), anchor=kind==='upper' ? {...lower,y:lower.y+VERTICAL.rise} : lower;
    const denied=reason=>({ok:false,reason,anchor});
    if (player && (this.insideFootprint(lower,player.x,player.z,.27) ||
        Math.hypot(player.x-lower.x,player.z-lower.z)>EXTENSION_REACH+EDGE)) return denied('Step outside near the support room.');
    if (this.world.submerged(lower.x,lower.z) || this.world.flooded?.(lower.x,lower.y,lower.z))
      return denied('Choose a dry support room.');
    if (kind==='upper') {
      if (stack) return denied('This upper slot is occupied.');
      if (this.world.upperBlocked?.(lower,anchor) ?? this.world.blocked(lower.x,lower.z,EDGE))
        return denied('Clear objects from the space over the support.');
    } else {
      if (!stack) return denied('Fit an Upper Habitat Room first.');
      if (!lower.seal) return denied('Fit the lower Pressure Door before opening the shaft.');
      if (stack.stair) return denied('This shaft already has stairs.');
      if (lower.lamp) return denied('Move the ceiling light out of the shaft first.');
    }
    return {ok:true,anchor,support:lower};
  }

  candidate(kind,{x,z,turn=0,player,sourceId,sourcePort}) {
    if (!Object.hasOwn(HABITAT,kind) || !Number.isFinite(x) || !Number.isFinite(z)) return {ok:false,reason:'Invalid habitat placement.'};
    if (kind==='connector' || kind==='branchConnector') return this.connectorCandidate(x,z,player,kind==='branchConnector');
    if (kind==='extension') return this.extensionCandidate(sourceId,player,sourcePort);
    if (kind==='upper' || kind==='stair') return this.stackCandidate(kind,sourceId,player);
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
    if ((kind === 'seal' || kind === 'leftDoor' || kind === 'window' || kind === 'locker' || kind === 'lamp') && !room.shell) return {ok:false,reason:'Fit a Habitat Room first.',anchor:room};
    if (kind==='leftDoor' && !room.seal) return {ok:false,reason:'Fit the front Pressure Door first.',anchor:room};
    if (room[kind]) return {ok:false,reason:'This socket is occupied.',anchor:room};
    if (kind==='lamp' && this.stacks.get(room.id)?.stair) return {ok:false,reason:'The stairs occupy the ceiling mount.',anchor:room};
    if (kind==='lamp' && this.rooms.filter(r=>r.lamp).length>=HABITAT_LAMP.limit) return {ok:false,reason:'Ceiling light limit reached.',anchor:room};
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
    if (kind==='foundation' || kind==='extension') {
      room={...room,id:this.nextId++,shell:false,seal:false};
      this.rooms.push(room);
    } else if (kind==='upper' || kind==='stair') {
      room=placement.support;
      this.stacks.set(room.id,{lower:room,stair:kind==='stair'});
    } else if (kind==='connector' || kind==='branchConnector') this.connectors.push(room);
    else room[kind]=kind==='locker' ? {} : true;
    return {ok:true,room};
  }

  remove(room,kind,player,inventory) {
    if (kind==='upper' || kind==='stair') {
      const stack=this.stacks.get(room?.id);
      if (!stack || stack.lower!==room || (kind==='stair' && !stack.stair)) return {ok:false,reason:'Part no longer exists.'};
      if (kind==='upper' && stack.stair) return {ok:false,reason:'Remove the stairs before dismantling the upper room.'};
      if (player && this.insideFootprint(room,player.x,player.z,.35)) return {ok:false,reason:'Step outside and clear both decks before dismantling.'};
      if (!inventory.exchange({credit:HABITAT[kind].cost}).ok) return {ok:false,reason:'Make room for the refunded habitat materials.'};
      if (kind==='stair') stack.stair=false;
      else this.stacks.delete(room.id);
      return {ok:true};
    }
    const isConnector=kind==='connector' || kind==='branchConnector';
    if (!Object.hasOwn(HABITAT,kind) || (isConnector ? !this.connectors.includes(room) || Boolean(room.branch)!==(kind==='branchConnector')
      : !this.rooms.includes(room) || (kind!=='foundation' && !room[kind]))) return {ok:false,reason:'Part no longer exists.'};
    const stack=this.stacks.get(room.id);
    if (stack && (kind==='foundation' || kind==='shell')) return {ok:false,reason:'Dismantle the upper room first.'};
    if (stack?.stair && kind==='seal') return {ok:false,reason:'Remove the sealed stairs before this Pressure Door.'};
    if (kind==='leftDoor' && this.connected(room.id,'left')) return {ok:false,reason:'Dismantle the attached side connector first.'};
    if (kind==='seal' && room.leftDoor) return {ok:false,reason:'Dismantle the left Pressure Door first.'};
    if (kind==='seal' && this.connected(room.id)) return {ok:false,reason:'Dismantle the attached connector first.'};
    if ((kind==='foundation' && room.shell) || (kind==='shell' && (room.seal || room.leftDoor || room.window || room.locker || room.lamp))) return {ok:false,reason:'Dismantle attached parts first.'};
    if (kind==='locker' && Object.keys(room.locker).length) return {ok:false,reason:'Empty the locker before dismantling.'};
    if (kind!=='locker' && player && this.insideFootprint(room,player.x,player.z,.25)) return {ok:false,reason:'Step outside before dismantling.'};
    if (!inventory.exchange({credit:HABITAT[kind].cost}).ok) return {ok:false,reason:'Make room for the refunded habitat materials.'};
    if (kind==='foundation') this.rooms = this.rooms.filter(r => r !== room);
    else if (isConnector) this.connectors=this.connectors.filter(c=>c!==room);
    else if (kind==='window' || kind==='locker' || kind==='lamp' || kind==='leftDoor') delete room[kind];
    else room[kind]=false;
    return {ok:true};
  }

  insideFootprint(room,x,z,padding=0) {
    const local = roomLocal(room,x,z);
    return Math.abs(local.x)<(room.connector ? CORRIDOR_WIDTH/2 : EDGE)+padding && Math.abs(local.z)<(room.connector ? CORRIDOR_LENGTH/2 : EDGE)+padding;
  }

  floorAt(x,z,terrainY) {
    const room=this.rooms.find(r => this.insideFootprint(r,x,z)) ?? this.connectors.find(c=>this.insideFootprint(c,x,z));
    return room ? Math.max(room.y,terrainY) : terrainY;
  }

  stackAt(x,z,pad=.48) {
    for (const stack of this.stacks.values()) if (this.insideFootprint(stack.lower,x,z,pad)) return stack;
    return null;
  }

  stackWalk(x,z,fromY,groundY) {
    const stack=this.stackAt(x,z);
    if (!stack) return {y:groundY};
    const r=stack.lower, q=roomLocal(r,x,z);
    const y=walkVertical(stack.stair,{...q,fromY:fromY-r.y,groundY:groundY-r.y});
    if (y!==null) return {y:r.y+y};
    const bottom=fromY-r.y < .03;
    if (bottom && Math.abs(groundY-fromY)<=.7 && verticalClear(stack.stair,q.x,q.z,groundY-r.y)) return {y:groundY};
    return null;
  }

  stackAirClear(x,z,feetY) {
    const stack=this.stackAt(x,z);
    if (!stack) return true;
    const q=roomLocal(stack.lower,x,z);
    return verticalClear(stack.stair,q.x,q.z,feetY-stack.lower.y);
  }

  stackLand(x,z,fromY,toY,groundY) {
    const stack=this.stackAt(x,z);
    if (!stack) return fromY>=groundY && toY<=groundY ? groundY : null;
    const q=roomLocal(stack.lower,x,z), base=stack.lower.y;
    const y=landVertical(stack.stair,{...q,fromY:fromY-base,toY:toY-base,groundY:groundY-base});
    return y===null ? null : base+y;
  }

  deckLabel({x,y,z}) {
    const stack=this.stackAt(x,z,0);
    if (!stack) return null;
    const r=stack.lower, q=roomLocal(r,x,z), rise=y-r.y;
    const slab=verticalSupports(stack.stair,q.x,q.z).find(p=>Math.abs(p.top-rise)<.028);
    if (slab?.kind==='roof' || rise>=VERTICAL.rise+ROOF) return {zone:'roof',label:'Habitat roof'};
    if (rise>=VERTICAL.rise-.03) return {zone:'upper',label:'Upper deck'};
    if (slab?.kind==='landing') return {zone:'landing',label:'Landing · Cross between flights'};
    if (slab?.kind==='upperFlight') return {zone:'upperFlight',label:'Upper flight · Teal treads'};
    if (slab?.kind==='lowerFlight') return {zone:'lowerFlight',label:'Lower flight · Amber treads'};
    return {zone:'lower',label:'Lower deck'};
  }

  saveElevation({x,y,z},grounded) {
    if (!grounded) return undefined;
    const stack=this.stackAt(x,z,0);
    if (!stack) return undefined;
    const r=stack.lower, q=roomLocal(r,x,z);
    const support=verticalSupports(stack.stair,q.x,q.z).find(p=>p.kind!=='roof' && Math.abs(p.top-(y-r.y))<.02);
    if (!support || !verticalClear(stack.stair,q.x,q.z,support.top)) return undefined;
    return {supportId:r.id,level:support.kind==='deck'?'upper':'stair',rise:support.top};
  }

  restoreElevation(x,z,elevation) {
    const stack=this.stackAt(x,z,0);
    if (!stack) return null;
    const r=stack.lower, q=roomLocal(r,x,z);
    if (elevation?.supportId===r.id && Number.isFinite(elevation.rise)) {
      const support=verticalSupports(stack.stair,q.x,q.z).find(p=>p.kind!=='roof' &&
        (p.kind==='deck'?'upper':'stair')===elevation.level && Math.abs(p.top-elevation.rise)<.015);
      if (support && verticalClear(stack.stair,q.x,q.z,support.top)) return {x,z,y:r.y+support.top};
    }
    if (verticalClear(stack.stair,q.x,q.z,0)) return null;
    const turn=r.turn*QUARTER;
    // A legacy/invalid/airborne pose under low treads gets a clear lower entrance,
    // never a guessed top deck or a point inside the shaft.
    return {x:r.x+Math.sin(turn)*2.62,z:r.z+Math.cos(turn)*2.62};
  }

  insideSafe({x,y,z},feet) {
    const occupied=feet && this.stackAt(feet.x,feet.z,0);
    if (occupied) { x=feet.x; z=feet.z; y=feet.y+1.7; }
    const stack=occupied ?? this.stackAt(x,z,0);
    if (stack && this.insideFootprint(stack.lower,x,z,-.18)) {
      const r=stack.lower, relative=(feet?.y ?? y-1.7)-r.y;
      if (relative>=VERTICAL.rise-.03 && y>r.y+VERTICAL.rise && y<r.y+VERTICAL.rise+ROOF)
        return !this.world.flooded?.(r.x,r.y+VERTICAL.rise,r.z);
      if (stack.stair && r.seal && relative>=0 && relative<VERTICAL.rise && y<r.y+VERTICAL.rise+ROOF &&
          this.insideFootprint(r,x,z,-.18)) return !this.world.flooded?.(r.x,r.y,r.z);
    }
    return this.rooms.some(room => room.seal && room.shell && y>room.y && y<room.y+ROOF &&
      this.insideFootprint(room,x,z,-.18) && !this.world.flooded?.(room.x,room.y,room.z)) || this.connectors.some(c=>{
      const p=roomLocal(c,x,z);
      if (y<=c.y || y>=c.y+2.3 || Math.abs(p.x)>=.74 || Math.abs(p.z)>=CORRIDOR_LENGTH/2+.24) return false;
      const ends=this.rooms.filter(room=>room.id===c.a || room.id===c.b);
      return ends.length===2 && ends.every(room=>room.seal && (!c.branch || room.id!==c.a || room.leftDoor) && !this.world.flooded?.(room.x,room.y,room.z)) && !this.world.flooded?.(c.x,c.y,c.z);
    });
  }

  atWall(x,z) {
    return this.rooms.some(r => r.shell && this.insideFootprint(r,x,z,.3) && (roomWallsFor(r).some(w => wallDepth(roomLocal(r,x,z),w)>0) ||
        (r.locker && wallDepth(roomLocal(r,x,z),LOCKER)>0))) ||
      this.connectors.some(c=>this.insideFootprint(c,x,z,.3) && CORRIDOR_WALLS.some(w=>wallDepth(roomLocal(c,x,z),w)>0));
  }

  overlaps(x,z,radius) {
    return this.rooms.some(room => Math.abs(room.x-x)<EDGE+radius && Math.abs(room.z-z)<EDGE+radius) || this.connectors.some(c=>this.insideFootprint(c,x,z,radius));
  }

  blocks(fx,fz,x,z,feetY) {
    if (fx===x && fz===z) return false;
    const steps=Math.max(1,Math.ceil(Math.hypot(x-fx,z-fz)/.15));
    for (const group of [this.rooms,this.connectors]) for (const r of group) {
      if ((!r.connector && !r.shell) || Math.max(Math.abs(r.x-x),Math.abs(r.z-z))>EDGE+2 ||
          (this.stacks.has(r.id) && Number.isFinite(feetY) && feetY>=r.y+VERTICAL.rise-.05)) continue;
      const walls=r.connector ? CORRIDOR_WALLS : roomWallsFor(r);
      let last=roomLocal(r,fx,fz);
      for (let i=1;i<=steps;i++) {
        const next=roomLocal(r,fx+(x-fx)*i/steps,fz+(z-fz)*i/steps);
        const entered = w => wallDepth(next,w)>0 && wallDepth(next,w)>wallDepth(last,w)+1e-7;
        if (walls.some(entered) || (r.locker && entered(LOCKER))) return true;
        last=next;
      }
    }
    return false;
  }

  serialize() {
    if (!this.rooms.length) return undefined;
    const connectors=[], branchLinks=[];
    for (const {a,b,branch} of this.connectors) (branch ? branchLinks : connectors).push({a,b});
    return {schema:1,nextId:this.nextId,rooms:this.rooms.map(room => ({...room,...(room.locker ? {locker:{...room.locker}} : {})})),
      ...(connectors.length ? {connectors} : {}), ...(branchLinks.length ? {branchLinks} : {}),
      ...(this.stacks.size ? {vertical:[...this.stacks.values()].map(({lower,stair})=>({supportId:lower.id,...(stair ? {stair:true} : {})}))} : {})};
  }

  restore(data) {
    this.reset();
    if (data?.schema!==1 || !Array.isArray(data.rooms)) return;
    let lamps=0;
    for (const r of data.rooms.slice(0,MAX_ROOMS)) {
      if (!r || !integer(r.id) || r.id<1 || r.id>1000000 || !Number.isFinite(r.x) || !Number.isFinite(r.z) || r.x!==cell(r.x) || r.z!==cell(r.z) ||
          Math.hypot(r.x,r.z)<11 || Math.hypot(r.x,r.z)+EDGE>80 || !Number.isFinite(r.y) || !integer(r.turn) || r.turn<0 || r.turn>3) continue;
      if (this.rooms.some(a => a.id===r.id || (Math.abs(a.x-r.x)<EDGE*2+.25 && Math.abs(a.z-r.z)<EDGE*2+.25))) continue;
      // Revalidate vertical placement against immutable terrain to avoid floating saves.
      const samples = [0,-EDGE,EDGE].flatMap(dx => [0,-EDGE,EDGE].map(dz => this.world.height(r.x+dx,r.z+dz)));
      if (Math.abs(Math.max(...samples)+.09-r.y)>1e-5) continue;
      const shell=r.shell===true;
      const locker=shell ? restoreLocker(r.locker) : undefined;
      const lamp=shell && r.lamp===true && lamps<HABITAT_LAMP.limit;
      if (lamp) lamps++;
      this.rooms.push({id:r.id,x:r.x,z:r.z,y:r.y,turn:r.turn,shell,seal:shell && r.seal===true,
        ...(shell && r.window===true ? {window:true} : {}), ...(locker ? {locker} : {}), ...(lamp ? {lamp:true} : {}), ...(shell && r.seal===true && r.leftDoor===true ? {leftDoor:true} : {})});
      this.nextId=Math.max(this.nextId,r.id+1);
    }
    if (Array.isArray(data.connectors)) for (const row of data.connectors.slice(0,MAX_ROOMS/2)) {
      if (!row || this.connected(row.a) || this.connected(row.b)) continue;
      const a=this.rooms.find(r=>r.id===row.a), b=this.rooms.find(r=>r.id===row.b);
      const c=connectorBetween(a,b);
      if (c && this.world.height(c.x,c.z)<=c.y+.06) this.connectors.push(c);
    }
    // Legacy links keep precedence at their front sockets. A branch owns A's left and B's front only.
    if (Array.isArray(data.branchLinks)) for (const row of data.branchLinks.slice(0,MAX_ROOMS)) {
      if (!row || this.connected(row.a,'left') || this.connected(row.b)) continue;
      const a=this.rooms.find(r=>r.id===row.a), b=this.rooms.find(r=>r.id===row.b);
      const c=sideConnectorBetween(a,b);
      if (c && this.world.height(c.x,c.z)<=c.y+.06) this.connectors.push(c);
    }
    if (Array.isArray(data.vertical)) {
      const records=data.vertical.slice(0,MAX_ROOMS), counts=new Map();
      for (const row of records) if (integer(row?.supportId)) counts.set(row.supportId,(counts.get(row.supportId)??0)+1);
      for (const row of records) {
        const lower=this.rooms.find(r=>r.id===row?.supportId && r.shell);
        if (!lower || counts.get(lower.id)!==1) continue;
        this.stacks.set(lower.id,{lower,stair:row.stair===true && lower.seal && !lower.lamp});
      }
    }
    if (integer(data.nextId) && data.nextId<=1000000) this.nextId=Math.max(this.nextId,data.nextId);
  }
}
