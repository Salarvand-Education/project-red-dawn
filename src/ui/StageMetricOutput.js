// Use delivered rates from the current HUD snapshot, not installed machines or nominal power.
export function stalledStageMetrics(phase) {
  if (!phase.nextStage || phase.inactive) return [];
  return Object.entries(phase.thresholds ?? {}).filter(([id, target]) =>
    Number.isFinite(phase.values?.[id]) && phase.values[id] < target && phase.rates?.[id] === 0
  ).map(([id]) => id);
}
