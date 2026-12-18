import { suggestionButtonLabel, suggestionQuestion } from "@/utils/smeSuggestionCopy";
import type { RecurringPattern } from "@/utils/smeRecurringPatterns";

const base: RecurringPattern = {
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

describe("suggestionQuestion", () => {
  it("gives the evidence in one short line", () => {
    expect(suggestionQuestion(base)).toBe("Coke crates: 4 times in 60 days, about GH₵240 each. Add another?");
  });

  it("keeps decimals only when the amount has them", () => {
    expect(suggestionQuestion({ ...base, medianAmount: 120.5 })).toContain("about GH₵120.50 each");
  });

  it("stays within 15 words", () => {
    const q = suggestionQuestion({ ...base, description: "Diesel for the generator at the market yard" });
    expect(q.split(/\s+/).length).toBeLessThanOrEqual(15);
  });
});

describe("suggestionButtonLabel", () => {
  it.each([
    [{ description: "coke crates", type: "expense" as const }, "Add Coke Crates Expense"],
    [{ description: "shop sales", type: "income" as const }, "Add Shop Sales"],
    [{ description: "Market sale", type: "income" as const }, "Add Market Sale"],
  ])("labels %j", (over, expected) => {
    expect(suggestionButtonLabel({ ...base, ...over })).toBe(expected);
  });
});
