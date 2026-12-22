import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { resolveCardCheckoutPlan, resolveRecurringCardPlanForAmount, type CardCheckoutInput } from "./cardCheckoutPlan.ts";

const base: CardCheckoutInput = {
  paymentMethod: "card",
  onTrial: false,
  subStatus: "expired",
  paymentPreference: "card",
  hasProviderSubscription: false,
  configuredPlanCode: "PLN_sme_monthly",
};

Deno.test("momo checkout never attaches a Paystack plan", () => {
  assertEquals(resolveCardCheckoutPlan({ ...base, paymentMethod: "momo" }), { ok: true, planCode: null });
});

Deno.test("new card checkout attaches the configured plan code", () => {
  assertEquals(resolveCardCheckoutPlan({ ...base, subStatus: null, paymentPreference: null }), {
    ok: true,
    planCode: "PLN_sme_monthly",
  });
});

Deno.test("trial card checkout stays one-off to avoid an overlapping renewal", () => {
  assertEquals(resolveCardCheckoutPlan({ ...base, onTrial: true, subStatus: "trial" }), { ok: true, planCode: null });
});

Deno.test("live card subscription must change through Paystack, not a second checkout", () => {
  assertEquals(resolveCardCheckoutPlan({ ...base, subStatus: "active" }), {
    ok: false,
    error: "card_plan_change_requires_paystack",
  });
  assertEquals(resolveCardCheckoutPlan({ ...base, subStatus: "grace_period" }), {
    ok: false,
    error: "card_plan_change_requires_paystack",
  });
});

Deno.test("active MoMo user with a provider subscription code is also blocked", () => {
  assertEquals(
    resolveCardCheckoutPlan({ ...base, subStatus: "active", paymentPreference: "momo", hasProviderSubscription: true }),
    { ok: false, error: "card_plan_change_requires_paystack" },
  );
});

Deno.test("missing plan configuration fails closed instead of a one-off charge", () => {
  assertEquals(resolveCardCheckoutPlan({ ...base, configuredPlanCode: "  " }), {
    ok: false,
    error: "card_plan_not_configured",
  });
  assertEquals(resolveCardCheckoutPlan({ ...base, configuredPlanCode: undefined }), {
    ok: false,
    error: "card_plan_not_configured",
  });
});

Deno.test("recurring card renewal requires an exact configured plan amount", () => {
  assertEquals(resolveRecurringCardPlanForAmount({
    planCode: "PLN_sme_monthly", quotedAmountPesewas: 2900, configuredAmountPesewas: 2900,
  }), { ok: true, planCode: "PLN_sme_monthly" });
  assertEquals(resolveRecurringCardPlanForAmount({
    planCode: "PLN_sme_monthly", quotedAmountPesewas: 2500, configuredAmountPesewas: 2900,
  }), { ok: false, error: "card_renewal_price_mismatch" });
  assertEquals(resolveRecurringCardPlanForAmount({
    planCode: null, quotedAmountPesewas: 2900, configuredAmountPesewas: 2900,
  }), { ok: false, error: "card_renewal_price_mismatch" });
});
