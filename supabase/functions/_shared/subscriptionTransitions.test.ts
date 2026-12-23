import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  isTrialStacking,
  isPaystackPlanChargeValid,
  isCheckoutIntentEvidenceValid,
  proratedUpgradeStatePatch,
  resolveFailedChargeTransition,
  resolveNotRenewTransition,
  resolveSuccessfulChargeTransition,
  resolveSubscriptionDisableTransition,
  standardChargeStatePatch,
  standardChargePeriod,
  subscriptionChargeSnapshot,
  subscriptionChargeSnapshotMatches,
} from "./subscriptionTransitions.ts";

Deno.test("standard charge period anchors monthly and quarterly with month-end clamping", () => {
  const monthEnd = new Date(2025, 0, 31, 9, 15);
  assertEquals(standardChargePeriod(monthEnd, "monthly"), {
    startIso: monthEnd.toISOString(),
    endIso: new Date(2025, 1, 28, 9, 15).toISOString(),
  });
  assertEquals(standardChargePeriod(monthEnd, "quarterly"), {
    startIso: monthEnd.toISOString(),
    endIso: new Date(2025, 3, 30, 9, 15).toISOString(),
  });
});

Deno.test("yearly charge grants twelve months with leap-day clamping", () => {
  const start = new Date(2028, 1, 29, 9, 15);
  assertEquals(standardChargePeriod(start, "yearly"), {
    startIso: start.toISOString(),
    endIso: new Date(2029, 1, 28, 9, 15).toISOString(),
  });
});

Deno.test("paid tier stacked during trial starts after the trial boundary", () => {
  const trialEnd = new Date("2026-12-15T12:00:00.000Z");
  const providerPaymentTime = new Date("2026-12-01T12:00:00.000Z");
  assertEquals(standardChargePeriod(providerPaymentTime, "monthly", {
    status: "trial",
    currentPeriodEnd: null,
    trialEndsAt: trialEnd.toISOString(),
  }), {
    startIso: trialEnd.toISOString(),
    endIso: new Date("2027-01-15T12:00:00.000Z").toISOString(),
  });
});

Deno.test("standard charge period preserves future anchors and uses payment time after expiry", () => {
  for (const cadence of ["monthly", "quarterly"] as const) {
    const now = new Date(2026, 0, 15, 12);
    const periodEnd = new Date(2026, 1, 15, 12).toISOString();
    const early = standardChargePeriod(now, cadence, {
      currentPeriodEnd: periodEnd,
      status: "active",
    });
    assertEquals(early.startIso, periodEnd);

    const onTime = standardChargePeriod(now, cadence, {
      currentPeriodEnd: now.toISOString(),
      status: "active",
    });
    assertEquals(onTime.startIso, now.toISOString());

    const inGrace = standardChargePeriod(now, cadence, {
      currentPeriodEnd: new Date(2026, 0, 1, 12).toISOString(),
      gracePeriodEnd: new Date(2026, 0, 20, 12).toISOString(),
      status: "grace_period",
    });
    assertEquals(inGrace.startIso, now.toISOString());

    const postExpiry = standardChargePeriod(now, cadence, {
      currentPeriodEnd: periodEnd,
      gracePeriodEnd: new Date(2026, 0, 10, 12).toISOString(),
      status: "grace_period",
    });
    assertEquals(postExpiry.startIso, now.toISOString());
  }
});

Deno.test("standard charge state patch contains trial and cadence fields", () => {
  assertEquals(standardChargeStatePatch({
    plan: "budget",
    status: "trial",
    pendingTier: "sme",
    pendingTierStartDate: "2026-12-31T00:00:00.000Z",
    trialEndsAt: "2026-12-31T00:00:00.000Z",
    periodStart: "2026-12-31T00:00:00.000Z",
    periodEnd: "2027-01-31T00:00:00.000Z",
    billingCycle: "monthly",
    pendingBillingCycle: "quarterly",
    cancelAtPeriodEnd: false,
    updatedAt: "2026-12-31T00:00:00.000Z",
  }), {
    plan: "budget",
    status: "trial",
    current_period_start: "2026-12-31T00:00:00.000Z",
    current_period_end: "2027-01-31T00:00:00.000Z",
    next_billing_date: "2027-01-31T00:00:00.000Z",
    pending_tier: "sme",
    pending_tier_start_date: "2026-12-31T00:00:00.000Z",
    trial_ends_at: "2026-12-31T00:00:00.000Z",
    cancel_at_period_end: false,
    cancelled_at: null,
    last_payment_failed_at: null,
    grace_period_end: null,
    billing_cycle: "monthly",
    pending_billing_cycle: "quarterly",
    updated_at: "2026-12-31T00:00:00.000Z",
  });
});

