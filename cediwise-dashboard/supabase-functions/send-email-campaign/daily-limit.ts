/** Emails allowed in a day, or null for no limit. Resend's free plan allows 100 emails a day. Override with the EMAIL_DAILY_LIMIT secret; 0 means no limit. */
export const DEFAULT_DAILY_LIMIT = 100;

export function dailyLimit(value: string | undefined): number | null {
  const limit = Number(value?.trim() || DEFAULT_DAILY_LIMIT);
  if (!Number.isInteger(limit) || limit < 0) return DEFAULT_DAILY_LIMIT;
  return limit === 0 ? null : limit;
}

/** Resend's day and Ghana's day both start at 00:00 UTC. */
export function startOfDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function nextMidnight(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

/** Why Resend refused an email with 429. Neither case sent anything, so the person stays pending. */
export function limitReached(status: number, body: string): "quota" | "speed" | null {
  if (status !== 429) return null;
  return /daily_quota_exceeded|monthly_quota_exceeded/.test(body) ? "quota" : "speed";
}
