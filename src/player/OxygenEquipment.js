// Oxygen quantities remain absolute. Tank fitting adds reserve space, not oxygen.
const TANKS = Object.freeze([
  Object.freeze({ tier:0, name:'Standard Suit', extra:0, stage:0, cost:Object.freeze({}) }),
  Object.freeze({ tier:1, name:'Oxygen Tank Mk I', extra:40, stage:0, cost:Object.freeze({ iron:2, titanium:1, cobalt:2 }) }),
  Object.freeze({ tier:2, name:'Oxygen Tank Mk II', extra:90, stage:1, cost:Object.freeze({ silicate:2, magnesium:2, cobalt:2 }) }),
]);

export const OXYGEN_TANKS = Object.freeze(TANKS.slice(1));

export function tankTier(value) {
  return Number.isInteger(value) && value >= 0 && value < TANKS.length ? value : 0;
}

export function tankCapacity(base, tier) {
  return base + TANKS[tankTier(tier)].extra;
}

export function oxygenRefillUnits(capacity, percent) {
  return capacity * percent / 100;
}

export function tankLock(target, current, stage) {
  const tier = tankTier(target);
  if (tier === 0) return 'Unknown tank upgrade';
  const fitted = tankTier(current);
  if (fitted === tier) return 'Already fitted';
  if (fitted > tier) return 'A higher-tier tank is fitted';
  if (tier !== fitted+1) return `Fit ${TANKS[tier-1].name} first`;
  if (!Number.isInteger(stage) || stage < TANKS[tier].stage) return 'Unlocks at Blue Sky';
  return '';
}

export function fitOxygenTank(inventory, suit, target, stage) {
  const lock = tankLock(target, suit.oxygenTankTier, stage);
  if (lock) return {ok:false,reason:lock};
  if (!inventory.pay(TANKS[target].cost)) return {ok:false,reason:'Not enough materials.'};
  suit.oxygenTankTier = target;
  return {ok:true};
}
