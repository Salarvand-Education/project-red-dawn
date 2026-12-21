/** Limit the advertised transfer to unreserved stock and available suit space. */
export function automationTakeFit(stored, held, room) {
  const free = Math.max(0, stored - held);
  const quantity = Number.isFinite(room) ? Math.min(free, Math.max(0, Math.floor(room))) : free;
  return { free, quantity, full: free > 0 && quantity === 0 };
}
