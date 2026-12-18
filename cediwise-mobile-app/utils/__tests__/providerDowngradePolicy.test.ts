import { getProviderDowngradeError } from "../../../supabase/functions/_shared/providerDowngradePolicy";

describe("card subscription downgrade guard", () => {
  it.each([null, "", "not-a-paystack-code"])(
    "rejects card downgrade when the provider subscription code is %p",
    (subscriptionCode) => {
      expect(getProviderDowngradeError({
        paymentPreference: "card",
        subscriptionCode,
        ownedBindingCodes: [],
        targetTier: "free",
      })).toBe("provider_subscription_unavailable");
    },
  );

  it("requires a user-owned binding before either card downgrade handoff", () => {
    expect(getProviderDowngradeError({
      paymentPreference: "card",
      subscriptionCode: "SUB_abc123",
      ownedBindingCodes: [],
      targetTier: "free",
    })).toBe("verified_provider_binding_required");
  });

  it.each([
    ["free", "provider_cancellation_required"],
    ["budget", "provider_plan_change_requires_provider_update"],
  ] as const)("routes an owned card binding for %s through Paystack", (targetTier, expected) => {
    expect(getProviderDowngradeError({
      paymentPreference: "card",
      subscriptionCode: "SUB_abc123",
      ownedBindingCodes: ["SUB_abc123"],
      targetTier,
    })).toBe(expected);
  });

  it("leaves Mobile Money downgrades on the in-app schedule path", () => {
    expect(getProviderDowngradeError({
      paymentPreference: "momo",
      subscriptionCode: null,
      ownedBindingCodes: [],
      targetTier: "free",
    })).toBeNull();
  });

  it("does not ignore a surviving Paystack code on a Mobile Money row", () => {
    expect(getProviderDowngradeError({
      paymentPreference: "momo",
      subscriptionCode: "SUB_abc123",
      ownedBindingCodes: ["SUB_abc123"],
      targetTier: "free",
    })).toBe("provider_state_unverified");
  });

  it("blocks a non-card row that still has a provider code", () => {
    expect(getProviderDowngradeError({
      paymentPreference: "momo",
      subscriptionCode: "SUB_abc123",
      ownedBindingCodes: [],
      targetTier: "free",
    })).toBe("provider_state_unverified");
  });

  it("refuses to schedule when the payment method is unknown", () => {
    expect(getProviderDowngradeError({
      paymentPreference: null,
      subscriptionCode: null,
      ownedBindingCodes: [],
      targetTier: "free",
    })).toBe("provider_state_unverified");
  });

  it("blocks a card handoff when more than one recurring binding is still owned", () => {
    expect(getProviderDowngradeError({
      paymentPreference: "card",
      subscriptionCode: "SUB_abc123",
      ownedBindingCodes: ["SUB_abc123", "SUB_older456"],
      targetTier: "free",
    })).toBe("provider_state_unverified");
  });
});
