// Solo Fabricator runtime. Additive; depends on Slice A crate stock/commit ports.
export const FABRICATOR_KIND='fabricator_t1';
export const FABRICATOR=Object.freeze({stage:2, capacity:8, kw:4, cycle:16, reach:12, cost:Object.freeze({iron:5,silicon:3,brine:1})});
const ALLOWED=new Set(['oxygen_capsule','water_bottle']);
const anchor=b=>`${b.kind}:${Math.round(b.x*100)}:${Math.round(b.z*100)}`;
const coord=x=>Math.round(x*100)/100;
const range=(a,b)=>Math.hypot(coord(a.x)-coord(b.x),coord(a.z)-coord(b.z));
const keys=new Set(['recipe','source','target','keep']);
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const okay=(text='')=>({ok:true,text});
const blocked=(code,text)=>({ok:false,code,text});
const signature=r=>JSON.stringify([r.id,r.output,r.qty,Object.entries(r.cost).sort()]);
const amount=(r,id)=>Object.hasOwn(r.output,id)?r.output[id]:0;
const used=r=>Object.values(r.output).reduce((n,c)=>n+c,0);
const batchShortfall=(need,stock,held,keep)=>need-(stock-held-keep);
export class SoloFabricator {
  constructor({buildings,readStock,spendStock,sparePower,stage,submerged=()=>false,showInputShortfall=()=>true,inventory,recipes,names={}}) {
    Object.assign(this,{buildings,readStock,spendStock,sparePower,stage,submerged,showInputShortfall,inventory,names});
    this.priority=43.2;
    this.recipes=Object.fromEntries(Object.entries(recipes).filter(([id,r])=>ALLOWED.has(id)&&!r.unique&&id===r.output&&int(r.qty,1,FABRICATOR.capacity)
      &&r.cost&&Object.entries(r.cost).length>0&&Object.entries(r.cost).every(([,n])=>int(n,1,24))));
    this.records=new Map();
    this.powerLeft=0;
  }
  label(id) {return this.names[id]?.name??id;}
  reset() {this.records.clear(); this.powerLeft=0;}
  placed(b) {
    if (b.kind!==FABRICATOR_KIND||this.records.has(b)) return false;
    this.records.set(b,{source:null,recipe:null,enabled:true,target:4,keep:1,progress:0,output:{},hold:null,status:null});
    return true;
  }
  removed(b) {this.records.delete(b);}
  removal(b) {
    const r=this.records.get(b);
    return r&&(used(r)>0||r.hold)?blocked('not_empty','Collect the output and cancel active work before deconstructing.') : okay();
  }
  findSource(b,r) {
    if (!r.source) return null;
    return this.sources(b).find(c=>anchor(c)===r.source)??null;
  }
  sources(b) {return this.buildings().filter(c=>c.kind==='field_crate'&&range(b,c)<=FABRICATOR.reach&&!this.submerged(c.x,c.z));}
  held(crate,item,excluding=null) {
    if (!crate) return 0;
    const id=anchor(crate);
    let total=0;
    for(const [b,r] of this.records) if (b!==excluding&&r.hold?.source===id) total+=r.hold.cost[item]??0;
    return total;
  }
  floor(crate,item) {
    const id=anchor(crate);
    let floor=0;
    for(const r of this.records.values()) if (r.source===id&&this.recipes[r.recipe]?.cost[item]) floor=Math.max(floor,r.keep);
    return floor;
  }
  operation(b,action,value=null) {
    const r=this.records.get(b);
    if (!r||!this.buildings().includes(b)||this.stage()<FABRICATOR.stage) return blocked('invalid','Fabricator unavailable.');
    if (action==='cancel') {
      r.progress=0; r.hold=null; r.enabled=false; r.status=null;
      return okay('Batch cancelled. Ingredients were released; fabrication is paused.');
    }
    if (action==='toggle') {r.enabled=!r.enabled; r.status=null; return okay(r.enabled?'Fabricator enabled.':'Fabricator paused.');}
    if (action==='take') {
      if (!ALLOWED.has(value)||!amount(r,value)) return blocked('empty','No output of that type.');
      const n=amount(r,value); const added=this.inventory.add(value,n);
      if (!added) return blocked('bag_full','There is no room for that item in your suit.');
      r.output[value]-=added;
      if (!r.output[value]) delete r.output[value];
      r.status=null;
      return {...okay(`Collected ${added} ${this.label(value)}.`),quantity:added};
    }
    if (!keys.has(action)) return blocked('invalid','That setting is not supported.');
    if (r.hold) return blocked('batch_active','Cancel the current batch before changing its settings.');
    if (action==='recipe'&&(typeof value!=='string'||!Object.hasOwn(this.recipes,value))) return blocked('invalid','That recipe cannot be automated.');
    if (action==='source'&&!this.sources(b).some(c=>anchor(c)===value)) return blocked('no_source','Choose an available crate within 12 m.');
    if (action==='target'&&!int(value,1,FABRICATOR.capacity)) return blocked('invalid','Invalid output target.');
    if (action==='keep'&&!int(value,0,8)) return blocked('invalid','Reserve must be between 0 and 8 units.');
    r[action]=value; r.status=null; return okay('Settings updated.');
  }
  stockDenial(b,r,crate,recipe) {
    for(const [item,n] of Object.entries(recipe.cost)) {
      if (batchShortfall(n,this.readStock(crate,item),this.held(crate,item,b),this.floor(crate,item))>0)
        return blocked('no_inputs',`Needs ${n} ${this.label(item)} above the crate reserve.`);
    }
    return null;
  }
  conditions(b,r) {
    if (this.stage()<FABRICATOR.stage) return blocked('locked','Unlocks at Clouds & Rain.');
    if (!r.enabled) return blocked('paused','Paused by player.');
    if (this.submerged(b.x,b.z)) return blocked('submerged','Water has reached the Fabricator.');
    const recipe=this.recipes[r.recipe];
    if (!recipe) return blocked('no_recipe','Choose a recipe.');
    const crate=this.findSource(b,r);
    if (!crate) return blocked('no_source','Choose a dry Field Crate within 12 m.');
    if (used(r)+recipe.qty>Math.min(FABRICATOR.capacity,r.target)) return blocked('output_target','Output target reached. Collect finished items to resume.');
    if (!r.hold) return this.stockDenial(b,r,crate,recipe);
    return null;
  }
  update(dt) {
    if (!Number.isFinite(dt)||dt<=0) return;
    let spare=this.sparePower();
    if (!Number.isFinite(spare)) spare=0;
    for (const [b,r] of this.records) {
      const reason=this.conditions(b,r);
      if (reason) {r.status=reason; continue;}
      if (spare+1e-7<FABRICATOR.kw) {r.status=blocked('no_power','Waiting for 4 kW of spare power.'); continue;}
      const recipe=this.recipes[r.recipe], crate=this.findSource(b,r);
      if (!r.hold) r.hold={source:r.source,cost:{...recipe.cost},signature:signature(recipe)};
      r.status=okay('Fabricating.'); spare-=FABRICATOR.kw;
      r.progress+=Math.min(dt,.25);
      if (r.progress+1e-9<FABRICATOR.cycle) continue;
      if (!this.spendStock(crate,r.hold.cost)) {
        r.hold=null; r.progress=0;
        r.status=blocked('no_inputs','Reserved ingredients are missing; batch restarted.');
        continue;
      }
      r.output[recipe.output]=amount(r,recipe.output)+recipe.qty;
      r.hold=null; r.progress=0;
    }
    this.powerLeft=Math.max(0,spare);
  }
  readyOutputCount(b) {
    const record=this.records.get(b);
    return record ? used(record) : null;
  }
  inspect(b) {
    const r=this.records.get(b);
    if (!r) return null;
    const crate=this.findSource(b,r), chosen=this.recipes[r.recipe];
    const status=this.conditions(b,r)??r.status??blocked('no_power','Waiting for 4 kW of spare power.');
    const showMissing=crate&&!r.hold&&status.code==='no_inputs'&&this.showInputShortfall();
    return {status:status.text,blockCode:status.code??null,recipe:r.recipe,source:r.source,progress:r.progress,enabled:r.enabled,target:r.target,keep:r.keep,
      reserved:!!r.hold,used:used(r),capacity:FABRICATOR.capacity,cycle:FABRICATOR.cycle,
      recipes:Object.entries(this.recipes).map(([id,r])=>({id,name:r.name})),
      sources:this.sources(b).map(c=>({id:anchor(c),name:`Field Crate · ${Math.round(range(b,c))} m · grid ${Math.round(c.x)}, ${Math.round(c.z)}`})),
      inputs:chosen?Object.entries(chosen.cost).map(([id,n])=>{
        const available=crate?this.readStock(crate,id):0;
        const held=crate?this.held(crate,id):0, floor=crate?this.floor(crate,id):r.keep;
        const missing=showMissing?Math.max(0,batchShortfall(n,available,held,floor)):0;
        return {name:this.label(id),perBatch:n,available,held,floor,missing};
      }):[],
      output:Object.entries(r.output).map(([id,n])=>({id,name:this.label(id),quantity:n}))};
  }
  serialize() {
    return {schema:1,structures:[...this.records].map(([b,r])=>({anchor:anchor(b),source:r.source,recipe:r.recipe,target:r.target,keep:r.keep,
      enabled:r.enabled,progress:r.progress,output:{...r.output},signature:r.hold?.signature??null}))};
  }
  restore(data) {
    this.reset();
    const current=new Map(this.buildings().filter(b=>b.kind===FABRICATOR_KIND).map(b=>[anchor(b),b]));
    const rows=data?.schema===1&&Array.isArray(data.structures)?data.structures:[];
    const mapped=[];
    for(const row of rows) {
      if (!row||!current.has(row.anchor)) continue;
      const b=current.get(row.anchor); current.delete(row.anchor); this.placed(b);
      const r=this.records.get(b);
      r.source=typeof row.source==='string'&&row.source.length<=70?row.source:null;
      r.recipe=typeof row.recipe==='string'&&Object.hasOwn(this.recipes,row.recipe)?row.recipe:null;
      r.target=int(row.target,1,FABRICATOR.capacity)?row.target:4;
      r.keep=int(row.keep,0,8)?row.keep:1;
      r.enabled=row.enabled!==false;
      for (const id of ALLOWED) {
        const n=row.output?.[id];
        if(int(n,1,FABRICATOR.capacity-used(r))) r.output[id]=n;
      }
      mapped.push([b,r,row]);
    }
    for(const b of current.values()) this.placed(b);
    for(const [b,r,row] of mapped) {
      const recipe=this.recipes[r.recipe], crate=this.findSource(b,r);
      if (!recipe||!crate||row.signature!==signature(recipe)||!Number.isFinite(row.progress)||row.progress<=0||used(r)+recipe.qty>FABRICATOR.capacity) continue;
      // Respect existing holds when reconstructing in original insertion order. A paused batch stays held.
      if (Object.entries(recipe.cost).some(([item,n])=>this.readStock(crate,item)-this.held(crate,item,b)<n)) continue;
      r.hold={source:r.source,cost:{...recipe.cost},signature:row.signature};
      r.progress=Math.min(row.progress,FABRICATOR.cycle-1e-6);
    }
  }
}
