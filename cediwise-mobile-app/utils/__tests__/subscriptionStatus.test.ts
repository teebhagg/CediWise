import { getSubscriptionDisplayState } from "../subscriptionStatus";

describe("getSubscriptionDisplayState", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");

  it.each([
    ["trial", "Free trial"],
    ["pending_payment", "Payment pending"],
    ["grace_period", "In grace period"],
    ["expired", "Expired"],
    ["cancelled", "Cancelled"],
  ])("maps %s to a user-facing state", (status, label) => {
    expect(getSubscriptionDisplayState({ status, cancelAtPeriodEnd: false, periodEnd: null, now }).label).toBe(label);
  });

  it("shows cancelled at period end with a continuation action", () => {
    expect(getSubscriptionDisplayState({ status: "active", cancelAtPeriodEnd: true, periodEnd: null, now })).toEqual({
      label: "Cancelled at period end",
      recoveryAction: "Choose a plan before access ends to continue without interruption.",
    });
  });

  it("distinguishes an upcoming renewal from an active plan", () => {
    expect(getSubscriptionDisplayState({ status: "active", cancelAtPeriodEnd: false, periodEnd: "2026-12-04T00:00:00Z", paymentPreference: "card", now }).label).toBe("Renewal due soon");
    expect(getSubscriptionDisplayState({ status: "active", cancelAtPeriodEnd: false, periodEnd: "2026-12-20T00:00:00Z", now }).label).toBe("Active");
  });

  it("asks MoMo subscribers to renew manually instead of implying automatic billing", () => {
    expect(getSubscriptionDisplayState({
      status: "active",
      cancelAtPeriodEnd: false,
      periodEnd: "2026-12-04T00:00:00Z",
      paymentPreference: "momo",
      now,
    })).toEqual({
      label: "MoMo renewal due soon",
      recoveryAction: "Make your MoMo renewal payment by the date shown to keep access.",
    });
  });

  it("does not assume automatic renewal when the payment method is unavailable", () => {
    expect(getSubscriptionDisplayState({
      status: "active",
      cancelAtPeriodEnd: false,
      periodEnd: "2026-12-04T00:00:00Z",
      now,
    }).label).toBe("Renewal due soon");
  });

  it("does not promise automatic card renewal for the one-time checkout flow", () => {
    expect(getSubscriptionDisplayState({
      status: "active",
      cancelAtPeriodEnd: false,
      periodEnd: "2026-12-04T00:00:00Z",
      paymentPreference: "card",
      now,
    }).recoveryAction).toBe("Complete the renewal payment by the date shown to keep access.");
  });
});
