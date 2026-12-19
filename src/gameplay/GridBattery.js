export const GRID_BATTERY = Object.freeze({capacity:300, maxTransfer:5, stage:1,
  cost:Object.freeze({silicate:3,magnesium:2,cobalt:2})});
const EPSILON = 1e-4;
const clamp = (value,low,high) => Math.max(low,Math.min(high,value));

/** Optional station-installed reserve. Power is in kW; energy is in kW·s. */
export class GridBattery {
  constructor() { this.reset(); }
  reset() { this.installed=false; this.energy=0; }

  lock(stage) {
    if (this.installed) return 'Grid Battery already installed';
    return Number.isInteger(stage) && stage>=GRID_BATTERY.stage ? '' : 'Unlocks at Blue Sky';
  }

  install(inventory,stage) {
    const reason=this.lock(stage);
    if (reason) return {ok:false,reason};
    this.installed=true;
    if (!inventory.exchange({debit:GRID_BATTERY.cost}).ok) {
      this.installed=false;
      return {ok:false,reason:'Not enough materials.'};
    }
    return {ok:true};
  }

  apply(raw,dt=0) {
    if (!this.installed) return raw;
    const step=Number.isFinite(dt) && dt>0 ? dt : 0;
    const {capacity,maxTransfer}=GRID_BATTERY;
    const spare=raw.produced-raw.consumed;
    let charging=0, discharging=0;
    if (spare>EPSILON && this.energy<capacity) {
      charging=Math.min(spare,maxTransfer,step ? (capacity-this.energy)/step : maxTransfer);
    } else if (spare<-EPSILON && this.energy>0) {
      discharging=Math.min(-spare,maxTransfer,step ? this.energy/step : maxTransfer);
    }
    if (step) this.energy=clamp(this.energy+(charging-discharging)*step,0,capacity);
    const available=raw.produced+discharging;
    return {...raw,produced:available,factor:raw.consumed<=EPSILON ? 1 : Math.min(1,available/raw.consumed),
      low:raw.consumed>EPSILON && available+EPSILON<raw.consumed,
      battery:{energy:this.energy,capacity,charging,discharging,generation:raw.produced}};
  }

  serialize() { return this.installed ? {schema:1,installed:true,energy:this.energy} : undefined; }
  restore(data) {
    this.reset();
    if (data?.schema!==1 || data.installed!==true) return;
    this.installed=true;
    this.energy=Number.isFinite(data.energy) ? clamp(data.energy,0,GRID_BATTERY.capacity) : 0;
  }
}

/** Charging commits first claim on core surplus; the remaining kW can run the local automation chain. */
export function powerAfterReserve(power) {
  return power.battery?.charging > 0 ? {...power,produced:Math.max(0,power.produced-power.battery.charging)} : power;
}
