import { PLAN_AMOUNT_PESEWAS } from "./plans.ts";

export type SubscriptionDisableInput = {
  cancelAtPeriodEnd: boolean | null;
  pendingTier: string | null;
  plan: string;
  status: string;
};

export type BillingCadence = "monthly" | "quarterly" | "yearly";

export type SubscriptionChargeSnapshot = {
  updated_at: string;
  plan: string;
  status: string;
  current_period_start: string | null;
  current_period_end: string | null;
  billing_cycle: string;
  pending_billing_cycle: string | null;
  trial_ends_at: string | null;
  grace_period_end: string | null;
  cancel_at_period_end: boolean | null;
};

export function subscriptionChargeSnapshot(
  row: SubscriptionChargeSnapshot,
): SubscriptionChargeSnapshot {
  return {
    updated_at: row.updated_at,
    plan: row.plan,
    status: row.status,
    current_period_start: row.current_period_start,
    current_period_end: row.current_period_end,
    billing_cycle: row.billing_cycle,
    pending_billing_cycle: row.pending_billing_cycle,
    trial_ends_at: row.trial_ends_at,
    grace_period_end: row.grace_period_end,
    cancel_at_period_end: row.cancel_at_period_end,
  };
}

export function subscriptionChargeSnapshotMatches(
  expected: SubscriptionChargeSnapshot | null,
  actual: SubscriptionChargeSnapshot | null,
): boolean {
  if (expected === null || actual === null) return expected === actual;
  const sameInstant = (a: string | null, b: string | null) => {
    if (a === null || b === null) return a === b;
    const aMs = Date.parse(a);
    const bMs = Date.parse(b);
    return Number.isFinite(aMs) && Number.isFinite(bMs) && aMs === bMs;
  };
  return expected.plan === actual.plan &&
    expected.status === actual.status &&
    sameInstant(expected.updated_at, actual.updated_at) &&
    sameInstant(expected.current_period_start, actual.current_period_start) &&
    sameInstant(expected.current_period_end, actual.current_period_end) &&
    expected.billing_cycle === actual.billing_cycle &&
    expected.pending_billing_cycle === actual.pending_billing_cycle &&
    sameInstant(expected.trial_ends_at, actual.trial_ends_at) &&
    sameInstant(expected.grace_period_end, actual.grace_period_end) &&
    expected.cancel_at_period_end === actual.cancel_at_period_end;
}

export function isCheckoutIntentEvidenceValid(input: {
  intentReference: string;
  eventReference: string;
  expectedAmountPesewas: number;
  eventAmountPesewas: number;
  intentCurrency: string;
  eventCurrency: string;
  intentCreatedAt: string;
  intentExpiresAt: string;
  transactionCreatedAt: string;
  consumedAt: string | null;
  releasedAt: string | null;
}): boolean {
  const createdAt = Date.parse(input.intentCreatedAt);
  const expiresAt = Date.parse(input.intentExpiresAt);
  const transactionAt = Date.parse(input.transactionCreatedAt);
  return input.consumedAt === null && input.releasedAt === null &&
    input.intentReference === input.eventReference &&
    input.intentCurrency === "GHS" &&
    input.eventCurrency.toUpperCase() === "GHS" &&
    Number.isFinite(input.expectedAmountPesewas) &&
    input.eventAmountPesewas === input.expectedAmountPesewas &&
    Number.isFinite(createdAt) &&
    Number.isFinite(expiresAt) &&
    Number.isFinite(transactionAt) &&
    transactionAt >= createdAt &&
    transactionAt <= expiresAt;
}

/** Checks a Paystack-verified amount against the server-owned recurring plan amount. */
export function isPaystackPlanChargeValid(
  planKey: string,
  currency: string,
  paidAmountPesewas: number,
): boolean {
  const expectedAmount = PLAN_AMOUNT_PESEWAS[planKey];
  return expectedAmount !== undefined &&
    currency.toUpperCase() === "GHS" &&
    Number.isFinite(paidAmountPesewas) &&
    Math.round(paidAmountPesewas) === expectedAmount;
}

function addMonths(from: Date, months: number): Date {
  const result = new Date(from.getTime());
  const anchorDay = from.getDate();
  result.setMonth(result.getMonth() + months);
  if (result.getDate() !== anchorDay) {
    result.setDate(0);
  }
  return result;
}

