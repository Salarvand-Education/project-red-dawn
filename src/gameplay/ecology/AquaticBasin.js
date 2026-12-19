// Development fixture. Habitat units and rates are gameplay values, not physical or biological parameters.
export const AQUATIC_TICK_MS=250;
const integer=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
const bounded=(n)=>Math.max(0,Math.min(100,n));
const toward=(n,target,rate)=>n+Math.sign(target-n)*Math.min(Math.abs(n-target),rate);
export function freshAquatic(wet=false) {
  return { water:wet?60:0, oxygen:wet?34:0, algae:wet?16:0, fish:0, frogs:0, offsetMs:0,
    channel:false, raised:false, refuge:false, fishIntroduced:false, frogsIntroduced:false, surveyed:false };
}
export function restoreAquatic(raw,wet) {
  if(!wet) return freshAquatic(false);
  if(!raw || ['water','oxygen','algae','fish','frogs'].some(key=>!integer(raw[key],100)) ||
    ['channel','raised','refuge','fishIntroduced','frogsIntroduced','surveyed'].some(key=>typeof raw[key]!=='boolean') ||
    !Number.isFinite(raw.offsetMs)||raw.offsetMs<0||raw.offsetMs>=AQUATIC_TICK_MS || raw.water<60 ||
    (raw.raised&&!raw.channel)||(!raw.fishIntroduced&&raw.fish)||(!raw.frogsIntroduced&&raw.frogs)||
    (raw.surveyed&&(!raw.fishIntroduced||!raw.frogsIntroduced))) return freshAquatic(true);
  const state=freshAquatic(true);
  for(const key of Object.keys(state))state[key]=raw[key];
  return state;
}
export const aquaticSurface=(state,defaultY)=>defaultY+(state.water-60)*.009;
export function aquaticRead(state,{ plant, insect }) {
  const fishReady=state.refuge&&state.water>=60&&state.oxygen>=59&&state.algae>=24;
  const frogReady=state.refuge&&plant>=4&&state.water<=74&&state.oxygen>=50&&insect>=42;
  return { fishReady,frogReady, balanced:fishReady&&frogReady&&state.fish>=38&&state.frogs>=30, insect };
}
function tick(state,input) {
  const plant=input.plant>=4;
  const water=toward(state.water,state.raised?88:60,4);
  const oxygen=toward(state.oxygen,bounded(34+(plant?14:0)+(state.refuge?28:0)+(state.raised?9:0)-Math.floor(state.algae/18)),4);
  const algae=toward(state.algae,bounded((plant?66:35)-(state.raised?11:0)-Math.floor(state.fish/5)),3);
  const probe=aquaticRead({ ...state,water,oxygen,algae },input);
  const fish=state.fish===0?0:state.fishIntroduced&&probe.fishReady?toward(state.fish,state.raised?95:68,7):bounded(state.fish-8);
  const frogs=state.frogs===0?0:state.frogsIntroduced&&probe.frogReady?toward(state.frogs,61,6):bounded(state.frogs-9);
  return water===state.water&&oxygen===state.oxygen&&algae===state.algae&&fish===state.fish&&frogs===state.frogs
    ? state : { ...state,water,oxygen,algae,fish,frogs };
}
export function advanceAquatic(state,dt,input) {
  if(!Number.isFinite(dt)||dt<=0||state.water===0)return state;
  const elapsed=state.offsetMs+Math.min(60,dt)*1000;
  let next=state;
  const count=Math.floor(elapsed/AQUATIC_TICK_MS);
  for(let i=0;i<count;i++){
    const updated=tick(next,input);
    if(updated===next)break;
    next=updated;
  }
  const offsetMs=tick(next,input)===next?0:elapsed%AQUATIC_TICK_MS;
  return next===state&&offsetMs===state.offsetMs?state:{ ...next,offsetMs };
}
export function planAquatic(action,state,input,{ wet,atBasin,ice,waterBottles }) {
  if(!wet||!atBasin)return null;
  const probe=aquaticRead(state,input);
  if(action==='fit-channel'&&!state.channel&&ice>=1)
    return { aquatic:{ ...state,channel:true },cost:{ice:1} };
  if(action==='raise-water'&&state.channel&&!state.raised)
    return { aquatic:{ ...state,raised:true } };
  if(action==='lower-water'&&state.raised)
    return { aquatic:{ ...state,raised:false } };
  if(action==='prepare-refuge'&&input.plant>=4&&!state.refuge&&waterBottles>=1)
    return { aquatic:{ ...state,refuge:true },cost:{water_bottle:1} };
  if(action==='release-fish'&&!state.fish&&probe.fishReady)
    return { aquatic:{ ...state,fishIntroduced:true,fish:16 } };
  if(action==='release-frogs'&&!state.frogs&&probe.frogReady)
    return { aquatic:{ ...state,frogsIntroduced:true,frogs:12 } };
  if(action==='survey-pond'&&probe.balanced&&!state.surveyed&&ice<=997)
    return { aquatic:{ ...state,surveyed:true },reward:{ice:2} };
  return null;
}
