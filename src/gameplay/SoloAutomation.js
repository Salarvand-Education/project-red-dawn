// Solo automation slice A. No renderer, browser APIs or save globals.
export const AUTOMATION = Object.freeze({
  field_crate: Object.freeze({stage:1, capacity:24, kw:0, cost:Object.freeze({iron:3})}),
  extractor_t1: Object.freeze({stage:1, capacity:6, kw:3, cycle:36, link:8, cost:Object.freeze({iron:6,silicon:3,titanium:2})}),
});
const RIG='extractor_t1';
const CRATE='field_crate';
const BASE_ORES=Object.freeze(['iron','titanium','silicon','ice','cobalt','magnesium']);
const kinds=new Set(Object.keys(AUTOMATION));
const common=new Set(BASE_ORES);
const savedCoord = value => Math.round(value*100)/100;
const inBounds = (node, b) => (node.x-savedCoord(b.x))**2+(node.z-savedCoord(b.z))**2<=AUTOMATION[RIG].link**2;
const anchor = b => `${b.kind}:${Math.round(b.x*100)}:${Math.round(b.z*100)}`;
const count = (items,id) => Object.hasOwn(items,id)?items[id]:0;
const volume = items => Object.values(items).reduce((a,b)=>a+b,0);
const finite = Number.isFinite;
const compareKey = (a,b) => a<b?-1:a>b?1:0;
const fail = (code,text) => ({ok:false,code,text});
const pass = (text='') => ({ok:true,text});
function change(items,item,n) {
  const next=count(items,item)+n;
  if (next) items[item]=next; else delete items[item];
}
export const isAutomationStructure = kind => kinds.has(kind);

export class SoloAutomation {
  constructor({resources, buildings, inventory, corePower, stage, submerged = () => false, names = {}, externalHold = () => 0, showCrateCapacity = () => false}) {
    this.resources=resources;
    this.buildings=buildings;
    this.inventory=inventory;
    this.corePower=corePower;
    this.stage=stage;
    this.submerged=submerged;
    this.names=names;
    this.externalHold=externalHold;
    this.showCrateCapacity=showCrateCapacity;
    this.powerLeft=0;
    this.priority=43;
    this.nodes=new Map(resources.nodes.map(n=>[n.id,n]));
    this.discovered=new Set();
    this.records=new Map();
  }

  label(item) { return this.names[item]?.name ?? item; }
  discover(node) {
    if (!node || this.nodes.get(node.id)!==node || !common.has(node.type)) return false;
    this.discovered.add(node.id);
    return true;
  }
  reset() { this.discovered.clear(); this.records.clear(); this.powerLeft=0; }

  placement(kind,x,z) {
    if (kind!==RIG) return pass();
    const claimed=new Set([...this.records.values()].map(r=>r.vein).filter(Boolean));
    const site={x,z};
    let found=null, distance=Infinity, eligible=0;
    for (const id of this.discovered) {
      const node=this.nodes.get(id);
      if (!node || !inBounds(node,site)) continue;
      eligible++;
      if (claimed.has(id)) continue;
      const d=(node.x-x)**2+(node.z-z)**2;
      if (d<distance || (d===distance && compareKey(node.id,found.id)<0)) { found=node; distance=d; }
    }
    if (!found) return eligible
      ? fail('claimed','Nearby discovered veins already feed an extractor.')
      : fail('no_vein','Mine a basic ore vein by hand first, then build within 8 m of it.');
    return {...pass(`Links to ${this.label(found.type)}.`),vein:found.id};
  }

  placed(building,vein=null) {
    if (!isAutomationStructure(building.kind) || this.records.has(building)) return false;
    const verified=building.kind===RIG && vein && this.placement(RIG,building.x,building.z).vein===vein ? vein : null;
    if (building.kind===RIG&&!verified) return false;
    this.records.set(building,{vein:verified,items:{},progress:0,enabled:true,powered:false});
    return true;
  }

  removal(building) {
    const r=this.records.get(building);
    return r&&volume(r.items)>0 ? fail('not_empty','Empty this container before deconstructing it.') : pass();
  }
  removed(building) { this.records.delete(building); }

