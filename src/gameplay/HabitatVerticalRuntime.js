// Local space for one sealed loft and its optional switchback. The same
// surface/slab dimensions drive player collision, stepping and visible meshes.
export const VERTICAL = Object.freeze({edge:2.4,rise:3.18,lowerRoof:2.85,upperRoof:2.85,
  shaftX:1.14,shaftZ:1.48,landingEnd:-.98,lowerStart:1.34,lane:.57,steps:8,
  stepUp:.235,stepDown:.30,head:1.86,radius:.23,epsilon:1e-7});
const V=VERTICAL;
const slab=(x,z,w,d,bottom,top,kind)=>Object.freeze({x,z,w,d,bottom,top,kind});
const slabDepth=.115;
const mid=V.rise/2;
const run=[(V.lowerStart-V.landingEnd)/V.steps,(V.shaftZ-V.landingEnd)/V.steps];
export const STAIR_SLABS=Object.freeze([
  ...[0,1].flatMap(flight=>Array.from({length:V.steps},(_,i)=>{
    const top=(flight*V.steps+i+1)*mid/V.steps;
    const z=flight ? V.landingEnd+(i+.5)*run[1] : V.lowerStart-(i+.5)*run[0];
    return slab(flight ? V.lane : -V.lane,z,V.lane*2,run[flight],top-slabDepth,top,flight?'upperFlight':'lowerFlight');
  })),
  slab(0,(V.landingEnd-V.shaftZ)/2,V.shaftX*2,V.landingEnd+V.shaftZ,mid-.17,mid,'landing'),
]);
export const OPEN_DECK=Object.freeze([
  ...[-1,1].map(sign=>slab(sign*(V.edge+V.shaftX)/2,0,V.edge-V.shaftX,2*V.edge,V.lowerRoof,V.rise,'deck')),
  ...[-1,1].map(sign=>slab(0,sign*(V.edge+V.shaftZ)/2,2*V.shaftX,V.edge-V.shaftZ,V.lowerRoof,V.rise,'deck')),
]);
const SOLID_DECK=slab(0,0,2*V.edge,2*V.edge,V.lowerRoof,V.rise,'deck');
export const UPPER_ROOF=slab(0,0,2*V.edge,2*V.edge,V.rise+V.upperRoof,V.rise+V.upperRoof+.18,'roof');
export const UPPER_WALLS=Object.freeze([
  ...[-1,1].map(sign=>slab(sign*2.32,0,.16,4.8,V.rise,V.rise+V.upperRoof,'wall')),
  ...[-1,1].map(sign=>slab(0,sign*2.32,4.8,.16,V.rise,V.rise+V.upperRoof,'wall')),
]);
export const UPPER_RAILS=Object.freeze([
  ...[-1,1].map(sign=>slab(sign*V.shaftX,0,.045,2*V.shaftZ,V.rise,V.rise+.76,'rail')),
  slab(0,-V.shaftZ,2*V.shaftX,.045,V.rise,V.rise+.76,'rail'),
  slab(-V.lane,V.shaftZ,V.shaftX,.045,V.rise,V.rise+.76,'rail'),
]);
const solidParts=Object.freeze([SOLID_DECK,UPPER_ROOF]);
const stairParts=Object.freeze([...OPEN_DECK,UPPER_ROOF,...STAIR_SLABS]);
const covers=(part,x,z,pad=0)=>Math.abs(x-part.x)<=part.w/2+pad+V.epsilon && Math.abs(z-part.z)<=part.d/2+pad+V.epsilon;

export function verticalSupports(stair,x,z) {
  return (stair ? stairParts : solidParts).filter(p=>covers(p,x,z)).sort((a,b)=>b.top-a.top);
}

export function shaftDivider(x,z,y) {
  return Math.abs(x)<V.radius+.025 && z>V.landingEnd+.025 && z<V.lowerStart-.025 && y>.025 && y<V.rise-.025;
}

export function verticalClear(stair,x,z,y) {
  const headY=y+V.head, intersects=p=>y<p.top-V.epsilon && headY>p.bottom+V.epsilon;
  if (UPPER_WALLS.some(p=>intersects(p) && covers(p,x,z,V.radius))) return false;
  // When feet cross a tread's leading edge, choose the next tread before
  // testing headroom. Rails and upper walls separately use a full side margin.
  if ((stair ? stairParts : solidParts).some(p=>intersects(p) && covers(p,x,z))) return false;
  const withinShaft=Math.abs(x)<V.shaftX+.025 && z>=-V.shaftZ-.025 && z<=V.shaftZ+.025;
  const railShoulder=withinShaft && y>=mid-.40 && y<V.rise-.02 &&
    (Math.abs(x)>=V.shaftX-.31 || z<-V.shaftZ+.15);
  if (stair && (railShoulder || shaftDivider(x,z,y) || UPPER_RAILS.some(p=>intersects(p) && covers(p,x,z,V.radius)))) return false;
  return true;
}

export function walkVertical(stair,{x,z,fromY,groundY}) {
  const floors=[...verticalSupports(stair,x,z).map(p=>p.top),groundY].sort((a,b)=>b-a);
  for (const y of floors) {
    if (y<=fromY+V.stepUp+V.epsilon && y>=fromY-V.stepDown-V.epsilon && verticalClear(stair,x,z,y)) return y;
  }
  return null;
}

export function landVertical(stair,{x,z,fromY,toY,groundY}) {
  for (const y of [...verticalSupports(stair,x,z).map(p=>p.top),groundY].sort((a,b)=>b-a)) {
    if (y<=fromY+V.epsilon && y>=toY-V.epsilon && verticalClear(stair,x,z,y)) return y;
  }
  return null;
}
