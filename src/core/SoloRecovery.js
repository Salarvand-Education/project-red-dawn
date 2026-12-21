/** Additive second solo checkpoint. Does not change the primary key or settings. */
export const PRIMARY_SOLO_KEY = 'project-red-dawn:save:v1';
export const RECOVERY_SOLO_KEY = 'project-red-dawn:recovery:v1';
const COMPATIBLE = new Set([2, 3, 4]);
export function decodeRecovery(raw, accepted) {
  try {
    const data = JSON.parse(raw);
    return data && COMPATIBLE.has(data.version) && (data.mode === undefined || data.mode === 'solo') && accepted(data) ? data : null;
  } catch { return null; }
}

export function createSoloRecovery(getStorage) {
  const read = storage => ({ primary:storage.getItem(PRIMARY_SOLO_KEY), recovery:storage.getItem(RECOVERY_SOLO_KEY) });
  function snapshot() { try { return { ok:true, ...read(getStorage()) }; } catch { return { ok:false, reason:'storage' }; } }
  function archiveBeforeNew(expected, replaceExisting = false) {
    if (!expected?.ok) return { ok:false, reason:'stale' };
    try {
      const storage = getStorage(), current = read(storage);
      if (current.primary !== expected.primary || current.recovery !== expected.recovery) return { ok:false, reason:'stale' };
      if (current.primary === null || current.primary === current.recovery) return { ok:true, archived:current.primary !== null };
      if (current.recovery !== null && !replaceExisting) return { ok:false, reason:'occupied' };
      // Copy only. The existing game retains control over when the main slot is next saved.
      storage.setItem(RECOVERY_SOLO_KEY, current.primary);
      if (storage.getItem(RECOVERY_SOLO_KEY) !== current.primary) return { ok:false, reason:'storage' };
      return { ok:true, archived:true };
    } catch { return { ok:false, reason:'storage' }; }
  }
  function open(accepted) {
    const first = snapshot();
    const initial = first.ok && decodeRecovery(first.recovery, accepted);
    if (!initial) return null;
    let cursor = first.recovery;
    return {
      initial,
      loadRevision() {
        const latest = snapshot();
        return latest.ok && decodeRecovery(latest.recovery, accepted) ? latest.recovery : null;
      },
      loadLatest(expectedRevision) {
        const latest = snapshot();
        if (expectedRevision !== undefined && (!latest.ok || latest.recovery !== expectedRevision)) return null;
        const data = latest.ok && decodeRecovery(latest.recovery, accepted);
        if (!data) return null;
        cursor = latest.recovery;
        return data;
      },
      inspect() {
        const latest = snapshot();
        if (!latest.ok) return { state:'unreadable', checkpoint:null };
        const checkpoint = decodeRecovery(latest.recovery, accepted);
        if (!checkpoint) return { state:'unavailable', checkpoint:null };
        return { state:latest.recovery === cursor ? 'current' : 'changed', checkpoint };
      },
      hasValid() {
        const latest = snapshot();
        return Boolean(latest.ok && decodeRecovery(latest.recovery, accepted));
      },
      write(raw) {
        if (!decodeRecovery(raw, accepted)) return { ok:false, reason:'invalid' };
        try {
          const storage = getStorage();
          if (storage.getItem(RECOVERY_SOLO_KEY) !== cursor) return { ok:false, reason:'stale' };
          storage.setItem(RECOVERY_SOLO_KEY, raw);
          if (storage.getItem(RECOVERY_SOLO_KEY) !== raw) return { ok:false, reason:'storage' };
          cursor = raw;
          return { ok:true };
        } catch { return { ok:false, reason:'storage' }; }
      },
    };
  }
  return { snapshot, archiveBeforeNew, open };
}
