import {
  canClearPriceConfirmationAfterCheckout,
  getConfirmationPlanRowKey,
  getSecondaryConfirmationAction,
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
