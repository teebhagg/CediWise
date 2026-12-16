import { compareDebtStrategies } from "@/utils/debtStrategy";

const debt = (name: string, remainingAmount: number, monthlyPayment: number, interestRate: number, extra: object = {}) =>
  ({ name, remainingAmount, monthlyPayment, interestRate, isActive: true, loanType: "reducing_balance", interestRatePeriod: "monthly", ...extra }) as never;

describe("compareDebtStrategies", () => {
  it("matches the closed-form payoff for one loan", () => {
    // n = -ln(1 - rB/P) / ln(1 + r) = 10.59 for B=1000, r=1%, P=100.
    const { avalanche } = compareDebtStrategies([debt("A", 1000, 100, 1)], 0);
    expect(avalanche?.months).toBe(11);
    expect(avalanche?.interest).toBeGreaterThan(58);
    expect(avalanche?.interest).toBeLessThan(60);
  });

  it("treats an annual rate as one twelfth per month", () => {
    const monthly = compareDebtStrategies([debt("A", 1000, 100, 1)], 0);
    const annual = compareDebtStrategies([debt("A", 1000, 100, 12, { interestRatePeriod: "annual" })], 0);
    expect(annual.avalanche).toEqual(monthly.avalanche);
  });

  it("targets the smallest balance or the highest rate", () => {
    const result = compareDebtStrategies([debt("small cheap", 500, 50, 1), debt("big dear", 3000, 150, 5)], 100);
    expect(result.snowball?.firstTarget).toBe("small cheap");
    expect(result.avalanche?.firstTarget).toBe("big dear");
    expect(result.cheaper).toBe("avalanche");
  });

  it("names no winner when a debt lacks a comparable cost", () => {
    const result = compareDebtStrategies([debt("A", 1000, 100, 1), debt("flat", 1000, 100, 1, { loanType: "flat_rate" })], 0);
    expect(result.excluded).toEqual(["flat"]);
    expect(result.cheaper).toBeNull();
    expect(result.avalanche).not.toBeNull();
  });

  it("gives no result when the payments never clear the interest", () => {
    expect(compareDebtStrategies([debt("A", 1000, 5, 1)], 0).avalanche).toBeNull();
  });
});