Deno.test("subscription snapshot captures fields guarded by atomic charge application", () => {
  const snapshot = subscriptionChargeSnapshot({
    updated_at: "2026-12-01T00:00:00.000Z",
    plan: "budget",
    status: "active",
    current_period_start: "2026-11-01T00:00:00.000Z",
    current_period_end: "2026-12-01T00:00:00.000Z",
    billing_cycle: "monthly",
    pending_billing_cycle: null,
    trial_ends_at: null,
    grace_period_end: null,
    cancel_at_period_end: false,
  });
  assertEquals(snapshot, {
    updated_at: "2026-12-01T00:00:00.000Z",
    plan: "budget",
    status: "active",
    current_period_start: "2026-11-01T00:00:00.000Z",
    current_period_end: "2026-12-01T00:00:00.000Z",
    billing_cycle: "monthly",
    pending_billing_cycle: null,
    trial_ends_at: null,
    grace_period_end: null,
    cancel_at_period_end: false,
  });
  assertEquals(subscriptionChargeSnapshotMatches(snapshot, { ...snapshot }), true);
  assertEquals(subscriptionChargeSnapshotMatches(snapshot, {
    ...snapshot,
    current_period_end: "2026-12-02T00:00:00.000Z",
  }), false);
  assertEquals(subscriptionChargeSnapshotMatches(null, snapshot), false);
});

Deno.test("checkout intent binds reference, amount, currency, expiry and consumption", () => {
  const base = {
    intentReference: "server-reference",
    eventReference: "server-reference",
    expectedAmountPesewas: 5000,
    eventAmountPesewas: 5000,
    intentCurrency: "GHS",
    eventCurrency: "GHS",
    intentCreatedAt: "2026-12-01T00:00:00.000Z",
    intentExpiresAt: "2026-12-01T00:05:00.000Z",
    transactionCreatedAt: "2026-12-01T00:02:00.000Z",
    consumedAt: null,
    releasedAt: null,
  };
  assertEquals(isCheckoutIntentEvidenceValid(base), true);
  assertEquals(isCheckoutIntentEvidenceValid({ ...base, eventReference: "client-ref" }), false);
  assertEquals(isCheckoutIntentEvidenceValid({ ...base, eventAmountPesewas: 4999 }), false);
  assertEquals(isCheckoutIntentEvidenceValid({ ...base, eventCurrency: "USD" }), false);
  assertEquals(isCheckoutIntentEvidenceValid({ ...base, transactionCreatedAt: "2026-12-01T00:06:00Z" }), false);
  assertEquals(isCheckoutIntentEvidenceValid({ ...base, consumedAt: "2026-12-01T00:03:00Z" }), false);
  assertEquals(isCheckoutIntentEvidenceValid({ ...base, releasedAt: "2026-12-01T00:04:00Z" }), false);
});

Deno.test("standard Paystack charge requires canonical amount and GHS currency", () => {
  assertEquals(isPaystackPlanChargeValid("budget_monthly", "GHS", 1900), true);
  assertEquals(isPaystackPlanChargeValid("sme_quarterly", "ghs", 7500), true);
  assertEquals(isPaystackPlanChargeValid("budget_monthly", "USD", 1900), false);
  assertEquals(isPaystackPlanChargeValid("budget_monthly", "GHS", 1901), false);
  assertEquals(isPaystackPlanChargeValid("unknown", "GHS", 1500), false);
});