/** Keeps standard charge.success period anchors, including JavaScript month-end clamping. */
export function standardChargePeriod(
  now: Date,
  cadence: BillingCadence,
  input?: {
    currentPeriodEnd?: string | null;
    status?: string | null;
    trialEndsAt?: string | null;
    gracePeriodEnd?: string | null;
  },
): { startIso: string; endIso: string } {
  const graceEnd = input?.gracePeriodEnd ? new Date(input.gracePeriodEnd) : null;
  const expiredAfterGrace = input?.status === "expired" ||
    (input?.status === "grace_period" && graceEnd !== null &&
      !isNaN(graceEnd.getTime()) && now >= graceEnd);
  let periodStart = new Date(now.getTime());
  if (input?.status === "trial" && input.trialEndsAt) {
    const trialEnd = new Date(input.trialEndsAt);
    if (!isNaN(trialEnd.getTime()) && trialEnd > periodStart) periodStart = trialEnd;
  }
  if (!expiredAfterGrace && input?.currentPeriodEnd) {
    const currentEnd = new Date(input.currentPeriodEnd);
    if (!isNaN(currentEnd.getTime()) && currentEnd > periodStart) {
      periodStart = currentEnd;
    }
  }
  const periodMonths = cadence === "yearly" ? 12 : cadence === "quarterly" ? 3 : 1;
  return {
    startIso: periodStart.toISOString(),
    endIso: addMonths(periodStart, periodMonths).toISOString(),
  };
}

export type ProratedUpgradeStateInput = {
  currentCadence: BillingCadence;
  targetCadence: BillingCadence;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  nextBillingDate: string | null;
  pendingBillingCycle: string | null;
  cancelAtPeriodEnd: boolean | null;
  updatedAt: string;
};

/** Builds the non-provider subscription fields written after a validated prorated upgrade. */
export function proratedUpgradeStatePatch(input: ProratedUpgradeStateInput) {
  return {
    plan: "sme",
    status: "active",
    current_period_start: input.currentPeriodStart,
    current_period_end: input.currentPeriodEnd,
    next_billing_date: input.nextBillingDate ?? input.currentPeriodEnd,
    pending_tier: null,
    pending_tier_start_date: null,
    trial_ends_at: null,
    cancel_at_period_end: input.cancelAtPeriodEnd ?? false,
    cancelled_at: null,
    last_payment_failed_at: null,
    grace_period_end: null,
    billing_cycle: input.currentCadence,
    pending_billing_cycle: input.targetCadence !== input.currentCadence
      ? input.targetCadence
      : input.pendingBillingCycle,
    updated_at: input.updatedAt,
  };
}

export type SubscriptionDisableTransition =
  | { kind: "scheduled_downgrade"; patch: Record<string, unknown>; newTier: string }
  | { kind: "grace_period"; patch: Record<string, unknown> }
  | { kind: "noop" };

/** Keeps the webhook's existing subscription.disable branch selection in one pure function. */
export function resolveSubscriptionDisableTransition(
  input: SubscriptionDisableInput,
  nowIso: string,
  gracePeriodDays: number | null,
  paymentPreference: string | null,
): SubscriptionDisableTransition {
  if (input.cancelAtPeriodEnd) {
    const newTier = input.pendingTier || "free";
    return {
      kind: "scheduled_downgrade",
      newTier,
      patch: {
        plan: newTier,
        status: newTier === "free" ? "expired" : "active",
        cancel_at_period_end: false,
        pending_tier: null,
        pending_tier_start_date: null,
        next_billing_date: null,
        grace_period_end: null,
        last_payment_failed_at: null,
        updated_at: nowIso,
      },
    };
  }
  if (input.plan !== "free" && input.status !== "grace_period") {
    const graceDays = gracePeriodDays ?? 5;
    return {
      kind: "grace_period",
      patch: {
        status: "grace_period",
        last_payment_failed_at: nowIso,
        grace_period_end: new Date(
          new Date(nowIso).getTime() + graceDays * 86400000,
        ).toISOString(),
        payment_preference: paymentPreference || "card",
        cancel_at_period_end: false,
        updated_at: nowIso,
      },
    };
  }
  return { kind: "noop" };
}

