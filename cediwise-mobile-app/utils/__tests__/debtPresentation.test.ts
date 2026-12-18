import { formatDebtInterestRate } from "../debtPresentation";

describe("formatDebtInterestRate", () => {
  it("keeps a zero-interest debt visible without rendering a raw numeric child", () => {
    expect(formatDebtInterestRate(0)).toBe("0.0% entered");
  });

  it("formats a finite rate to one decimal place", () => {
    expect(formatDebtInterestRate(14.45)).toBe("14.5% entered");
  });

  it("omits a rate only when it is absent or invalid", () => {
    expect(formatDebtInterestRate(null)).toBeNull();
    expect(formatDebtInterestRate(undefined)).toBeNull();
    expect(formatDebtInterestRate(Number.NaN)).toBeNull();
  });
});
