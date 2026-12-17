export const AI_CONSENT_POLICY_VERSION = "2026-12-11-v1";
export const AI_MONTHLY_COST_CAP_USD = 0.10;

/** Per-person monthly provider-cost ceiling by plan (USD). */
const MONTHLY_COST_CAP_USD_BY_TIER = { free: 0.10, budget: 0.50, sme: 1.00 } as const;

export function monthlyCostCapUsd(tier: keyof typeof MONTHLY_COST_CAP_USD_BY_TIER): number {
  return MONTHLY_COST_CAP_USD_BY_TIER[tier];
}
export const AI_PRIVATE_DATA_RETENTION_DAYS = 90;
export const AI_PROVIDER_RELIABILITY_RETENTION_DAYS = 30;
export const PUSH_DAILY_CAP = 2;
export const PUSH_QUIET_HOURS_START = 21;
export const PUSH_QUIET_HOURS_END = 8;
export const PUSH_DEFAULT_TIME_ZONE = "Africa/Accra";

export function localCalendarDate(date: Date, timeZone = PUSH_DEFAULT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: isValidTimeZone(timeZone) ? timeZone : PUSH_DEFAULT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function isWithinPushQuietHours(
  date: Date,
  timeZone: string | null,
  startHour = PUSH_QUIET_HOURS_START,
  endHour = PUSH_QUIET_HOURS_END,
): boolean {
  const safeTimeZone = isValidTimeZone(timeZone) ? timeZone! : PUSH_DEFAULT_TIME_ZONE;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTimeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  return hour >= startHour || hour < endHour;
}

export function isValidTimeZone(value: string | null): boolean {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
