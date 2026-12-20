function durationLabel(seconds) {
  if (seconds < 1) return 'less than 1 s';
  if (seconds > 600) return 'more than 10 min';
  const duration = Math.round(seconds);
  const minutes = Math.floor(duration / 60);
  const remainder = duration % 60;
  return [minutes ? `${minutes} min` : '', remainder ? `${remainder} s` : ''].filter(Boolean).join(' ');
}

/** Read-only display of the core reserve snapshot. Energy is kW·s; flow is kW. */
export function batteryReserveSummary(battery) {
  if (!battery) return null;
  const { energy, capacity, charging, discharging } = battery;
  if (!Number.isFinite(energy) || !Number.isFinite(capacity) || capacity <= 0 || energy < 0 || energy > capacity) return null;
  const percent = Math.round(100 * energy / capacity);
  if (Number.isFinite(discharging) && discharging > 0 && energy > 0) {
    return { percent, detail: `Discharging. Estimated time to empty: ${durationLabel(energy / discharging)} at the current draw.` };
  }
  if (Number.isFinite(charging) && charging > 0 && energy < capacity) {
    return { percent, detail: `Charging. Estimated time to full: ${durationLabel((capacity - energy) / charging)} at the current rate.` };
  }
  const detail = energy === 0 ? 'Empty. Surplus power will recharge it.'
    : energy === capacity ? 'Full. Ready to support the grid during a shortage.'
      : 'On standby. The battery is not charging or discharging.';
  return { percent, detail };
}
