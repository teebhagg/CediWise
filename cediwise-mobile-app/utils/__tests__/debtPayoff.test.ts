import {
  calculateLongestPrincipalOnlyPayoffMonths,
  calculatePrincipalOnlyPayoffDate,
  fromPesewas,
  toPesewas,
} from "../debtPayoff";

describe("calculatePrincipalOnlyPayoffDate", () => {
  it("calculates a principal-only horizon from monthly payment", () => {
    expect(
      calculatePrincipalOnlyPayoffDate(
        { remainingAmount: 1000, monthlyPayment: 300 },
        new Date(2026, 0, 15),
      ),
    ).toBe("2026-05-15");
  });

  it("clamps month-end dates instead of overflowing into the following month", () => {
    expect(
      calculatePrincipalOnlyPayoffDate(
        { remainingAmount: 1000, monthlyPayment: 500 },
        new Date(2026, 0, 31),
      ),
    ).toBe("2026-03-31");
  });

  it("returns null when a payoff date cannot be estimated", () => {
    expect(
      calculatePrincipalOnlyPayoffDate(
        { remainingAmount: 1000, monthlyPayment: 0 },
        new Date(2026, 0, 15),
      ),
    ).toBeNull();
    expect(
      calculatePrincipalOnlyPayoffDate(
        { remainingAmount: 0, monthlyPayment: 500 },
        new Date(2026, 0, 15),
      ),
    ).toBeNull();
  });

  it("keeps decimal balance arithmetic exact to one pesewa", () => {
    const remainder = toPesewas(0.3)! - toPesewas(0.1)!;
    expect(remainder).toBe(20);
    expect(fromPesewas(remainder)).toBe(0.2);
    expect(toPesewas(0.304)).toBeNull();
  });

  it("uses the longest individual schedule without assuming freed payments are redirected", () => {
    expect(calculateLongestPrincipalOnlyPayoffMonths([
      { remainingAmount: 1000, monthlyPayment: 10, repaymentFrequency: "monthly" },
      { remainingAmount: 100, monthlyPayment: 100, repaymentFrequency: "monthly" },
    ])).toBe(100);
  });

  it("returns no aggregate horizon when an active schedule is incomplete", () => {
    expect(calculateLongestPrincipalOnlyPayoffMonths([
      { remainingAmount: 100, monthlyPayment: 0, repaymentFrequency: "monthly" },
    ])).toBeNull();
  });
});
