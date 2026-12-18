import { computeGhanaTax2026Monthly } from "../ghanaTax";
import { GHANA_TAX_FALLBACK_2026 } from "../taxSync";

describe("computeGhanaTax2026Monthly", () => {
  // ── SSNIT Deductions ────────────────────────────────────────────────
  it("calculates SSNIT at 5.5% of gross", () => {
    const result = computeGhanaTax2026Monthly(1000);
    expect(result.ssnit).toBeCloseTo(55, 2);
  });

  it("caps SSNIT at maximum insurable earnings", () => {
    // Monthly cap = 69,000 * 0.055 = 3,795
    const result = computeGhanaTax2026Monthly(100_000);
    expect(result.ssnit).toBeCloseTo(69_000 * 0.055, 2);
  });

  it("handles SSNIT below cap", () => {
    const result = computeGhanaTax2026Monthly(5000);
    expect(result.ssnit).toBeCloseTo(5000 * 0.055, 2);
  });

  // ── PAYE Brackets ──────────────────────────────────────────────────
  it("applies 0% PAYE for chargeable income within first band (490)", () => {
    // Gross 500 → SSNIT = 27.50 → chargeable = 472.50 (< 490)
    const result = computeGhanaTax2026Monthly(500);
    expect(result.paye).toBe(0);
  });

  it("keeps PAYE at 0% when SSNIT-adjusted income stays below GH₵588", () => {
    // Gross 600 → SSNIT = 33 → chargeable = 567, still within the 0% band.
    const result = computeGhanaTax2026Monthly(600);
    expect(result.paye).toBe(0);
  });

  it("applies progressive bands for higher income", () => {
    // Gross 2000 → SSNIT = 110 → chargeable = 1890
    // Chargeable income 1,890: 80 * 5% + 100 * 10% + 1,122 * 17.5% = 210.35.
    const result = computeGhanaTax2026Monthly(2000);
    expect(result.paye).toBe(210.35);
  });

  it.each([
    [588, 0],
    [668, 4],
    [768, 14],
    [3668, 521.5],
    [19668, 4521.5],
    [50000, 13621.1],
    [50001, 13621.45],
  ])("matches the official band boundary at GH₵%s", (salary, tax) => {
    const config = {
      ...GHANA_TAX_FALLBACK_2026,
      employee_ssnit_rate: 0,
    };
    expect(computeGhanaTax2026Monthly(salary, config).paye).toBeCloseTo(tax, 2);
  });

  // ── Net Take-Home ──────────────────────────────────────────────────
  it("calculates net take-home = gross - ssnit - paye", () => {
    const result = computeGhanaTax2026Monthly(3000);
    expect(result.netTakeHome).toBeCloseTo(
      3000 - result.ssnit - result.paye,
      2
    );
  });

  it("net take-home is always >= 0", () => {
    const result = computeGhanaTax2026Monthly(1);
    expect(result.netTakeHome).toBeGreaterThanOrEqual(0);
  });

  // ── Edge Cases ─────────────────────────────────────────────────────
  it("returns zeros for 0 salary", () => {
    const result = computeGhanaTax2026Monthly(0);
    expect(result.ssnit).toBe(0);
    expect(result.nhifTransfer).toBe(0);
    expect(result.paye).toBe(0);
    expect(result.netTakeHome).toBe(0);
  });

  it("treats negative salary as 0", () => {
    const result = computeGhanaTax2026Monthly(-5000);
    expect(result.ssnit).toBe(0);
    expect(result.nhifTransfer).toBe(0);
    expect(result.paye).toBe(0);
    expect(result.netTakeHome).toBe(0);
  });

  it("treats NaN salary as 0", () => {
    const result = computeGhanaTax2026Monthly(NaN);
    expect(result.ssnit).toBe(0);
    expect(result.nhifTransfer).toBe(0);
    expect(result.paye).toBe(0);
    expect(result.netTakeHome).toBe(0);
  });

  it("treats Infinity salary as 0", () => {
    const result = computeGhanaTax2026Monthly(Infinity);
    expect(result.ssnit).toBe(0);
    expect(result.nhifTransfer).toBe(0);
    expect(result.paye).toBe(0);
    expect(result.netTakeHome).toBe(0);
  });

  // ── Informational NHIF allocation ───────────────────────────────────
  it("calculates the first-tier NHIF transfer at 2.5% of insurable earnings", () => {
    const result = computeGhanaTax2026Monthly(5000);
    expect(result.nhifTransfer).toBeCloseTo(125, 2); // 5000 * 0.025
  });

  it("caps the NHIF transfer at maximum insurable earnings", () => {
    // Monthly cap = 69,000 * 0.025 = 1,725
    const result = computeGhanaTax2026Monthly(100_000);
    expect(result.nhifTransfer).toBeCloseTo(69_000 * 0.025, 2);
  });

  it("does not subtract the NHIF allocation a second time from take-home pay", () => {
    const result = computeGhanaTax2026Monthly(3000);
    expect(result.netTakeHome).toBeCloseTo(
      3000 - result.ssnit - result.paye,
      2
    );
  });

  it("uses the same insurable earnings cap for the NHIF transfer and SSNIT", () => {
    const below = computeGhanaTax2026Monthly(10_000);
    const above = computeGhanaTax2026Monthly(80_000);
    expect(below.nhifTransfer).toBeCloseTo(10_000 * 0.025, 2);
    expect(above.nhifTransfer).toBeCloseTo(69_000 * 0.025, 2);
  });

  it("respects the configured NHIF transfer rate", () => {
    const customConfig = {
      ...GHANA_TAX_FALLBACK_2026,
      nhif_transfer_rate: 0.03,
    };
    const result = computeGhanaTax2026Monthly(5000, customConfig);
    expect(result.nhifTransfer).toBeCloseTo(150, 2); // 5000 * 0.03
  });

  // ── Custom Config ──────────────────────────────────────────────────
  it("uses custom TaxConfig when provided", () => {
    const customConfig = {
      employee_ssnit_rate: 0.1,
      ssnit_monthly_cap: 50_000,
      nhif_transfer_rate: 0.025,
      paye_brackets: [
        { band_width: 500, rate: 0 },
        { band_width: null, rate: 0.2 },
      ],
    };
    const result = computeGhanaTax2026Monthly(1000, customConfig);
    expect(result.ssnit).toBeCloseTo(100, 2); // 10% of 1000
    expect(result.nhifTransfer).toBeCloseTo(25, 2); // 2.5% of 1000
    // chargeable = 900, first 500 at 0%, remaining 400 at 20% = 80
    expect(result.paye).toBeCloseTo(80, 2);
    expect(result.netTakeHome).toBeCloseTo(820, 2);
  });

  it("defaults to GHANA_TAX_FALLBACK_2026 config", () => {
    const withDefault = computeGhanaTax2026Monthly(1000);
    const withExplicit = computeGhanaTax2026Monthly(
      1000,
      GHANA_TAX_FALLBACK_2026
    );
    expect(withDefault).toEqual(withExplicit);
  });

  it("rounds SSNIT before calculating PAYE for fractional salaries", () => {
    const result = computeGhanaTax2026Monthly(1000.1);
    expect(result.ssnit).toBe(55.01);
    expect(result.paye).toBe(44.99);
    expect(result.netTakeHome).toBe(900.1);
  });

  it.each([[73, 4.02], [609, 33.5]])("rounds exact half-cent SSNIT ties half up for GHS %s", (gross, ssnit) => {
    expect(computeGhanaTax2026Monthly(gross).ssnit).toBe(ssnit);
  });

  it("calculates PAYE from integer-pesewa chargeable income at a half-cent tie", () => {
    const result = computeGhanaTax2026Monthly(622.54);
    expect(result.ssnit).toBe(34.24);
    expect(result.paye).toBe(0.02);
    expect(result.netTakeHome).toBe(588.28);
  });
});
