import { parseSmePrefill, suggestionRouteParams } from "@/utils/smeSuggestionPrefill";
import type { RecurringPattern } from "@/utils/smeRecurringPatterns";

describe("suggestionRouteParams", () => {
  const pattern: RecurringPattern = {
    key: "expense:coke crates",
    type: "expense",
    description: "Coke crates",
    category: "Stock",
    count: 4,
    cadence: "weekly",
    windowDays: 60,
    medianAmount: 240,
    lastDate: "2026-12-10",
    lastPaymentMethod: "momo",
  };

  it("round-trips through parseSmePrefill", () => {
    expect(parseSmePrefill(suggestionRouteParams(pattern))).toEqual({
      type: "expense",
      description: "Coke crates",
      category: "Stock",
      amount: "240",
      paymentMethod: "momo",
    });
  });

  it("omits the payment method when the last entry had none", () => {
    const params = suggestionRouteParams({ ...pattern, lastPaymentMethod: null });
    expect(params).not.toHaveProperty("prefillPaymentMethod");
  });
});

describe("parseSmePrefill", () => {
  it("reads valid values", () => {
    expect(
      parseSmePrefill({
        prefillType: "expense",
        prefillDescription: "  Coke crates ",
        prefillCategory: "Stock",
        prefillAmount: "240.456",
        prefillPaymentMethod: "momo",
      }),
    ).toEqual({ type: "expense", description: "Coke crates", category: "Stock", amount: "240.46", paymentMethod: "momo" });
  });

  it("drops invalid values instead of guessing", () => {
    expect(
      parseSmePrefill({
        prefillType: "transfer",
        prefillDescription: "   ",
        prefillAmount: "-5",
        prefillPaymentMethod: "crypto",
      }),
    ).toEqual({});
  });

  it("rejects a numeric amount that is not a string route param", () => {
    expect(parseSmePrefill({ prefillAmount: 240 })).toEqual({});
  });

  it("caps long text", () => {
    expect(parseSmePrefill({ prefillDescription: "x".repeat(200) }).description).toHaveLength(80);
  });

  it("returns an empty object with no params", () => {
    expect(parseSmePrefill({})).toEqual({});
  });
});
