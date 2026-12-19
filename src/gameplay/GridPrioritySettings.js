// Opt-in solo grid priorities. Settings address machine kinds, never saved building IDs.
export const TIERS=Object.freeze(['essential','normal','deferred']);
export const TIER_LABELS=Object.freeze({essential:'Essential',normal:'Normal',deferred:'Deferred'});
const tiers=new Set(TIERS);
const defaults=Object.freeze({oxygen_outpost:'essential'});
export const defaultTier=kind=>Object.hasOwn(defaults,kind)?defaults[kind]:'normal';

export class GridPrioritySettings {
  constructor(allowedKinds=[]) {this.kinds=new Set(allowedKinds);this.reset();}
  reset() {this.enabled=false;this.overrides=new Map();}
  tierFor(kind) {return this.overrides.get(kind)??defaultTier(kind);}
  setEnabled(value) {if(typeof value!=='boolean')return false;this.enabled=value;return true;}
  setTier(kind,tier) {
    if(!this.kinds.has(kind)||!tiers.has(tier))return false;
    if(tier===defaultTier(kind))this.overrides.delete(kind);else this.overrides.set(kind,tier);
    return true;
  }
  serialize() {
    if(!this.enabled&&!this.overrides.size)return undefined;
    return {schema:1,enabled:this.enabled,overrides:Object.fromEntries([...this.overrides].sort(([a],[b])=>a<b?-1:a>b?1:0))};
  }
  restore(value) {
    this.reset();
    if(value?.schema!==1)return;
    this.enabled=value.enabled===true;
    if(value.overrides&&typeof value.overrides==='object'&&!Array.isArray(value.overrides))
      for(const [kind,tier] of Object.entries(value.overrides))this.setTier(kind,tier);
  }
}
