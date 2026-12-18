import { shouldInvalidatePreparedExpenseExport } from "../expenseExportEntitlement";

describe("prepared expense export entitlement", () => {
  it("keeps the preview while the latest tier check is unresolved", () => {
    expect(shouldInvalidatePreparedExpenseExport({
      hasPreparedExport: true,
      tierLoading: true,
      canExportExpenses: false,
    })).toBe(false);
  });

  it("keeps the preview while paid export access remains active", () => {
    expect(shouldInvalidatePreparedExpenseExport({
      hasPreparedExport: true,
      tierLoading: false,
      canExportExpenses: true,
    })).toBe(false);
  });

  it("invalidates a prepared preview once a resolved downgrade removes export access", () => {
    expect(shouldInvalidatePreparedExpenseExport({
      hasPreparedExport: true,
      tierLoading: false,
      canExportExpenses: false,
    })).toBe(true);
  });

  it("does nothing when there is no prepared export", () => {
    expect(shouldInvalidatePreparedExpenseExport({
      hasPreparedExport: false,
      tierLoading: false,
      canExportExpenses: false,
    })).toBe(false);
  });
});