Deno.test("prorated upgrade state patch retains periods and schedules cadence change", () => {
  assertEquals(proratedUpgradeStatePatch({
    currentCadence: "monthly",
    targetCadence: "quarterly",
    currentPeriodStart: "2026-12-01T00:00:00.000Z",
    currentPeriodEnd: "2027-01-01T00:00:00.000Z",
    nextBillingDate: null,
    pendingBillingCycle: "monthly",
    cancelAtPeriodEnd: null,
    updatedAt: "2026-12-15T12:00:00.000Z",
  }), {
    plan: "sme",
    status: "active",
    current_period_start: "2026-12-01T00:00:00.000Z",
    current_period_end: "2027-01-01T00:00:00.000Z",
    next_billing_date: "2027-01-01T00:00:00.000Z",
    pending_tier: null,
    pending_tier_start_date: null,
    trial_ends_at: null,
    cancel_at_period_end: false,
    cancelled_at: null,
    last_payment_failed_at: null,
    grace_period_end: null,
    billing_cycle: "monthly",
    pending_billing_cycle: "quarterly",
    updated_at: "2026-12-15T12:00:00.000Z",
  });
  assertEquals(proratedUpgradeStatePatch({
    currentCadence: "monthly",
    targetCadence: "monthly",
    currentPeriodStart: "2026-12-01T00:00:00.000Z",
    currentPeriodEnd: "2027-01-01T00:00:00.000Z",
    nextBillingDate: "2027-01-01T00:00:00.000Z",
    pendingBillingCycle: "quarterly",
    cancelAtPeriodEnd: true,
    updatedAt: "2026-12-15T12:00:00.000Z",
  }).pending_billing_cycle, "quarterly");
});

Deno.test("trial stacking requires trial status and a future valid expiry", () => {
  const now = new Date("2026-12-01T00:00:00.000Z");
  assertEquals(isTrialStacking("trial", "2026-12-02T00:00:00.000Z", now), true);
  assertEquals(isTrialStacking("trial", "2026-12-01T00:00:00.000Z", now), false);
  assertEquals(isTrialStacking("active", "2026-12-02T00:00:00.000Z", now), false);
  assertEquals(isTrialStacking("trial", "invalid", now), false);
  assertEquals(isTrialStacking("trial", null, now), false);
});

Deno.test("subscription.disable preserves scheduled downgrade selection", () => {
  assertEquals(resolveSubscriptionDisableTransition({
    cancelAtPeriodEnd: true,
    pendingTier: "budget",
    plan: "sme",
    status: "active",
  }, "2026-12-01T00:00:00.000Z", 5, "momo"), {
    kind: "scheduled_downgrade",
    newTier: "budget",
    patch: {
      plan: "budget",
      status: "active",
      cancel_at_period_end: false,
      pending_tier: null,
      pending_tier_start_date: null,
      next_billing_date: null,
      grace_period_end: null,
      last_payment_failed_at: null,
      updated_at: "2026-12-01T00:00:00.000Z",
    },
  });
  assertEquals(resolveSubscriptionDisableTransition({
    cancelAtPeriodEnd: true,
    pendingTier: null,
    plan: "sme",
    status: "active",
  }, "2026-12-01T00:00:00.000Z", 5, "momo"), {
    kind: "scheduled_downgrade",
    newTier: "free",
    patch: {
      plan: "free",
      status: "expired",
      cancel_at_period_end: false,
      pending_tier: null,
      pending_tier_start_date: null,
      next_billing_date: null,
      grace_period_end: null,
      last_payment_failed_at: null,
      updated_at: "2026-12-01T00:00:00.000Z",
    },
  });
});

