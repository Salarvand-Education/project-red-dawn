const detail = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

// Keep a real shortfall distinct from full supply when the ordinary HUD rounds to 100%.
export function almostFullGridReading({ low, factor, produced, consumed }) {
  if (!low || factor >= 1 || Math.round(factor * 100) !== 100) return null;
  const available = detail.format(produced), demand = detail.format(consumed);
  return { available, demand, sameRoundedValue: available === demand };
}
