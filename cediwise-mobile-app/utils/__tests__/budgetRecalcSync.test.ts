import { readFileSync } from "fs";
import { join } from "path";
import type { BudgetCategory, BudgetCycle, BudgetState, RecurringExpense } from "../../types/budget";
import { getCategoriesToSync, recalculateBudgetFromAllocations } from "../budgetRecalc";
import { toMonthlyEquivalentAmount } from "../recurringHelpers";

const cycle = (id: string, startDate: string, endDate: string) =>
  ({ id, userId: "u", startDate, endDate, paydayDay: 25, needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2 }) as BudgetCycle;

const oldCycle = cycle("old", "2026-11-15", "2026-12-14");
const newCycle = cycle("new", "2026-11-25", "2026-12-24");

const oldCategory = {
  id: "old-cat", userId: "u", cycleId: "old", bucket: "needs", name: "Rent",
  limitAmount: 100, manualOverride: true,
} as BudgetCategory;

const rent = {
  id: "r1", userId: "u", name: "Rent", amount: 500, frequency: "monthly", bucket: "needs",
  startDate: "2020-01-01", isActive: true, autoAllocate: true,
} as RecurringExpense;

/** What storage holds straight after setup: a new cycle with no categories yet. */
const justSetUp = {
  userId: "u",
  cycles: [newCycle, oldCycle],
  categories: [oldCategory],
  incomeSources: [{ id: "i", userId: "u", name: "Salary", type: "primary", amount: 5000, applyDeductions: false }],
  transactions: [],
} as unknown as BudgetState;

describe("recalculateBudgetFromAllocations", () => {
  it("gives a newly created recurring category its limit on the first pass", () => {
    const next = recalculateBudgetFromAllocations(justSetUp, { recurringExpenses: [rent] });
    const created = next.categories.filter((c) => c.cycleId === "new");

    expect(created).toHaveLength(1);
    expect(created[0].limitAmount).toBe(500);
  });

  it("converts a weekly recurring expense to its monthly limit", () => {
    const weekly = { ...rent, amount: 120, frequency: "weekly" } as RecurringExpense;
    const next = recalculateBudgetFromAllocations(justSetUp, { recurringExpenses: [weekly] });

    expect(next.categories.find((c) => c.cycleId === "new")?.limitAmount).toBeCloseTo(
      toMonthlyEquivalentAmount(120, "weekly"),
      2,
    );
  });
});

describe("getCategoriesToSync", () => {
  it("returns categories created for the newest cycle during recalculation", () => {
    const next = recalculateBudgetFromAllocations(justSetUp, { recurringExpenses: [rent] });
    const toSync = getCategoriesToSync(justSetUp, next);

    expect(toSync).toHaveLength(1);
    expect(toSync[0]).toMatchObject({ cycleId: "new", name: "Rent", limitAmount: 500 });
  });

  it("skips categories whose limit did not change", () => {
    const next = recalculateBudgetFromAllocations(justSetUp, { recurringExpenses: [rent] });
    expect(getCategoriesToSync(next, next)).toEqual([]);
  });

  it("returns a category whose limit changed, and ignores older cycles", () => {
    const before = { ...justSetUp, categories: [oldCategory, { ...oldCategory, id: "new-cat", cycleId: "new" }] };
    const after = { ...before, categories: before.categories.map((c) => ({ ...c, limitAmount: 250 })) };

    expect(getCategoriesToSync(before, after).map((c) => c.id)).toEqual(["new-cat"]);
  });
});

describe("income changes", () => {
  const flexible = {
    id: "flex", userId: "u", cycleId: "new", bucket: "wants", name: "Dining Out",
    limitAmount: 0, manualOverride: false,
  } as BudgetCategory;
  const options = { recurringExpenses: [rent] };
  /** A budget whose limits are already up to date for a 5,000 salary. */
  const settled = recalculateBudgetFromAllocations(
    { ...justSetUp, categories: [oldCategory, flexible] },
    options,
  );
  const withSalary = (amount: number) => ({
    ...settled,
    incomeSources: settled.incomeSources.map((s) => ({ ...s, amount })),
  });

  it("uploads nothing when the salary is saved unchanged", () => {
    const next = recalculateBudgetFromAllocations(withSalary(5000), options);
    expect(getCategoriesToSync(settled, next)).toEqual([]);
  });

  it("uploads only the categories whose limit moved with the salary", () => {
    const next = recalculateBudgetFromAllocations(withSalary(6000), options);
    expect(getCategoriesToSync(settled, next).map((c) => c.name)).toEqual(["Dining Out"]);
  });

  it("adding and updating income upload changed categories only", () => {
    const hook = readFileSync(join(__dirname, "../../hooks/useBudget.ts"), "utf8");
    const section = (from: string, to: string) =>
      hook.slice(hook.indexOf(`const ${from} = useCallback`), hook.indexOf(`const ${to} = useCallback`));

    for (const body of [
      section("addIncomeSource", "updateIncomeSource"),
      section("updateIncomeSource", "deleteIncomeSource"),
    ]) {
      expect(body).toContain("getCategoriesToSync(current, next)");
    }
  });
});
