const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Whole days left in a trial, never negative; null when no valid end date exists. */
export function trialDaysLeft(trialEndsAt: string | null, nowMs: number = Date.now()): number | null {
  if (!trialEndsAt) return null;
  const endMs = Date.parse(trialEndsAt);
  if (!Number.isFinite(endMs)) return null;
  return Math.max(0, Math.ceil((endMs - nowMs) / MS_PER_DAY));
}
