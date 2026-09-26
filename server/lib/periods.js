// Fixed-length periods for teams that don't run sprints (kanban). Work is
// bucketed by the date it finished, into back-to-back periods of the team's
// cadence (sprint_cadence_days, default 14).
//
// Periods are anchored to a fixed Monday so the same date always lands in the
// same period: re-syncing never reshuffles tickets between periods, and the
// period name doubles as the sprint merge key.

import { DAY_MS, toYmd } from './dates.js';

export const PERIOD_EPOCH = Date.UTC(2024, 0, 1); // Monday 2024-01-01

// date: Date | ISO string. Returns { name, startDate, endDate } (dates as
// 'YYYY-MM-DD', end inclusive) for the period containing it.
export function periodFor(date, cadenceDays = 14) {
  const days = Math.max(1, Math.floor(cadenceDays));
  const t = new Date(date).getTime();
  const dayIndex = Math.floor((t - PERIOD_EPOCH) / DAY_MS);
  const startIndex = Math.floor(dayIndex / days) * days;
  const start = PERIOD_EPOCH + startIndex * DAY_MS;
  const end = start + (days - 1) * DAY_MS;
  const startDate = toYmd(start);
  const endDate = toYmd(end);
  return { name: `${startDate} – ${endDate}`, startDate, endDate };
}
