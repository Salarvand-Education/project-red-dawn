/** Describe the amount collect can actually move, without changing the transaction. */
export function fabricatorCollectControl(quantity, name, room) {
  if (!Number.isFinite(room)) return { label: 'Collect', accessible: null, disabled: false };
  const fit = Math.min(quantity, Math.max(0, Math.floor(room)));
  return fit > 0
    ? { label: `Collect ${fit}`, accessible: `Collect ${fit}: ${name}`, disabled: false }
    : { label: 'Suit stack full', accessible: `Suit stack full for ${name}`, disabled: true };
}
