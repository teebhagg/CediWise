import { canClearPriceConfirmationAfterCheckout } from "../billingConfirmation";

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
