const ACTIVITIES = ['orientation', 'mining', 'building', 'travel', 'recovery', 'fieldwork', 'expedition', 'commissionWait', 'waiting'];
const waitActivities = new Set(['commissionWait', 'waiting']);
const empty = () => Object.fromEntries(ACTIVITIES.map(activity => [activity, 0]));

// Both kinds of waiting keep the same inactive streak alive. The route-wide
// streak crosses a stage boundary; the phase streak is clipped to its phase.
export function createPacingActivity() {
  const total = empty();
  let phase = empty();
  let currentWait = 0;
  let longestWait = 0;
  let currentPhaseWait = 0;
  let longestPhaseWait = 0;
  return {
    record(activity, seconds) {
      if (!Object.hasOwn(total, activity)) throw new Error(`Unknown pacing activity: ${activity}`);
      if (!Number.isFinite(seconds) || seconds < 0) throw new Error(`Invalid pacing duration: ${seconds}`);
      if (seconds === 0) return;
      total[activity] += seconds;
      phase[activity] += seconds;
      if (waitActivities.has(activity)) {
        currentWait += seconds;
        currentPhaseWait += seconds;
        longestWait = Math.max(longestWait, currentWait);
        longestPhaseWait = Math.max(longestPhaseWait, currentPhaseWait);
      } else {
        currentWait = 0;
        currentPhaseWait = 0;
      }
    },
    finishPhase() {
      const snapshot = { byActivity: phase, longestInactive: longestPhaseWait };
      phase = empty();
      currentPhaseWait = 0;
      longestPhaseWait = 0;
      return snapshot;
    },
    summary() {
      return { byActivity: { ...total }, longestInactive: longestWait };
    },
  };
}

export function nonWaitSeconds(byActivity) {
  // Summing only non-wait categories avoids treating timer reconciliation error
  // as time spent actively playing.
  return ACTIVITIES.reduce((seconds, activity) => seconds + (waitActivities.has(activity) ? 0 : byActivity[activity]), 0);
}
