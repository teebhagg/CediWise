import {
  canClearPriceConfirmationAfterCheckout,
  getConfirmationPlanRowKey,
  getPriceQuotePaymentMethod,
  getSecondaryConfirmationAction,
  isPaystackManagedCardChangeError,
  isRestorablePriceConfirmation,
  priceQuoteMatchesPaymentMethod,
  shouldRestorePendingConfirmation,
  shouldShowRestoredConfirmation,
} from "../billingConfirmation";

describe("price confirmation handoff", () => {
  const sameUser = {
    confirmationKind: "price",
    confirmationUserId: "user-a",
    currentUserId: "user-a",
  };

  it("keeps the confirmation when checkout does not start", () => {
    expect(canClearPriceConfirmationAfterCheckout({ ...sameUser, checkoutStarted: false })).toBe(false);
  });

  it("clears only after checkout starts for the same account", () => {
    expect(canClearPriceConfirmationAfterCheckout({ ...sameUser, checkoutStarted: true })).toBe(true);
    expect(canClearPriceConfirmationAfterCheckout({ ...sameUser, confirmationKind: "credit", checkoutStarted: true })).toBe(false);
    expect(canClearPriceConfirmationAfterCheckout({ ...sameUser, currentUserId: "user-b", checkoutStarted: true })).toBe(false);
  });
});

describe("billing confirmation dismissal and restore", () => {
  it("resolves a restored quote's plan row without depending on the selected cadence", () => {
    expect(getConfirmationPlanRowKey("sme_yearly")).toBe("sme_monthly");
    expect(getConfirmationPlanRowKey("budget_quarterly")).toBe("budget_monthly");
    expect(getConfirmationPlanRowKey("free_tier")).toBeNull();
  });

  it("restores only valid, unexpired price quotes", () => {
    const saved = {
      planKey: "sme_yearly",
      quote: {
        plan_key: "sme_yearly",
        checkout_reference: "cedi_123e4567-e89b-12d3-a456-426614174000",
        expires_at: "2026-12-22T12:05:00.000Z",
        amount_ghs: 290,
      },
    };
    const now = Date.parse("2026-12-22T12:00:00.000Z");
    expect(isRestorablePriceConfirmation(saved, now)).toBe(true);
    expect(isRestorablePriceConfirmation({ ...saved, quote: { ...saved.quote, expires_at: "invalid" } }, now)).toBe(false);
    expect(isRestorablePriceConfirmation({ ...saved, quote: { ...saved.quote, expires_at: "2026-12-22T11:59:59.000Z" } }, now)).toBe(false);
    expect(isRestorablePriceConfirmation({ ...saved, quote: { ...saved.quote, plan_key: "budget_yearly" } }, now)).toBe(false);
  });

  it("keeps an accepted price quote bound to its quoted payment method", () => {
    const momoQuote = { amount_ghs: 29 };
    const cardQuote = { amount_ghs: 29, paystack_plan_code: "PLN_sme_monthly" };
    expect(getPriceQuotePaymentMethod(momoQuote)).toBe("momo");
    expect(getPriceQuotePaymentMethod(cardQuote)).toBe("card");
    expect(priceQuoteMatchesPaymentMethod(momoQuote, "momo")).toBe(true);
    expect(priceQuoteMatchesPaymentMethod(momoQuote, "card")).toBe(false);
    expect(priceQuoteMatchesPaymentMethod(cardQuote, "card")).toBe(true);
    expect(priceQuoteMatchesPaymentMethod(cardQuote, "momo")).toBe(false);
  });

  it("routes both provider-managed card change refusals to Paystack", () => {
    expect(isPaystackManagedCardChangeError("card_cadence_change_requires_provider")).toBe(true);
    expect(isPaystackManagedCardChangeError("card_plan_change_requires_paystack")).toBe(true);
    expect(isPaystackManagedCardChangeError("card_subscription_active")).toBe(false);
  });

  it("lets a disconnected user hide payment confirmations without releasing their reference", () => {
    expect(getSecondaryConfirmationAction("price", false)).toBe("hide_keep_pending");
    expect(getSecondaryConfirmationAction("credit", null)).toBe("hide_keep_pending");
  });

  it("releases payment confirmations only while connected and clears cadence-only prompts", () => {
    expect(getSecondaryConfirmationAction("price", true)).toBe("release");
    expect(getSecondaryConfirmationAction("credit", true)).toBe("release");
    expect(getSecondaryConfirmationAction("cadence", false)).toBe("clear_pending");
  });

  it("does not restore over an existing same-account confirmation that the user dismissed", () => {
    expect(shouldRestorePendingConfirmation("user-a", "user-a")).toBe(false);
    expect(shouldRestorePendingConfirmation("user-a", null)).toBe(true);
    expect(shouldRestorePendingConfirmation(null, "user-a")).toBe(false);
  });

  it("restores pending confirmations hidden when their reference was dismissed", () => {
    expect(shouldShowRestoredConfirmation("cedi_ref_a", "cedi_ref_a")).toBe(false);
    expect(shouldShowRestoredConfirmation("cedi_ref_b", "cedi_ref_a")).toBe(true);
    expect(shouldShowRestoredConfirmation("cedi_ref_a", null)).toBe(true);
  });
});