export type SuccessfulChargeTransition = {
  plan: string;
  status: string;
  pending_tier: string | null;
  pending_tier_start_date: string | null;
  trial_ends_at: string | null;
};

export function standardChargeStatePatch(input: {
  plan: string;
  status: string;
  pendingTier: string | null;
  pendingTierStartDate: string | null;
  trialEndsAt: string | null;
  periodStart: string;
  periodEnd: string;
  billingCycle: BillingCadence;
  pendingBillingCycle: string | null;
  cancelAtPeriodEnd: boolean;
  updatedAt: string;
}) {
  return {
    plan: input.plan,
    status: input.status,
    current_period_start: input.periodStart,
    current_period_end: input.periodEnd,
    next_billing_date: input.periodEnd,
    pending_tier: input.pendingTier,
    pending_tier_start_date: input.pendingTierStartDate,
    trial_ends_at: input.trialEndsAt,
    cancel_at_period_end: input.cancelAtPeriodEnd,
    cancelled_at: null,
    last_payment_failed_at: null,
    grace_period_end: null,
    billing_cycle: input.billingCycle,
    pending_billing_cycle: input.pendingBillingCycle,
    updated_at: input.updatedAt,
  };
}

/** Extracts the existing status/tier choice for a non-proration charge.success event. */
export function resolveSuccessfulChargeTransition(input: {
  purchasedTier: string;
  currentPlan: string | null | undefined;
  trialEndsAt: string | null | undefined;
  trialIsActive: boolean;
}): SuccessfulChargeTransition {
  if (input.trialIsActive) {
    return {
      plan: input.currentPlan || input.purchasedTier,
      status: "trial",
      pending_tier: input.purchasedTier,
      pending_tier_start_date: input.trialEndsAt ?? null,
      trial_ends_at: input.trialEndsAt ?? null,
    };
  }
  return {
    plan: input.purchasedTier,
    status: "active",
    pending_tier: null,
    pending_tier_start_date: null,
    trial_ends_at: null,
  };
}

export type FailedChargeTransition =
  | { kind: "no_subscription" }
  | { kind: "free_tier" }
  | { kind: "status_unchanged" }
  | { kind: "grace_period"; patch: Record<string, unknown> };

/** Returns the existing charge.failed patch only for paid active/pending subscriptions. */
export function resolveFailedChargeTransition(input: {
  plan: string;
  status: string;
  gracePeriodDays: number | null;
  nowIso: string;
} | null): FailedChargeTransition {
  if (!input) return { kind: "no_subscription" };
  if (input.plan === "free") return { kind: "free_tier" };
  if (input.status !== "active" && input.status !== "pending_payment") {
    return { kind: "status_unchanged" };
  }
  const graceDays = input.gracePeriodDays ?? 5;
  return {
    kind: "grace_period",
    patch: {
      status: "grace_period",
      last_payment_failed_at: input.nowIso,
      grace_period_end: new Date(
        new Date(input.nowIso).getTime() + graceDays * 86400000,
      ).toISOString(),
      updated_at: input.nowIso,
    },
  };
}

export function resolveNotRenewTransition(input: {
  status: string;
  paymentPreference: string | null;
  currentPeriodEnd: string | null;
  nowIso: string;
}): { kind: "scheduled_cancel"; patch: Record<string, unknown> } | { kind: "noop" } {
  const endMs = input.currentPeriodEnd ? Date.parse(input.currentPeriodEnd) : Number.NaN;
  if (input.status !== "active" || input.paymentPreference !== "card" || !Number.isFinite(endMs) || endMs <= Date.parse(input.nowIso)) {
    return { kind: "noop" };
  }
  return {
    kind: "scheduled_cancel",
    patch: {
      cancel_at_period_end: true,
      pending_tier: "free",
      pending_tier_start_date: input.currentPeriodEnd,
      updated_at: input.nowIso,
    },
  };
}

/** Preserves the charge.success trial-stacking predicate, including invalid-date handling. */
export function isTrialStacking(
  status: string | null | undefined,
  trialEndsAt: string | null | undefined,
  now: Date,
): boolean {
  const trialExpiry = trialEndsAt ? new Date(trialEndsAt) : null;
  return status === "trial" &&
    trialExpiry !== null &&
    !isNaN(trialExpiry.getTime()) &&
    trialExpiry > now;
}