  record(building) {
    return this.buildings().includes(building) ? this.records.get(building) : undefined;
  }
  stock(building,item) {
    const r=this.record(building);
    return r&&building.kind===CRATE&&common.has(item)?count(r.items,item):0;
  }
  commitFabricatorStock(building, cost) {
    const r=this.record(building);
    if (!r||building.kind!==CRATE) return false;
    const costs=Object.entries(cost);
    if (!costs.length||costs.some(([id,n])=>!common.has(id)||!Number.isSafeInteger(n)||n<1||count(r.items,id)<n)) return false;
    for (const [id,n] of costs) change(r.items,id,-n);
    return true;
  }
  toggle(building) {
    const r=this.record(building);
    if (!r || building.kind!==RIG) return fail('no_rig','Extractor no longer available.');
    r.enabled=!r.enabled; r.powered=false;
    return pass(r.enabled?'Extractor enabled.':'Extractor paused.');
  }

  transfer(building,item,requested,direction) {
    const r=this.record(building);
    const config=building && AUTOMATION[building.kind];
    if (!r || !config || !common.has(item) || !Number.isSafeInteger(requested) || requested<1) return fail('invalid','Nothing to transfer.');
    if (this.stage()<config.stage) return fail('locked','Storage is locked at this campaign stage.');
    if (direction==='take') {
      const held=building.kind===CRATE?this.externalHold(building,item):0;
      const qty=Math.min(requested,Math.max(0,count(r.items,item)-held));
      if (!qty) return held>0?fail('reserved','That stock is reserved by a Fabricator.'):fail('empty','There is none of that ore stored here.');
      change(r.items,item,-qty);
      const added=this.inventory.add(item,qty);
      if (added<qty) change(r.items,item,qty-added);
      return added>0?{...pass(`Collected ${added} ${this.label(item)}.`),quantity:added}:fail('bag_full','Your suit has no room for that ore.');
    }
    if (direction!=='put'||building.kind!==CRATE) return fail('output_only','An extractor holds output only.');
    const qty=Math.min(requested,this.inventory.count(item),config.capacity-volume(r.items));
    if (!qty) return fail('no_room','No free crate space or matching ore in your suit.');
    if (!this.inventory.remove(item,qty)) return fail('short','Not enough in your suit.');
    change(r.items,item,qty);
    return {...pass(`Stored ${qty} ${this.label(item)}.`),quantity:qty};
  }

  blocked(building,r) {
    const node=this.nodes.get(r.vein);
    if (this.stage()<AUTOMATION[RIG].stage) return fail('locked','Unlocks at Blue Sky.');
    if (!r.enabled) return fail('paused','Paused by player.');
    if (this.submerged(building.x,building.z)) return fail('submerged','Water has reached the extractor.');
    if (!node || !inBounds(node,building) || !this.discovered.has(node.id)) return fail('no_vein','No linked surveyed vein.');
    if (volume(r.items)>=AUTOMATION[RIG].capacity) return fail('no_room','Output is full. Collect the ore to resume.');
    if (!node.alive || node.remaining<1) return fail('depleted','Vein exhausted. Waiting for regrowth.');
    return null;
  }

  update(dt,elapsed) {
    if (!finite(dt)||dt<=0||!finite(elapsed)) return;
    // Caller supplies active gameplay time, never wall time or background catch-up.
    const activeDt=Math.min(dt,0.25);
    const grid=this.corePower();
    let spare=Math.max(0,grid.produced-grid.consumed);
    if (!finite(spare)) spare=0;
    for (const [b,r] of this.records) {
      if (b.kind!==RIG) continue;
      r.powered=false;
      if (this.blocked(b,r) || spare+1e-7<AUTOMATION[RIG].kw) continue;
      spare-=AUTOMATION[RIG].kw;
      r.powered=true;
      r.progress+=activeDt;
      if (r.progress+1e-9<AUTOMATION[RIG].cycle) continue;
      const node=this.nodes.get(r.vein);
      if (!this.resources.mine(node,elapsed).ok) { r.progress=AUTOMATION[RIG].cycle-1e-6; continue; }
      r.progress=Math.max(0,r.progress-AUTOMATION[RIG].cycle);
      change(r.items,node.type,1);
    }
    this.powerLeft=Math.max(0,spare);
  }

