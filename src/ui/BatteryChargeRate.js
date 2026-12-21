const rateLabel = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

export function batteryChargeRate(rate, localSolo) {
  if (!Number.isFinite(rate) || rate <= 0) return '';
  if (!localSolo) return 'Charging';
  const amount = rate < 0.1 ? '<0.1' : rateLabel.format(rate);
  return `Charging at ${amount}\u00a0kW`;
}
