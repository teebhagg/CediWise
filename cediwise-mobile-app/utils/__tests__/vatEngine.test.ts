import type { SMETransaction } from "@/types/sme";
import {
  calculateVAT,
  calculateModifiedTaxEstimate,
  extractVAT,
  MODIFIED_TAX_MAX_TURNOVER_GHS,
  MODIFIED_TAX_MIN_TURNOVER_GHS,
  VAT_THRESHOLD_GHS,
  computeRolling12MonthBusinessSales,
  computeRolling12MonthTurnover,
  getThresholdInfo,
} from "../vatEngine";

const transaction = (
  transactionDate: string,
  amount: number,
  type: SMETransaction["type"] = "income",
  overrides: Partial<SMETransaction> = {},
): SMETransaction => ({
  id: `${transactionDate}-${amount}-${type}`,
  userId: "qa-user",
  type,
  amount,
  description: "Synthetic VAT boundary fixture",
  category: "Sales",
  transactionDate,
  paymentMethod: "cash",
  vatApplicable: true,
  vatAmount: 0,
  notes: null,
  createdAt: `${transactionDate}T12:00:00.000Z`,
  updatedAt: `${transactionDate}T12:00:00.000Z`,
  ...overrides,
});

describe("computeRolling12MonthTurnover", () => {
  it("includes the trailing date window and excludes expenses and future dates", () => {
    const transactions = [
      transaction("2025-11-26", 100),
      transaction("2025-11-25", 1_000),
      transaction("2026-06-01", 200),
      transaction("2026-11-27", 3_000),
      transaction("2026-11-26", 50, "expense"),
    ];

    expect(computeRolling12MonthTurnover(transactions, "2026-11-26")).toBe(300);
  });

  it("clamps a leap-day window to the last day of February", () => {
    const transactions = [
      transaction("2025-02-28", 10),
      transaction("2025-02-27", 100),
      transaction("2026-02-28", 20),
    ];

    expect(computeRolling12MonthTurnover(transactions, "2026-02-28")).toBe(30);
  });

  it("excludes VAT and levies from the taxable-supply turnover value", () => {
    const vatInclusiveSale = transaction("2026-01-01", 120, "income", {
      vatApplicable: true,
      vatAmount: 20,
    });
    expect(computeRolling12MonthTurnover([vatInclusiveSale], "2026-11-26")).toBe(100);
  });

  it("does not count negative, non-finite, or malformed income values", () => {
    expect(computeRolling12MonthTurnover([
      transaction("2026-01-01", -1),
      transaction("2026-01-02", Number.NaN),
      transaction("not-a-date", 10),
      transaction("2026-02-31", 10),
    ], "2026-11-26")).toBe(0);
  });

  it("sums currency values in cents without floating-point threshold drift", () => {
    const sales = [100_000, 200_000.04, 300_000.04, 149_999.92]
      .map((amount, index) => transaction(`2026-01-0${index + 1}`, amount));

    expect(computeRolling12MonthTurnover(sales, "2026-11-26")).toBe(750_000);
  });
});

describe("getThresholdInfo", () => {
  it("does not call exact threshold turnover an exceedance", () => {
    const result = getThresholdInfo(VAT_THRESHOLD_GHS, "goods");
    expect(result.status).toBe("at_threshold");
    expect(result.percentage).toBe(100);
  });

  it("marks registration threshold only after turnover exceeds GHS 750,000", () => {
    expect(getThresholdInfo(VAT_THRESHOLD_GHS + 0.01, "goods").status).toBe("over_threshold");
  });

  it("keeps rounded display percentages from triggering early milestones", () => {
    const result = getThresholdInfo(449_999, "goods");
    expect(result.percentage).toBe(59);
    expect(result.status).toBe("ok");
  });

  it("applies the combined taxable-supplies threshold to services and mixed businesses", () => {
    for (const businessType of ["goods", "services", "mixed"] as const) {
      const result = getThresholdInfo(VAT_THRESHOLD_GHS + 0.01, businessType);
      expect(result.status).toBe("over_threshold");
      expect(result.message).toContain("Act 1177");
    }
  });

  it("keeps a cent-rounded exact MTS ceiling eligible despite float summation noise", () => {
    expect(calculateModifiedTaxEstimate(750_000.0000000001, true)).toBe(22_500);
  });

  it("labels recorded turnover as an estimate because supply tax treatment is not captured", () => {
    const result = getThresholdInfo(1, "services");
    expect(result.message).toContain("not classify exempt or zero-rated supplies");
  });
});

describe("calculateModifiedTaxEstimate", () => {
  it("estimates 3% of recorded annual turnover only after explicit eligibility confirmation", () => {
    expect(calculateModifiedTaxEstimate(50_000, false)).toBeNull();
    expect(calculateModifiedTaxEstimate(50_000, true)).toBe(1_500);
  });

  it("applies the published turnover boundaries", () => {
    expect(MODIFIED_TAX_MIN_TURNOVER_GHS).toBe(20_000);
    expect(MODIFIED_TAX_MAX_TURNOVER_GHS).toBe(750_000);
    expect(calculateModifiedTaxEstimate(20_000, true)).toBeNull();
    expect(calculateModifiedTaxEstimate(20_000.01, true)).toBe(600);
    expect(calculateModifiedTaxEstimate(750_000, true)).toBe(22_500);
    expect(calculateModifiedTaxEstimate(750_000.01, true)).toBeNull();
  });

  it("does not estimate for invalid turnover", () => {
    expect(calculateModifiedTaxEstimate(Number.NaN, true)).toBeNull();
    expect(calculateModifiedTaxEstimate(-1, true)).toBeNull();
  });
});

describe("VAT amount consistency", () => {
  it("uses the same rounded VAT amount for preview and extraction", () => {
    expect(calculateVAT(0.09, true)).toBe(extractVAT(0.09).vat);
    expect(calculateVAT(0.09, true)).toBe(0.02);
  });

  it("matches database decimal rounding at pesewa tie boundaries", () => {
    expect(extractVAT(0.69)).toEqual({ vat: 0.12, net: 0.57 });
  });

  it("keeps large exact cent amounts aligned with SQL decimal rounding", () => {
    expect(extractVAT(70368744177664.4)).toEqual({
      vat: 11728124029610.73,
      net: 58640620148053.67,
    });
  });
});

describe("computeRolling12MonthBusinessSales", () => {
  it("counts recorded gross sales without subtracting VAT fields", () => {
    const sale = transaction("2026-01-01", 120, "income", {
      vatApplicable: true,
      vatAmount: 20,
    });
    expect(computeRolling12MonthBusinessSales([sale], "2026-11-26")).toBe(120);
  });

  it("excludes expenses, out-of-window entries, future dates, and invalid values", () => {
    const transactions = [
      transaction("2025-11-26", 10),
      transaction("2025-11-25", 20),
      transaction("2026-06-01", 30),
      transaction("2026-11-27", 40),
      transaction("2026-11-26", 50, "expense"),
      transaction("2026-11-26", Number.POSITIVE_INFINITY),
    ];
    expect(computeRolling12MonthBusinessSales(transactions, "2026-11-26")).toBe(40);
  });
});
