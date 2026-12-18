import { calculatePayeSsnit, payeBandsFromTaxConfig } from "../paye-ssnit";
import { GHANA_TAX_FALLBACK_2026 } from "@/utils/taxSync";

describe("calculatePayeSsnit", () => {
  it("calculates SSNIT at 5.5% for gross salary", () => {
    const result = calculatePayeSsnit({ grossSalary: 1000 });
    expect(result.ssnitAmount).toBe(55);
    expect(result.ssnitRate).toBe(0.055);
  });

  it("caps SSNIT at the 2026 maximum insurable earnings", () => {
    const result = calculatePayeSsnit({ grossSalary: 70_000 });
    expect(result.ssnitAmount).toBe(3_795);
  });

  it("accepts a cap for a specifically selected historical rule version", () => {
    const result = calculatePayeSsnit({ grossSalary: 70_000, ssnitMonthlyCap: 60_000 });
    expect(result.ssnitAmount).toBe(3_300);
  });

  it("calculates chargeable income as gross minus SSNIT", () => {
    const result = calculatePayeSsnit({ grossSalary: 1000 });
    expect(result.chargeableIncome).toBe(945);
  });

  it("rounds SSNIT before PAYE for fractional salaries and supports no SSNIT", () => {
    const withSsnit = calculatePayeSsnit({ grossSalary: 1000.1 });
    expect(withSsnit.ssnitAmount).toBe(55.01);
    expect(withSsnit.chargeableIncome).toBe(945.09);
    expect(withSsnit.payeAmount).toBe(44.99);
    expect(withSsnit.netSalary).toBe(900.1);

    const withoutSsnit = calculatePayeSsnit({ grossSalary: 1000.1, ssnitRate: 0 });
    expect(withoutSsnit.ssnitAmount).toBe(0);
    expect(withoutSsnit.payeAmount).toBe(54.62);
    expect(withoutSsnit.netSalary).toBe(945.48);
  });

  it.each([[73, 4.02], [609, 33.5]])("rounds exact half-cent SSNIT ties half up for GHS %s", (grossSalary, ssnitAmount) => {
    const result = calculatePayeSsnit({ grossSalary });
    expect(result.ssnitAmount).toBe(ssnitAmount);
    expect(result.payeAmount).toBe(0);
  });

  it("calculates PAYE from integer-pesewa chargeable income at a half-cent tie", () => {
    const result = calculatePayeSsnit({ grossSalary: 622.54 });
    expect(result.ssnitAmount).toBe(34.24);
    expect(result.chargeableIncome).toBe(588.3);
    expect(result.payeAmount).toBe(0.02);
  });

  it("applies 0% PAYE for chargeable income through the current 588 threshold", () => {
    const result = calculatePayeSsnit({ grossSalary: 620 });
    expect(result.payeAmount).toBe(0);
  });

  it("applies 5% to chargeable income above 588 and through 668", () => {
    const result = calculatePayeSsnit({ grossSalary: 668, ssnitRate: 0 });
    expect(result.chargeableIncome).toBe(668);
    expect(result.payeAmount).toBe(4);
  });

  it.each([
    [587, 0],
    [588, 0],
    [589, 0.05],
    [667, 3.95],
    [668, 4],
    [669, 4.1],
    [767, 13.9],
    [768, 14],
    [769, 14.18],
    [3667, 521.33],
    [3668, 521.5],
    [3669, 521.75],
    [19667, 4521.25],
    [19668, 4521.5],
    [19669, 4521.8],
    [49999, 13620.8],
    [50000, 13621.1],
    [50001, 13621.45],
  ])("matches the GRA marginal-band boundary at GH₵%s", (salary, tax) => {
    const result = calculatePayeSsnit({ grossSalary: salary, ssnitRate: 0 });
    expect(result.payeAmount).toBeCloseTo(tax, 2);
  });

  it("applies the 35% marginal rate above GH₵50,000 chargeable income", () => {
    const result = calculatePayeSsnit({ grossSalary: 60_000, ssnitRate: 0 });
    expect(result.payeAmount).toBeCloseTo(13_621.1 + 10_000 * 0.35, 2);
  });

  it("calculates net salary correctly", () => {
    const result = calculatePayeSsnit({ grossSalary: 2000 });
    expect(result.netSalary).toBe(result.grossSalary - result.totalDeductions);
  });

  it("supports custom SSNIT rate", () => {
    const result = calculatePayeSsnit({ grossSalary: 1000, ssnitRate: 0 });
    expect(result.ssnitAmount).toBe(0);
    expect(result.chargeableIncome).toBe(1000);
  });

  it("supports custom PAYE bands", () => {
    const result = calculatePayeSsnit({
      grossSalary: 1000,
      ssnitRate: 0,
      payeBands: [{ min: 0, max: 1000, rate: 0.1 }],
    });
    expect(result.payeAmount).toBe(100);
  });

  it("converts the shared tax config bands without changing existing calculations", () => {
    const config = GHANA_TAX_FALLBACK_2026;
    const dynamic = calculatePayeSsnit({
      grossSalary: 50_001,
      ssnitRate: config.employee_ssnit_rate,
      ssnitMonthlyCap: config.ssnit_monthly_cap,
      payeBands: payeBandsFromTaxConfig(config),
    });
    const bundled = calculatePayeSsnit({ grossSalary: 50_001 });
    expect(dynamic).toEqual(bundled);
  });
});
