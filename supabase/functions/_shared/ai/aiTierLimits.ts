export type PlanTier = "free" | "budget" | "sme";

/** Chat turns per calendar day by effective tier (spec). */
export function chatLimitForTier(tier: PlanTier): number {
  switch (tier) {
    case "free":
      return 5;
    case "budget":
      return 20;
    case "sme":
      return 50;
    default:
      return 5;
  }
}

/**
 * Mirrors mobile `getTierInfo` effective tier during trial → SME for limits.
 */
export function effectiveTierFromSubscription(
  plan: string | null,
  trialEndsAt: string | null,
  status: string | null = "active",
  currentPeriodEnd: string | null = null,
  gracePeriodEnd: string | null = null,
  pendingTier: string | null = null,
  paymentPreference: string | null = null,
  billingCycle: string | null = null,
  currentPeriodStart: string | null = null,
  verifiedPaidPeriodEnd: string | null = null,
): PlanTier {
  const now = Date.now();
  const trialEnd = trialEndsAt ? Date.parse(trialEndsAt) : Number.NaN;
  if (status === "trial" && Number.isFinite(trialEnd) && trialEnd > now) {
    return "sme";
  }
  const periodEnd = currentPeriodEnd ? Date.parse(currentPeriodEnd) : Number.NaN;
  const graceEnd = gracePeriodEnd ? Date.parse(gracePeriodEnd) : Number.NaN;
  const verifiedPaidEnd = verifiedPaidPeriodEnd ? Date.parse(verifiedPaidPeriodEnd) : Number.NaN;
  if (status === "trial" && Number.isFinite(trialEnd) && trialEnd <= now &&
    (pendingTier === "budget" || pendingTier === "sme") &&
    (paymentPreference === "card" || paymentPreference === "momo") &&
    (billingCycle === "monthly" || billingCycle === "quarterly" || billingCycle === "yearly") &&
    Number.isFinite(verifiedPaidEnd) && verifiedPaidEnd > now) {
    return pendingTier;
  }
  const hasPeriod = Number.isFinite(periodEnd) && periodEnd > now;
  const inGrace = status === "grace_period" && Number.isFinite(graceEnd) && graceEnd > now;
  if (status !== "active" && !inGrace) return "free";
  if (!hasPeriod && !inGrace) return "free";
  const p = (plan ?? "free") as PlanTier;
  if (p === "budget" || p === "sme" || p === "free") return p;
  return "free";
}
