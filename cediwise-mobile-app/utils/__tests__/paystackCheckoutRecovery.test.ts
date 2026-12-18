import {
  isPaystackCheckoutRecoveryDue,
  parsePendingPaystackCheckout,
  paystackCheckoutRecoveryKey,
  startPaystackCheckoutRecoveryAttempt,
} from "../paystackCheckoutRecovery";

describe("Paystack checkout recovery storage", () => {
  it("scopes pending references to a user", () => {
    expect(paystackCheckoutRecoveryKey("user-a", "cedi_ref-a")).not.toBe(paystackCheckoutRecoveryKey("user-b", "cedi_ref-a"));
    expect(paystackCheckoutRecoveryKey("user-a", "cedi_ref-a")).not.toBe(paystackCheckoutRecoveryKey("user-a", "cedi_ref-b"));
  });

  it("accepts only a server-style reference with a valid timestamp", () => {
    expect(parsePendingPaystackCheckout(JSON.stringify({
      reference: "cedi_test_reference",
      createdAt: "2026-12-02T00:00:00.000Z",
    }))).toEqual({
      reference: "cedi_test_reference",
      createdAt: "2026-12-02T00:00:00.000Z",
    });
    expect(parsePendingPaystackCheckout(JSON.stringify({ reference: "cw_legacy", createdAt: "2026-12-02T00:00:00.000Z" }))).toBeNull();
    expect(parsePendingPaystackCheckout(JSON.stringify({ reference: "cedi_bad_time", createdAt: "bad" }))).toBeNull();
    expect(parsePendingPaystackCheckout("invalid-json")).toBeNull();
  });

  it("throttles provider checks while leaving retries due after fifteen seconds", () => {
    const checkout = {
      reference: "cedi_test_reference",
      createdAt: "2026-12-02T00:00:00.000Z",
      lastAttemptAt: "2026-12-02T00:00:00.000Z",
      attemptCount: 1,
    };
    expect(isPaystackCheckoutRecoveryDue(checkout, Date.parse(checkout.lastAttemptAt) + 14_999)).toBe(false);
    expect(isPaystackCheckoutRecoveryDue(checkout, Date.parse(checkout.lastAttemptAt) + 15_000)).toBe(true);
    expect(isPaystackCheckoutRecoveryDue({ ...checkout, attemptCount: 2 }, Date.parse(checkout.lastAttemptAt) + 29_999)).toBe(false);
    expect(isPaystackCheckoutRecoveryDue({ ...checkout, attemptCount: 2 }, Date.parse(checkout.lastAttemptAt) + 30_000)).toBe(true);
  });

  it("increments the stored attempt count and timestamp", () => {
    const next = startPaystackCheckoutRecoveryAttempt({
      reference: "cedi_test_reference",
      createdAt: "2026-12-02T00:00:00.000Z",
      attemptCount: 2,
    }, new Date("2026-12-02T00:01:00.000Z"));
    expect(next).toEqual({
      reference: "cedi_test_reference",
      createdAt: "2026-12-02T00:00:00.000Z",
      lastAttemptAt: "2026-12-02T00:01:00.000Z",
      attemptCount: 3,
    });
  });
});
