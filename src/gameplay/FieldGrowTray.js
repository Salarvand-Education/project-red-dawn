const CYCLE = 45; // Full-power active seconds per ration.
const MAX_OUTPUT = 3;
export { CYCLE as GROW_TRAY_CYCLE_SECONDS, MAX_OUTPUT as GROW_TRAY_CAPACITY };
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));

/** One optional expedition grow tray, managed at a station. No change to survival drain. */
export class FieldGrowTray {
  constructor() { this.reset(); }

  reset() {
    Object.assign(this,{kitClaimed:false,planted:false,progress:0,rations:0});
  }

  claim(inventory) {
    if (this.kitClaimed) return {ok:false,reason:'kit_claimed'};
    this.kitClaimed = true;
    const out = inventory.exchange({credit:{sprout_seed:1,field_ration:1}});
    if (!out.ok) this.kitClaimed = false;
    return out;
  }

  plant(inventory) {
    if (!this.kitClaimed || this.planted) return {ok:false,reason:'plant_unavailable'};
    this.planted = true;
    const out = inventory.exchange({debit:{sprout_seed:1}});
    if (!out.ok) this.planted = false;
    return out;
  }

  harvest(inventory) {
    if (!this.rations) return {ok:false,reason:'nothing_to_harvest'};
    this.rations--;
    const out = inventory.exchange({credit:{field_ration:1}});
    if (!out.ok) this.rations++;
    return out;
  }

  update(dt,{factor,stationPresent}) {
    if (!this.planted || this.rations >= MAX_OUTPUT || !stationPresent || !Number.isFinite(dt) || dt <= 0 || !Number.isFinite(factor) || factor <= 0) return;
    this.progress += dt * clamp(factor,0,1);
    const ready = Math.min(MAX_OUTPUT-this.rations,Math.floor((this.progress+1e-8)/CYCLE));
    this.rations += ready;
    this.progress = this.rations === MAX_OUTPUT ? 0 : Math.max(0,this.progress-ready*CYCLE);
  }

  snapshot({factor,stationPresent}) {
    return {kitClaimed:this.kitClaimed,planted:this.planted,rations:this.rations,capacity:MAX_OUTPUT,
      percent:Math.min(99,Math.floor(this.progress/CYCLE*100)),
      power:stationPresent && Number.isFinite(factor) ? Math.round(clamp(factor,0,1)*100) : 0};
  }

  serialize() {
    if (!this.kitClaimed) return undefined;
    return {schema:1,kitClaimed:true,planted:this.planted,rations:this.rations,progress:this.progress};
  }

  restore(data) {
    this.reset();
    if (data?.schema !== 1 || data.kitClaimed !== true) return;
    this.kitClaimed = true;
    this.planted = data.planted === true;
    if (!this.planted) return;
    if (Number.isInteger(data.rations) && data.rations >= 0 && data.rations <= MAX_OUTPUT) this.rations = data.rations;
    if (this.rations < MAX_OUTPUT && Number.isFinite(data.progress) && data.progress >= 0 && data.progress < CYCLE) this.progress = data.progress;
  }
}
