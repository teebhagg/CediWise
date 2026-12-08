import { adjustBudgetSplit, collectFixedEditAllocationAmounts, findAllocationOverflow } from "../adjustBudgetSplit";
import type { BudgetSplit } from "../resolveBudgetSplit";

const split: BudgetSplit = { needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2 };

describe("adjustBudgetSplit", () => {
  it("moves five points from Wants to Needs and preserves the total", () => {
    const result = adjustBudgetSplit(split, "needs", "increase");

    expect(result).toEqual({ needsPct: 0.55, wantsPct: 0.25, savingsPct: 0.2 });
    expect(result.needsPct + result.wantsPct + result.savingsPct).toBe(1);
  });

  it("moves five points from Savings to Wants when Savings is reduced", () => {
    const result = adjustBudgetSplit(split, "savings", "decrease");

    expect(result).toEqual({ needsPct: 0.5, wantsPct: 0.35, savingsPct: 0.15 });
    expect(result.needsPct + result.wantsPct + result.savingsPct).toBe(1);
  });

  it("does not change the allocation when the balancing category has less than five points", () => {
    const lowWants = { needsPct: 0.7, wantsPct: 0.02, savingsPct: 0.28 };

    expect(adjustBudgetSplit(lowWants, "needs", "increase")).toBe(lowWants);
  });

  it("rounds fractional source splits to a whole-percent total before editing", () => {
    const fractional = { needsPct: 0.333, wantsPct: 0.333, savingsPct: 0.334 };
    const result = adjustBudgetSplit(fractional, "needs", "increase");

    expect(result).toEqual({ needsPct: 0.38, wantsPct: 0.28, savingsPct: 0.34 });
    expect(result.needsPct + result.wantsPct + result.savingsPct).toBe(1);
  });
});

describe("findAllocationOverflow", () => {
  it("blocks fixed category limits that exceed the selected bucket share", () => {
    expect(findAllocationOverflow(1000, split, [{ bucket: "wants", amount: 301 }])).toMatch(/Wants allocations exceed/);
  });

  it("accepts fixed limits within all selected bucket shares", () => {
    expect(findAllocationOverflow(1000, split, [
      { bucket: "needs", amount: 500 },
      { bucket: "wants", amount: 300 },
      { bucket: "savings", amount: 200 },
    ])).toBeNull();
  });
});

describe("collectFixedEditAllocationAmounts", () => {
  it("does not treat automatically distributed category limits as fixed during an edit", () => {
    const fixed = collectFixedEditAllocationAmounts([], [
      { id: "rent", name: "Rent", bucket: "needs", limitAmount: 500, manualOverride: false },
      { id: "food", name: "Food", bucket: "wants", limitAmount: 300, manualOverride: false },
      { id: "savings", name: "Savings", bucket: "savings", limitAmount: 200, manualOverride: false },
    ]);
    expect(fixed).toEqual([]);
    expect(findAllocationOverflow(1000, { needsPct: 0.45, wantsPct: 0.35, savingsPct: 0.2 }, fixed)).toBeNull();
  });

  it("uses proposed AI limits in place of matching existing fixed limits", () => {
    expect(collectFixedEditAllocationAmounts(
      [{ name: "Rent", bucket: "needs", limit: 350 }],
      [
        { id: "rent", name: "Rent", bucket: "needs", limitAmount: 500, manualOverride: true },
        { id: "food", name: "Food", bucket: "needs", limitAmount: 100, manualOverride: true },
      ],
    )).toEqual([
      { bucket: "needs", amount: 100 },
      { bucket: "needs", amount: 350 },
    ]);
  });

  it("preflights the edited monthly reservation instead of the stale category limit", () => {
    const fixed = collectFixedEditAllocationAmounts([], [
      { id: "rent", name: "Rent", bucket: "needs", limitAmount: 217, manualOverride: true },
    ], [
      { name: "Rent", bucket: "needs", categoryId: "rent", monthlyAmount: (200 * 52) / 12 },
    ]);

    expect(findAllocationOverflow(1000, split, fixed)).toMatch(/Needs allocations exceed/);
  });
});
