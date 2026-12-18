import { getInclusiveCycleDays, prorateMonthlyIncomeForCycle } from "../budgetCycleRollover";
import { calculateRolloverAmount } from "../vaultCalculator";

describe("budget cycle income proration", () => {
  it("counts both endpoints, including leap days", () => {
    expect(getInclusiveCycleDays("2024-02-14", "2024-02-29")).toBe(16);
    expect(getInclusiveCycleDays("2025-02-14", "2025-02-28")).toBe(15);
  });

  it.each([
    ["2026-01-01", "2026-01-14", 3100, 1425.7555847579501],
    ["2026-01-01", "2026-01-30", 3000, 2956.636005256242],
    ["2026-01-01", "2026-01-31", 3000, 3055.1905387659657],
  ])("prorates %s through %s", (startDate, endDate, monthlyIncome, expected) => {
    expect(prorateMonthlyIncomeForCycle(Number(monthlyIncome), String(startDate), String(endDate))).toBeCloseTo(expected, 8);
  });

  it("keeps the legacy manual-rollover rounding contract", () => {
    const proratedIncome = prorateMonthlyIncomeForCycle(1000, "2026-01-01", "2026-01-14");
    expect(calculateRolloverAmount(proratedIncome, "459.916")).toBe(0);
  });

  it.each([
    ["2026-02-29", "2026-03-01"],
    ["2026/01/01", "2026-01-31"],
    ["2026-02-01", "2026-01-31"],
  ])("rejects invalid date range %s to %s", (startDate, endDate) => {
    expect(() => getInclusiveCycleDays(startDate, endDate)).toThrow(RangeError);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])("rejects invalid monthly income %s", (income) => {
    expect(() => prorateMonthlyIncomeForCycle(income, "2026-01-01", "2026-01-31")).toThrow(RangeError);
  });
});
