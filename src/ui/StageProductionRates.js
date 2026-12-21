const LABELS = {
  pressure: ['Pressure', 'nPa/s'], heat: ['Heat', 'pK/s'], oxygen: ['Oxygen', 'ppq/s'],
  water: ['Water', 'water/s'], biomass: ['Biomass', 'g/s'],
};
const rateFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });

/** Only show actual current stage gains, not the raw nameplate output of machines. */
export function describeStageProduction(phase) {
  const gains = [];
  for (const key of Object.keys(phase.thresholds ?? {})) {
    const rate = phase.rates?.[key];
    if (!Object.hasOwn(LABELS, key) || !Number.isFinite(rate) || rate <= 0) continue;
    const [name, unit] = LABELS[key];
    gains.push(`${name} ${rate < .001 ? 'less than 0.001' : `+${rateFormat.format(rate)}`} ${unit}`);
  }
  return gains.length ? `Producing now: ${gains.join(' · ')}` : '';
}
