import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { getProviderDowngradeError } from "./providerDowngradePolicy.ts";

Deno.test("a card plan with no valid Paystack code cannot be downgraded locally", () => {
  for (const subscriptionCode of [null, "", "not-a-paystack-code"]) {
    assertEquals(getProviderDowngradeError({
      paymentPreference: "card",
      subscriptionCode,
      ownedBindingCodes: [],
      targetTier: "free",
    }), "provider_subscription_unavailable");
  }
});

Deno.test("a valid card plan requires a user-owned provider binding", () => {
  assertEquals(getProviderDowngradeError({
    paymentPreference: "card",
    subscriptionCode: "SUB_abc123",
    ownedBindingCodes: [],
    targetTier: "free",
  }), "verified_provider_binding_required");
});

Deno.test("verified card plans return the correct provider handoff for each target", () => {
  assertEquals(getProviderDowngradeError({
    paymentPreference: "card",
    subscriptionCode: "SUB_abc123",
    ownedBindingCodes: ["SUB_abc123"],
    targetTier: "free",
  }), "provider_cancellation_required");
  assertEquals(getProviderDowngradeError({
    paymentPreference: "card",
    subscriptionCode: "SUB_abc123",
    ownedBindingCodes: ["SUB_abc123"],
    targetTier: "budget",
  }), "provider_plan_change_requires_provider_update");
});

Deno.test("Mobile Money remains eligible for the local scheduled downgrade", () => {
  assertEquals(getProviderDowngradeError({
    paymentPreference: "momo",
    subscriptionCode: null,
    ownedBindingCodes: [],
    targetTier: "free",
  }), null);
});

Deno.test("a Mobile Money row with a surviving provider code is blocked", () => {
  assertEquals(getProviderDowngradeError({
    paymentPreference: "momo",
    subscriptionCode: "SUB_abc123",
    ownedBindingCodes: ["SUB_abc123"],
    targetTier: "free",
  }), "provider_state_unverified");
});

Deno.test("a Mobile Money row with an owned historic binding but no row code is blocked", () => {
  assertEquals(getProviderDowngradeError({
    paymentPreference: "momo",
    subscriptionCode: null,
    ownedBindingCodes: ["SUB_older456"],
    targetTier: "free",
  }), "provider_state_unverified");
});

Deno.test("unknown payment method is blocked even when its code is absent", () => {
  assertEquals(getProviderDowngradeError({
    paymentPreference: null,
    subscriptionCode: null,
    ownedBindingCodes: [],
    targetTier: "free",
  }), "provider_state_unverified");
});

Deno.test("multiple owned bindings block a single card handoff", () => {
  assertEquals(getProviderDowngradeError({
    paymentPreference: "card",
    subscriptionCode: "SUB_abc123",
    ownedBindingCodes: ["SUB_abc123", "SUB_older456"],
    targetTier: "free",
  }), "provider_state_unverified");
});

Deno.test("a card binding that does not match the subscription row cannot be handed off", () => {
  assertEquals(getProviderDowngradeError({
    paymentPreference: "card",
    subscriptionCode: "SUB_current123",
    ownedBindingCodes: ["SUB_other456"],
    targetTier: "free",
  }), "verified_provider_binding_required");
});

Deno.test("Mobile Money after card: a live card subscription must be cancelled, a dead one is ignored", () => {
  const momo = (liveCodes: string[] | null) => getProviderDowngradeError({
    paymentPreference: "momo",
    subscriptionCode: null,
    ownedBindingCodes: ["SUB_older456"],
    targetTier: "free",
    liveCodes,
  });
  assertEquals(momo(["SUB_older456"]), "provider_cancellation_required");
  assertEquals(momo([]), null);
  assertEquals(momo(null), "provider_state_unverified");
});
