/**
 * ISO-8601 week label (e.g. 2026-W24) using UTC calendar dates.
 * Matches mobile `getISOWeekLabel` for Ghana (UTC+0).
 */
export function getISOWeekLabel(date: Date = new Date()): string {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const isoYear = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(
    ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

/**
 * The week a batch of reminders is for. The job runs on Sunday, but its messages are
 * for the Monday and Thursday that follow, and the app looks them up by that week.
 */
export function reminderWeekLabel(now: Date = new Date()): string {
  const day = new Date(now);
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
  return getISOWeekLabel(day);
}