Deno.test("subscription.disable selects grace or no-op using existing row state", () => {
  assertEquals(resolveSubscriptionDisableTransition({
    cancelAtPeriodEnd: false,
    pendingTier: null,
    plan: "sme",
    status: "active",
  }, "2026-12-01T00:00:00.000Z", 5, null), {
    kind: "grace_period",
    patch: {
      status: "grace_period",
      last_payment_failed_at: "2026-12-01T00:00:00.000Z",
      grace_period_end: "2026-12-06T00:00:00.000Z",
      payment_preference: "card",
      cancel_at_period_end: false,
      updated_at: "2026-12-01T00:00:00.000Z",
    },
  });
  assertEquals(resolveSubscriptionDisableTransition({
    cancelAtPeriodEnd: false,
    pendingTier: null,
    plan: "sme",
    status: "grace_period",
  }, "2026-12-01T00:00:00.000Z", 5, null), { kind: "noop" });
  assertEquals(resolveSubscriptionDisableTransition({
    cancelAtPeriodEnd: false,
    pendingTier: null,
    plan: "free",
    status: "active",
  }, "2026-12-01T00:00:00.000Z", 5, null), { kind: "noop" });
});

Deno.test("charge.success returns active tier patch or preserves an active trial", () => {
  assertEquals(resolveSuccessfulChargeTransition({
    purchasedTier: "sme",
    currentPlan: "budget",
    trialEndsAt: "2026-12-10T00:00:00.000Z",
    trialIsActive: true,
  }), {
    plan: "budget",
    status: "trial",
    pending_tier: "sme",
    pending_tier_start_date: "2026-12-10T00:00:00.000Z",
    trial_ends_at: "2026-12-10T00:00:00.000Z",
  });
  assertEquals(resolveSuccessfulChargeTransition({
    purchasedTier: "sme",
    currentPlan: "budget",
    trialEndsAt: "2026-12-10T00:00:00.000Z",
    trialIsActive: false,
  }), {
    plan: "sme",
    status: "active",
    pending_tier: null,
    pending_tier_start_date: null,
    trial_ends_at: null,
  });
});

Deno.test("charge.failed patches only active or pending paid tiers", () => {
  const nowIso = "2026-12-01T00:00:00.000Z";
  assertEquals(resolveFailedChargeTransition({
    plan: "sme",
    status: "pending_payment",
    gracePeriodDays: null,
    nowIso,
  }), {
    kind: "grace_period",
    patch: {
      status: "grace_period",
      last_payment_failed_at: nowIso,
      grace_period_end: "2026-12-06T00:00:00.000Z",
      updated_at: nowIso,
    },
  });
  assertEquals(resolveFailedChargeTransition({
    plan: "budget",
    status: "active",
    gracePeriodDays: 2,
    nowIso,
  }), {
    kind: "grace_period",
    patch: {
      status: "grace_period",
      last_payment_failed_at: nowIso,
      grace_period_end: "2026-12-03T00:00:00.000Z",
      updated_at: nowIso,
    },
  });
  assertEquals(resolveFailedChargeTransition({
    plan: "free", status: "active", gracePeriodDays: 1, nowIso,
  }).kind, "free_tier");
  assertEquals(resolveFailedChargeTransition({
    plan: "sme", status: "grace_period", gracePeriodDays: 1, nowIso,
  }).kind, "status_unchanged");
  assertEquals(resolveFailedChargeTransition(null).kind, "no_subscription");
});

Deno.test("subscription.not_renew schedules cancellation at the paid period end", () => {
  assertEquals(resolveNotRenewTransition({
    status: "active",
    paymentPreference: "card",
    currentPeriodEnd: "2026-12-15T00:00:00.000Z",
    nowIso: "2026-12-01T00:00:00.000Z",
  }), {
    kind: "scheduled_cancel",
    patch: {
      cancel_at_period_end: true,
      pending_tier: "free",
      pending_tier_start_date: "2026-12-15T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    },
  });
});

Deno.test("subscription.not_renew does not schedule an expired or non-card subscription", () => {
  const base = { status: "active", paymentPreference: "card", currentPeriodEnd: "2026-12-15T00:00:00.000Z", nowIso: "2026-12-16T00:00:00.000Z" };
  assertEquals(resolveNotRenewTransition(base), { kind: "noop" });
  assertEquals(resolveNotRenewTransition({ ...base, paymentPreference: "momo", nowIso: "2026-12-01T00:00:00.000Z" }), { kind: "noop" });
});
