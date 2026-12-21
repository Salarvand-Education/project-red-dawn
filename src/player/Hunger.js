export const HUNGER_MODES = Object.freeze({
  off:Object.freeze({label:'Off (default)',rate:0,damage:0}),
  relaxed:Object.freeze({label:'Relaxed',rate:.07,damage:1.4}),
  standard:Object.freeze({label:'Standard',rate:.14,damage:2.5}),
});
export const RATION_FOOD = 35;
export const LOW_FOOD = 22;
export const POD_FOOD_RECOVERY_LIMIT = 30;
const RECOVERY_RATE = 2;
const clamp = n => Math.min(100,Math.max(0,n));
const known = name => typeof name==='string' && Object.hasOwn(HUNGER_MODES,name);

export class Hunger {
  constructor() { this.reset(); }
  reset() { this.mode='off'; this.food=100; this.optedIn=false; }
  get active() { return this.mode!=='off'; }

  setMode(mode) {
    if (!known(mode)) return false;
    this.mode=mode;
    this.optedIn ||= this.active;
    return true;
  }

  /** Returns health damage, not a rate. The pod is an emergency foothold, not a free full meal. */
  tick(dt,inPod) {
    if (!this.active || !Number.isFinite(dt) || dt<=0) return 0;
    if (inPod) {
      if (this.food<POD_FOOD_RECOVERY_LIMIT) this.food=Math.min(POD_FOOD_RECOVERY_LIMIT,this.food+RECOVERY_RATE*dt);
      return 0;
    }
    const rule=HUNGER_MODES[this.mode];
    const fedTime=this.food/rule.rate;
    this.food=clamp(this.food-rule.rate*dt);
    return Math.max(0,dt-fedTime)*rule.damage;
  }

  eat() {
    if (!this.active || this.food>=100) return false;
    this.food=clamp(this.food+RATION_FOOD);
    return true;
  }

  revive() { if (this.active) this.food=Math.max(60,this.food); }
  snapshot() { return this.active ? {mode:this.mode,food:this.food,low:this.food<=LOW_FOOD} : undefined; }
  serialize() { return this.optedIn ? {schema:1,mode:this.mode,food:this.food} : undefined; }

  restore(data) {
    this.reset();
    if (data?.schema!==1 || !known(data.mode) || !Number.isFinite(data.food)) return;
    this.mode=data.mode;
    this.optedIn=true;
    this.food=clamp(data.food);
  }
}