  readyExtractorOutputCount(building) {
    const r=building?.kind===RIG && this.stage()>=AUTOMATION[RIG].stage && this.records.get(building);
    if (!r) return null;
    let total=0;
    for (const id of BASE_ORES) total+=count(r.items,id);
    return total;
  }

  storedCrateUnits(building) {
    const r=building?.kind===CRATE && this.stage()>=AUTOMATION[CRATE].stage && this.records.get(building);
    return r ? volume(r.items) : null;
  }

  inspect(building) {
    const r=this.record(building);
    if (!r) return null;
    const {kind}=building;
    const config=AUTOMATION[kind];
    const node=this.nodes.get(r.vein);
    const blocker=kind===RIG ? this.blocked(building,r) : null;
    const isRig=kind===RIG;
    const used=volume(r.items);
    const fullCrate=kind===CRATE&&used>=config.capacity&&this.showCrateCapacity();
    // Report allocation, not grid capacity alone: an earlier extractor may be using the spare.
    const noPower=isRig&&!blocker&&!r.powered;
    const status=!isRig?'Ready.':blocker?.text??(noPower?'Waiting for 3 kW of spare power.':'Extracting.');
    return {kind, status, fullCrate, code:blocker?.code??(noPower?'no_power':null), enabled:r.enabled,
      ore:node?.type??null, oreName:node?this.label(node.type):null, used, capacity:config.capacity, progress:r.progress, cycle:config.cycle??null,
      items:BASE_ORES.map(id=>({id,name:this.label(id),stored:count(r.items,id),carried:this.inventory.count(id),held:isRig?0:this.externalHold(building,id)}))};
  }

  serialize() {
    return {schema:1,discovered:[...this.discovered].sort(compareKey),structures:[...this.records].map(([b,r])=>({
      anchor:anchor(b),vein:r.vein,items:{...r.items},progress:r.progress,enabled:r.enabled,
    }))};
  }

  restore(data) {
    this.reset();
    const rows=new Map();
    if (data?.schema===1) {
      if (Array.isArray(data.discovered)) for (const id of data.discovered) this.discover(this.nodes.get(id));
      if (Array.isArray(data.structures)) for (const row of data.structures) if (typeof row?.anchor==='string'&&!rows.has(row.anchor)) rows.set(row.anchor,row);
    }
    const claims=new Set();
    const buildings=this.buildings().filter(b=>isAutomationStructure(b.kind));
    // Preserve the original allocation order, even if a restore adapter changed its in-memory IDs.
    const byAnchor=new Map(buildings.map(b=>[anchor(b),b]));
    const ordering=[...rows.keys()].map(key=>byAnchor.get(key)).filter(Boolean);
    const seen=new Set(ordering);
    for (const b of buildings) if (!seen.has(b)) ordering.push(b);
    for (const b of ordering) {
      const row=rows.get(anchor(b));
      const isRig=b.kind===RIG;
      const found=this.nodes.get(row?.vein);
      const vein=isRig&&found&&common.has(found.type)&&this.discovered.has(found.id)&&inBounds(found,b)&&!claims.has(found.id)?found.id:null;
      if (vein) claims.add(vein);
      const items={};
      let free=AUTOMATION[b.kind].capacity;
      for (const id of BASE_ORES) {
        const n=row?.items?.[id];
        if (!Number.isSafeInteger(n)||n<=0||free<=0) continue;
        const qty=Math.min(n,free); items[id]=qty; free-=qty;
      }
      const progress=isRig&&vein&&finite(row?.progress)?Math.min(Math.max(row.progress,0),AUTOMATION[RIG].cycle-1e-6):0;
      this.records.set(b,{vein,items,progress,enabled:row?.enabled!==false,powered:false});
    }
  }
}
