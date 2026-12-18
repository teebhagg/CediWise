import { confirmExportAllowed } from "../expenseExportEntitlement";

describe("confirmExportAllowed (X2: share after downgrade)", () => {
  it("refuses the share when the fresh tier is free, even if the cached tier still says paid", () => {
    expect(confirmExportAllowed({ canExportExpenses: false }, true)).toBe(false);
  });

  it("allows the share when the fresh tier is paid", () => {
    expect(confirmExportAllowed({ canExportExpenses: true }, false)).toBe(true);
  });

  it("falls back to the cached tier only when no fresh tier is available", () => {
    expect(confirmExportAllowed(null, true)).toBe(true);
    expect(confirmExportAllowed(null, false)).toBe(false);
  });
});
