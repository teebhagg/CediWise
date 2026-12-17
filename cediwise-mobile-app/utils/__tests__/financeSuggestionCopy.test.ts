import { cedis, financeSuggestionCopy } from "@/utils/financeSuggestionCopy";
import type { FinanceSuggestion } from "@/utils/financeSuggestions";

const words = (s: string) => s.trim().split(/\s+/).length;

describe("cedis", () => {
  it.each([
    [240, "₵240"],
    [1234.5, "₵1,234.50"],
    [225.1, "₵225.10"],
    [0, "₵0"],
  ])("formats %p as %p", (amount, expected) => {
    expect(cedis(amount)).toBe(expected);
  });
});

describe("financeSuggestionCopy", () => {
  it("states the overspend in one line", () => {
    const copy = financeSuggestionCopy(
      { id: "limit:g", kind: "raise_limit", priority: 3, categoryId: "g", categoryName: "General", spent: 300.91, currentLimit: 225.1, newLimit: 320, over: true },
      { daysLeft: 8 },
    );
    expect(copy.question).toBe("General is over budget: ₵300.91 of ₵225.10. Raise to ₵320?");
    expect(copy.action).toBe("Raise General Limit");
  });

  it("states the near-limit usage with the days left", () => {
    const copy = financeSuggestionCopy(
      { id: "limit:f", kind: "raise_limit", priority: 2, categoryId: "f", categoryName: "Food", spent: 420, currentLimit: 500, newLimit: 430, over: false },
      { daysLeft: 9 },
    );
    expect(copy.question).toBe("Food: ₵420 of ₵500 used, 9 days left. Raise to ₵430?");
  });

  it("asks to record a payment that is due", () => {
    const copy = financeSuggestionCopy(
      { id: "payment-due:d", kind: "record_payment", priority: 3, debtId: "d", debtName: "R6 Test Loan", amount: 100, reason: "due" } as FinanceSuggestion,
      { daysLeft: 9 },
    );
    expect(copy).toEqual({ question: "R6 Test Loan payment of ₵100 is due soon. Record it?", action: "Record ₵100 Payment" });
  });

  it("names the interest rate on an extra payment", () => {
    const copy = financeSuggestionCopy(
      { id: "extra:d", kind: "record_payment", priority: 1, debtId: "d", debtName: "MTN loan", amount: 30, reason: "extra" },
      { daysLeft: 9, interestRate: 24 },
    );
    expect(copy.question).toBe("Pay ₵30 extra on MTN loan? Its interest is 24%.");
    expect(copy.action).toBe("Pay ₵30 Extra");
  });

  it.each([
    ["over", { id: "l", kind: "raise_limit", priority: 3, categoryId: "c", categoryName: "Transport and fuel costs", spent: 1234.56, currentLimit: 1000, newLimit: 1250, over: true }],
    ["near", { id: "l", kind: "raise_limit", priority: 2, categoryId: "c", categoryName: "Transport and fuel costs", spent: 900, currentLimit: 1000, newLimit: 910, over: false }],
  ] as const)("keeps the %s limit question within 15 words", (_, s) => {
    expect(words(financeSuggestionCopy(s as FinanceSuggestion, { daysLeft: 10 }).question)).toBeLessThanOrEqual(15);
  });
});
