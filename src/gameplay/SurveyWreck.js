// Exploration-owned fixed-footprint, procedural room kit. No clock, scene, inventory or save I/O.
export const WRECK_VERSION = 1;
export const WRECK_DEFAULT_SEED = 'ember';
export const WRECK_ANCHOR = Object.freeze({ x: 39, z: -7 });
export const WRECK_TILE = 3.4;
export const WRECK_WALL = .32;
const half = WRECK_TILE / 2;
const doorHalf = 1.05;
const rewards = [{ id:'cobalt', qty:2, label:'Cobalt' },{ id:'iron', qty:3, label:'Iron' },{ id:'silicon', qty:2, label:'Silicon' }];
const weight = [35,40,25];
export const initialWreckState = seed => ({ schema: 1, seed: normalWreckSeed(seed), key: false, salvaged: false });
export function normalWreckSeed(seed) {
  const candidate = typeof seed === 'string' ? seed.trim().toLowerCase() : '';
  return /^[a-z0-9][a-z0-9-]{0,31}$/.test(candidate) ? candidate : WRECK_DEFAULT_SEED;
}
export function restoreWreck(data, seed) {
  if (data?.schema !== 1) return initialWreckState(seed);
  const key = data.key === true;
  return { ...initialWreckState(data.seed), key, salvaged: key && data.salvaged === true };
}
function hash(value) {
  let x=2166136261;
  for(const c of value) x=Math.imul(x^c.charCodeAt(0),16777619);
  x ^= x>>>16; x=Math.imul(x,0x85ebca6b); x ^= x>>>13; x=Math.imul(x,0xc2b2ae35); x ^= x>>>16;
  return x>>>0;
}

export function makeSurveyWreck(rawSeed) {
  const seed = normalWreckSeed(rawSeed);
  const layout = hash(`${WRECK_VERSION}/${seed}/layout`);
  const loot = hash(`${WRECK_VERSION}/${seed}/loot`) % 100;
  const keySide = layout & 1 ? 1 : -1;
  const elbow = Boolean(layout & 2);
  const start = WRECK_ANCHOR;
  const room = (id, col, row) => ({ id, col, row, x:start.x+col*WRECK_TILE, z:start.z-row*WRECK_TILE });
  const rooms = [room('entry',0,-1),room('hub',0,0),room('vault',0,1),room('service',-keySide,0)];
  if (elbow) rooms.push(room('turn',keySide,0));
  rooms.push(room('card',keySide,elbow?1:0));
  const connects = [ { a:'entry',b:'hub' },{ a:'hub',b:'vault',gate:true },{ a:'hub',b:'service' },
    ...(elbow ? [{a:'hub',b:'turn'},{a:'turn',b:'card'}] : [{a:'hub',b:'card'}]) ];
  const tiles = new Map(rooms.map(r=>[`${r.col}/${r.row}`,r]));
  const byId = Object.fromEntries(rooms.map(r=>[r.id,r]));
  const walls=[]; let shutter=null;
  const slices = (r, dc, dr, kind) => {
    const cx = r.x+dc*half, cz = r.z-dr*half;
    const slice=(from,to)=>({ ax:cx+Math.abs(dr)*from, az:cz+Math.abs(dc)*from, bx:cx+Math.abs(dr)*to, bz:cz+Math.abs(dc)*to });
    if (kind==='solid') { walls.push(slice(-half,half));return; }
    walls.push(slice(-half,-doorHalf),slice(doorHalf,half));
    if (kind==='gate') shutter=slice(-doorHalf,doorHalf);
  };
  for (const r of rooms) for (const [dc,dr] of [[0,1],[1,0],[0,-1],[-1,0]]) {
    const dest=tiles.get(`${r.col+dc}/${r.row+dr}`);
    if (dest && r.id>=dest.id) continue;
    const edge=dest&&connects.find(e=>e.a===r.id&&e.b===dest.id||e.b===r.id&&e.a===dest.id);
    const exterior = (r.id==='entry' && dr===-1) || (r.id==='service' && dc===-keySide);
    slices(r,dc,dr,edge?.gate?'gate':edge||exterior?'open':'solid');
  }
  let selection=0, sum=weight[0];
  while (loot>=sum && selection<weight.length-1) sum+=weight[++selection];
  return { seed, version:WRECK_VERSION, rooms, byId, connects, walls, shutter, keySide, elbow,
    entrance:{x:byId.entry.x,z:byId.entry.z+half+.75},
    fallback:{x:byId.service.x-keySide*(half+.7),z:byId.service.z},
    reward:{...rewards[selection]},
  };
}

function wallDistance(x,z,s) {
  return Math.hypot(x-Math.min(s.bx,Math.max(x,s.ax)), z-Math.min(s.bz,Math.max(z,s.az)));
}
export const wreckReservesBuild = (x,z,r=0) => Math.abs(x-WRECK_ANCHOR.x)<6.15+r && Math.abs(z-WRECK_ANCHOR.z)<6.15+r;
export const wreckBlockingSegments = (plan,state) => state.key ? plan.walls : [...plan.walls,plan.shutter];
export function wreckPointSolid(plan,state,x,z, radius=.24) {
  return wreckReservesBuild(x,z,radius) && wreckBlockingSegments(plan,state).some(s=>wallDistance(x,z,s)<WRECK_WALL/2+radius);
}
export function wreckBlocksMove(plan,state,fx,fz,x,z) {
  return wreckReservesBuild(x,z,.25) && wreckBlockingSegments(plan,state).some(s => {
    const d = wallDistance(x,z,s);
    return d<WRECK_WALL/2+.24 && d+1e-8<wallDistance(fx,fz,s);
  });
}
function inside(r,pose) {
  return Number.isFinite(pose?.x) && Number.isFinite(pose?.z) && Math.abs(r.x-pose.x)<half-.13 && Math.abs(r.z-pose.z)<half-.13;
}
function near(a,b,r) { return Math.hypot(a.x-b.x,a.z-b.z)<=r; }
export function wreckTarget(plan,state,pose) {
  if (!pose || Math.abs(pose.x-WRECK_ANCHOR.x)>5.3 || Math.abs(pose.z-WRECK_ANCHOR.z)>5.3) return null;
  if (inside(plan.byId.card,pose) && near(plan.byId.card,pose,1.15)) return { id:'card',name:'Access card',label:state.key?'Access card already recovered':'Recover access card',read:state.key };
  if (!state.key && inside(plan.byId.hub,pose) && near({x:plan.byId.hub.x,z:plan.byId.hub.z-half},pose,1.05)) return { id:'shutter',name:'Locked shutter',label:'Vault locked. Find the access card.',read:true };
  if (state.key && inside(plan.byId.vault,pose) && near(plan.byId.vault,pose,1.15)) return { id:'vault',name:'Salvage canister',label:state.salvaged?'Salvage canister already emptied':'Recover wreck salvage',read:state.salvaged };
  return null;
}
export function planWreckAction({ plan, state, pose, id, stock }) {
  const current=wreckTarget(plan,state,pose);
  if (current?.id!==id) return { outcome:'out-of-range' };
  if (current.read) return { outcome:'claimed' };
  if (id==='card') return { outcome:'card', state:{ ...state,key:true }, stock };
  if (id!=='vault') return { outcome:'unavailable' };
  const {id:item,qty}=plan.reward;
  const before=stock.items?.[item]??0;
  if (!Number.isSafeInteger(before) || before<0 || before+qty>999) return { outcome:'full' };
  return { outcome:'salvage',state:{ ...state,salvaged:true },stock:{ ...stock,items:{ ...stock.items,[item]:before+qty } },reward:plan.reward };
}
