/** Accounting for a deterministic expedition replay, not a human playtest. */
const ACTIVE = new Set(['plan', 'build', 'mine', 'site-action', 'goal-travel']);
const OTHER = new Set(['recovery', 'retry', 'passive', 'unclassified']);

export function summarizeReplay(segments, { minimumActiveHours = 3, maximumActiveHours = 5 } = {}) {
  const totals = Object.fromEntries([...ACTIVE, ...OTHER].map(key => [key, 0]));
  const perPhase = new Map();
  const completedMilestones = new Set();
  const branches = new Map();
  let elapsedSeconds = 0;
  let pureIdle = 0;
  let largestEmptyStretch = 0;
  let sinceCheckpoint = 0;
  let longestMilestoneGap = 0;
  const bins = [];
  for (const given of segments) {
    const { seconds, phase, evidence, branch, milestone } = given;
    let { category } = given;
    if (!Number.isFinite(seconds) || seconds < 0 || !Number.isInteger(phase) || phase < 0) throw new TypeError('invalid segment');
    if (!ACTIVE.has(category) && !OTHER.has(category)) throw new TypeError(`unknown category ${category}`);
    // If there is no causal change or a declared destination for activity,
    // classify the interval as unproven rather than padding the active tally.
    // The producer has to verify the evidence against game state.
    if (ACTIVE.has(category) && (!evidence || typeof evidence !== 'string')) category = 'unclassified';
    if (!perPhase.has(phase)) perPhase.set(phase, Object.fromEntries(Object.keys(totals).map(key => [key, 0])));
    perPhase.get(phase)[category] += seconds;
    totals[category] += seconds;
    elapsedSeconds += seconds;
    sinceCheckpoint += seconds;
    pureIdle = category === 'passive' ? pureIdle + seconds : 0;
    largestEmptyStretch = Math.max(largestEmptyStretch, pureIdle);
    if (branch && evidence) branches.set(phase, new Set([...(branches.get(phase) ?? []), branch]));
    if (milestone && !completedMilestones.has(milestone) && evidence) {
      longestMilestoneGap = Math.max(longestMilestoneGap, sinceCheckpoint);
      completedMilestones.add(milestone);
      bins.push({ phase, milestone, atSeconds: elapsedSeconds });
      sinceCheckpoint = 0;
    }
  }
  longestMilestoneGap = Math.max(longestMilestoneGap, sinceCheckpoint);
  const activeSeconds = [...ACTIVE].reduce((sum, key) => sum + totals[key], 0);
  return {
    elapsedSeconds, activeSeconds, idleFraction: elapsedSeconds ? totals.passive / elapsedSeconds : 0,
    largestEmptyStretch, longestMilestoneGap, breakdownSeconds: totals, perPhase: Object.fromEntries(perPhase),
    branches: Object.fromEntries([...branches].map(([phase, list]) => [phase, [...list]])),
    milestones: bins, activeInTarget: activeSeconds >= minimumActiveHours * 3600 && activeSeconds <= maximumActiveHours * 3600,
  };
}
