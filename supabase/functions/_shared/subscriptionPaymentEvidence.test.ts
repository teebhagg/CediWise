import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { findVerifiedTrialStackPayment } from "./subscriptionPaymentEvidence.ts";

const trialEndsAt = "2026-12-15T12:00:00.000Z";
const paid = {
  plan_key: "budget_monthly",
  billing_cycle: "monthly",
  period_start: trialEndsAt,
  period_end: "2027-01-15T12:00:00.000Z",
};

Deno.test("verified matching payment returns its exact paid period", () => {
  assertEquals(findVerifiedTrialStackPayment({ pendingTier: "budget", billingCycle: "monthly", trialEndsAt, payments: [paid] }), paid);
});

Deno.test("mismatched plan and cycle evidence are rejected", () => {
  assertEquals(findVerifiedTrialStackPayment({ pendingTier: "sme", billingCycle: "monthly", trialEndsAt, payments: [paid] }), null);
  assertEquals(findVerifiedTrialStackPayment({ pendingTier: "budget", billingCycle: "quarterly", trialEndsAt, payments: [paid] }), null);
});

Deno.test("periods with a different start or insufficient paid duration are rejected", () => {
  assertEquals(findVerifiedTrialStackPayment({
    pendingTier: "budget", billingCycle: "monthly", trialEndsAt,
    payments: [{ ...paid, period_start: "2026-12-14T12:00:00.000Z" }],
  }), null);
  assertEquals(findVerifiedTrialStackPayment({
    pendingTier: "budget", billingCycle: "monthly", trialEndsAt,
    payments: [{ ...paid, period_end: trialEndsAt }],
  }), null);
});

Deno.test("contiguous trial purchases preserve every paid cycle and select the last tier", () => {
  const first = {
    plan_key: "sme_quarterly",
    billing_cycle: "quarterly",
    period_start: trialEndsAt,
    period_end: "2027-03-15T12:00:00.000Z",
  };
  const second = {
    plan_key: "sme_quarterly",
    billing_cycle: "quarterly",
    period_start: "2027-03-15T12:00:00.000Z",
    period_end: "2027-06-15T12:00:00.000Z",
  };
  assertEquals(findVerifiedTrialStackPayment({
    pendingTier: "sme",
    billingCycle: "quarterly",
    trialEndsAt,
    payments: [first, second],
  }), {
    ...second,
    period_start: trialEndsAt,
  });
});

Deno.test("mixed-tier trial payments require review rather than granting the final tier over earlier periods", () => {
  const second = {
    plan_key: "sme_monthly",
    billing_cycle: "monthly",
    period_start: "2027-01-15T12:00:00.000Z",
    period_end: "2027-02-15T12:00:00.000Z",
  };
  assertEquals(findVerifiedTrialStackPayment({
    pendingTier: "sme",
    billingCycle: "monthly",
    trialEndsAt,
    payments: [paid, second],
  }), null);
});
