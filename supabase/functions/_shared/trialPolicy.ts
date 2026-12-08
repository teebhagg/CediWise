/**
 * New-trial length policy.
 *
 * Eligible new subscribers get a 30-day trial through 19 December 2026 and a
 * 15-day trial from 20 December 2026. Ghana time is UTC+0 all year, so the
 * cutover is 2026-12-20T00:00:00Z. Keep in sync with
 * cediwise-mobile-app/utils/tierGate.ts (getTrialDays) and the public copy.
 */
export const TRIAL_POLICY_CUTOVER_MS = Date.UTC(2026, 11, 20);
export const TRIAL_DAYS_BEFORE_CUTOVER = 30;
export const TRIAL_DAYS_FROM_CUTOVER = 15;

const DAY_MS = 24 * 60 * 60 * 1000;

export function trialDaysAt(nowMs: number): number {
  return nowMs < TRIAL_POLICY_CUTOVER_MS ? TRIAL_DAYS_BEFORE_CUTOVER : TRIAL_DAYS_FROM_CUTOVER;
}

export function trialEndsAtIso(nowMs: number): string {
  return new Date(nowMs + trialDaysAt(nowMs) * DAY_MS).toISOString();
}
