/**
 * Tier gating helpers.
 * Determines what features a user can access based on their tier + trial status.
 */

export type UserTier = "free" | "budget" | "sme";

export function isTierLoadingForCurrentUser(input: {
  authLoading: boolean;
  requestLoading: boolean;
  currentUserId: string | null;
  resolvedUserId: string | null | undefined;
}): boolean {
  return (
    input.authLoading ||
    input.requestLoading ||
    input.currentUserId !== input.resolvedUserId
  );
}

export function shouldRedirectToBudgetForRestrictedUser(input: {
  hasUser: boolean;
  isLoading: boolean;
  canAccessBudget: boolean;
}): boolean {
  return input.hasUser && !input.isLoading && !input.canAccessBudget;
}

export interface TierInfo {
  tier: UserTier;
  effectiveTier: UserTier; // tier after considering trial
  isOnTrial: boolean;
  trialEndsAt: string | null;
  canAccessBudget: boolean;
  canExportExpenses: boolean;
  /** AI chat is available on all tiers; daily limits vary by effective tier. */
  canAccessAIChat: boolean;
  canAccessSME: boolean;
  pendingTier: UserTier | null;
  pendingTierStartDate: string | null;
  cancelAtPeriodEnd: boolean;
  /** Raw DB status (e.g. grace_period, pending_payment) */
  subscriptionStatus: string | null;
  isInGracePeriod: boolean;
  gracePeriodEnd: string | null;
  /** Paid renewal cadence from DB (subscriptions.billing_cycle). */
  billingCycle?: "monthly" | "quarterly" | "yearly" | null;
  /** Deferred cadence switch (subscriptions.pending_billing_cycle). */
  pendingBillingCycle?: "monthly" | "quarterly" | "yearly" | null;
}

/**
 * Universal date parser for mobile (React Native/Hermes).
 * Postgres date strings use ' ' between day/time; Hermes requires 'T'.
 */
const parseDate = (dateStr: string | null): Date | null => {
  if (!dateStr) return null;
  const sanitized = dateStr.includes(' ') ? dateStr.replace(' ', 'T') : dateStr;
  const d = new Date(sanitized);
  return isNaN(d.getTime()) ? null : d;
};

/**
 * Compute effective tier considering trial status.
 * During trial, user gets full SME access regardless of stored tier.
 */
export function getTierInfo(
  tier: UserTier,
  trialEndsAt: string | null,
  pendingTier?: UserTier | null,
  pendingTierStartDate?: string | null,
  cancelAtPeriodEnd?: boolean,
  subscriptionStatus?: string | null,
  gracePeriodEnd?: string | null
): TierInfo {
  const now = new Date();
  const trialExpiry = parseDate(trialEndsAt);
  const isOnTrial = trialExpiry !== null && trialExpiry > now;
  const status = subscriptionStatus ?? null;
  const graceExpiry = parseDate(gracePeriodEnd ?? null);
  const inGrace = status === "grace_period" && graceExpiry !== null && graceExpiry > now;

  // Only verified active access (or an unexpired grace window) can unlock a paid tier.
  // A pending provider subscription is not proof that its first charge succeeded.
  const hasPaidAccess = status === null || status === "active" || inGrace;
  const effectiveTier: UserTier = isOnTrial ? "sme" : hasPaidAccess ? tier : "free";

  return {
    tier,
    effectiveTier,
    isOnTrial,
    trialEndsAt,
    canAccessBudget: effectiveTier !== "free",
    canExportExpenses: effectiveTier === "budget" || effectiveTier === "sme",
    canAccessAIChat: true,
    canAccessSME: effectiveTier === "sme",
    pendingTier: pendingTier ?? null,
    pendingTierStartDate: pendingTierStartDate ?? null,
    cancelAtPeriodEnd: cancelAtPeriodEnd ?? false,
    subscriptionStatus: status,
    isInGracePeriod: inGrace,
    gracePeriodEnd: gracePeriodEnd ?? null,
  };
}

/** Trial policy cutover: 2026-12-20T00:00:00Z (Ghana is UTC+0). Keep in sync with supabase/functions/_shared/trialPolicy.ts. */
const TRIAL_POLICY_CUTOVER_MS = Date.UTC(2026, 11, 20);

/**
 * New trial duration shown in trial-related UI: 30 days through 19 December 2026,
 * 15 days from 20 December 2026. The server issues the actual trial end dates.
 */
export function getTrialDays(nowMs: number = Date.now()): number {
  return nowMs < TRIAL_POLICY_CUTOVER_MS ? 30 : 15;
}
