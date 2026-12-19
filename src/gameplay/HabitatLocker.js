import { ITEMS } from '../player/Inventory.js';

export const LOCKER_CAPACITY = 24;
const known = id => typeof id === 'string' && Object.hasOwn(ITEMS,id);
const positive = qty => Number.isSafeInteger(qty) && qty > 0;
const units = items => Object.values(items).reduce((total,qty) => total+qty,0);

export function restoreLocker(items) {
  if (!items || typeof items !== 'object' || Array.isArray(items)) return undefined;
  const result={};
  let remaining=LOCKER_CAPACITY;
  for (const id of Object.keys(ITEMS)) {
    if (remaining===0) break;
    if (!Object.hasOwn(items,id) || !positive(items[id])) continue;
    result[id]=Math.min(remaining,items[id]);
    remaining-=result[id];
  }
  return result;
}

export function inspectLocker(items) {
  return { items:{...items}, used:units(items), capacity:LOCKER_CAPACITY };
}

export function transferLocker(room, inventory, direction, id, qty) {
  if (!room?.locker || !known(id) || !positive(qty) || !['deposit','withdraw'].includes(direction)) {
    return {ok:false,reason:'Invalid locker transfer.'};
  }
  const previous=room.locker;
  const deposit=direction==='deposit';
  if (deposit && qty>LOCKER_CAPACITY-units(previous)) return {ok:false,reason:'Locker is full.'};
  const have=previous[id] ?? 0;
  if (!deposit && qty>have) return {ok:false,reason:'Not enough items in the locker.'};
  const next={...previous};
  const stock=have+(deposit?qty:-qty);
  if (stock) next[id]=stock;
  else delete next[id];
  // The inventory's own exchange validates both sides before emitting. Listeners
  // observing a successful transfer must see the new locker balance too.
  room.locker=next;
  const change=inventory.exchange({[deposit?'debit':'credit']:{[id]:qty}});
  if (change.ok) return change;
  room.locker=previous;
  return {ok:false,reason:deposit?'Not enough items in the suit.':'Make room in your suit for these items.'};
}
