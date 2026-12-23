import { getTierInfo, type TierInfo, type UserTier } from "./tierGate";

export const SUBSCRIPTION_TIER_CACHE_VERSION = 1;
export const MAX_OFFLINE_TIER_CACHE_AGE_MS = 24 * 60 * 60 * 1000;

export type CachedSubscriptionTier = {
  version: typeof SUBSCRIPTION_TIER_CACHE_VERSION;
  userId: string;
  tierInfo: TierInfo;
  currentPeriodEnd: string | null;
  cachedAt: string;
};

const USER_TIERS = new Set<UserTier>(["free", "budget", "sme"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isTierInfo(value: unknown): value is TierInfo {
  if (!isRecord(value)) return false;
  return (
    USER_TIERS.has(value.tier as UserTier) &&
    USER_TIERS.has(value.effectiveTier as UserTier) &&
    typeof value.isOnTrial === "boolean" &&
    isNullableString(value.trialEndsAt) &&
    typeof value.canAccessBudget === "boolean" &&
    typeof value.canAccessAIChat === "boolean" &&
    typeof value.canAccessSME === "boolean" &&
    isNullableString(value.pendingTier) &&
    (value.pendingTier === null || USER_TIERS.has(value.pendingTier as UserTier)) &&
    isNullableString(value.pendingTierStartDate) &&
    typeof value.cancelAtPeriodEnd === "boolean" &&
    isNullableString(value.subscriptionStatus) &&
    typeof value.isInGracePeriod === "boolean" &&
    isNullableString(value.gracePeriodEnd) &&
    (value.billingCycle === undefined || value.billingCycle === null || value.billingCycle === "monthly" || value.billingCycle === "quarterly" || value.billingCycle === "yearly") &&
    (value.pendingBillingCycle === undefined || value.pendingBillingCycle === null || value.pendingBillingCycle === "monthly" || value.pendingBillingCycle === "quarterly" || value.pendingBillingCycle === "yearly")
  );
}

export function parseCachedSubscriptionTier(value: unknown): CachedSubscriptionTier | null {
  if (
    !isRecord(value) ||
    value.version !== SUBSCRIPTION_TIER_CACHE_VERSION ||
    typeof value.userId !== "string" ||
    value.userId.length === 0 ||
    !isTierInfo(value.tierInfo) ||
    !isNullableString(value.currentPeriodEnd) ||
    typeof value.cachedAt !== "string" ||
    !Number.isFinite(Date.parse(value.cachedAt))
  ) {
    return null;
  }

  const tierInfo = value.tierInfo as TierInfo;
  return {
    ...(value as unknown as CachedSubscriptionTier),
    tierInfo: {
      ...tierInfo,
      canExportExpenses: tierInfo.effectiveTier === "budget" || tierInfo.effectiveTier === "sme",
    },
  };
}

function parseDate(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value.includes(" ") ? value.replace(" ", "T") : value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Return a recent last-confirmed tier only while a known entitlement window remains open. */
export function getUsableOfflineTier(
  cached: CachedSubscriptionTier,
  userId: string,
  nowMs = Date.now(),
): TierInfo | null {
  const cachedAt = Date.parse(cached.cachedAt);
  if (
    cached.version !== SUBSCRIPTION_TIER_CACHE_VERSION ||
    cached.userId !== userId ||
    !Number.isFinite(cachedAt) ||
    cachedAt > nowMs ||
    nowMs - cachedAt > MAX_OFFLINE_TIER_CACHE_AGE_MS
  ) {
    return null;
  }

  let info = cached.tierInfo;
  const trialEnd = parseDate(info.trialEndsAt);
  const trialIsActive = trialEnd !== null && trialEnd > nowMs;
  const pendingStart = parseDate(info.pendingTierStartDate);
  if (
    info.pendingTier &&
    pendingStart !== null &&
    pendingStart <= nowMs &&
    !trialIsActive
  ) {
    info = {
      ...getTierInfo(
        info.pendingTier,
        info.trialEndsAt,
        null,
        null,
        false,
        info.pendingTier === "free" ? "expired" : "active",
        null,
      ),
      billingCycle: info.billingCycle ?? "monthly",
      pendingBillingCycle: info.pendingBillingCycle ?? null,
    };
  } else if (
    info.subscriptionStatus === "trial" &&
    info.tier !== "free" &&
    trialEnd !== null &&
    trialEnd <= nowMs
  ) {
    info = getTierInfo("free", info.trialEndsAt);
  }

  const periodEnd = parseDate(cached.currentPeriodEnd);
  const graceEnd = parseDate(info.gracePeriodEnd);
  const hasConfirmedTrial = info.isOnTrial && trialIsActive;
  const hasActivePaidPeriod =
    info.tier !== "free" &&
    info.subscriptionStatus === "active" &&
    periodEnd !== null &&
    periodEnd > nowMs;
  const hasActiveGrace =
    info.tier !== "free" &&
    info.isInGracePeriod &&
    graceEnd !== null &&
    graceEnd > nowMs;

  return hasConfirmedTrial || hasActivePaidPeriod || hasActiveGrace ? info : null;
}
