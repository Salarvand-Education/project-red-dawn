/** Read the existing reserved batch snapshot without changing its timing or reservation. */
export function fabricatorBatchMeter({ reserved, cycle, progress }) {
  if (!reserved || !Number.isFinite(cycle) || cycle <= 0 || !Number.isFinite(progress) || progress < 0 || progress >= cycle) return null;
  return { max: cycle, value: progress, description: `${Math.floor(progress)} of ${cycle} powered seconds` };
}
