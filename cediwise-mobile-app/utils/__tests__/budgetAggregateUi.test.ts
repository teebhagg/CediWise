import { getExactCategoryCycleChartData, getExactPriorCycleCategorySpend, hasCompleteBudgetCycleHistory, mapBudgetInsightsToRangeData } from "../budgetAggregateUi";
import type { BudgetCycleAggregate, BudgetInsights } from "../budgetAggregateApi";
import type { BudgetCycle } from "../../types/budget";

describe("budget aggregate UI helpers", () => {
  it("requires complete history to cover the cycle and no pending writes", () => {
    const coverage = { state: "complete" as const, revision: "4", windowStart: "2026-01-01" };
    const transactions = [{ id: "tx-1", cycleId: "cycle-1" }];
    expect(hasCompleteBudgetCycleHistory(coverage, "cycle-1", "2026-02-01", 0, transactions, ["tx-1"])).toBe(true);
    expect(hasCompleteBudgetCycleHistory(coverage, "cycle-1", "2025-12-01", 0, transactions, ["tx-1"])).toBe(false);
    expect(hasCompleteBudgetCycleHistory(coverage, "cycle-1", "2026-02-01", 1, transactions, ["tx-1"])).toBe(false);
    expect(hasCompleteBudgetCycleHistory({ ...coverage, state: "partial" }, "cycle-1", "2026-02-01", 0, transactions, ["tx-1"])).toBe(false);
    expect(hasCompleteBudgetCycleHistory(coverage, "cycle-1", "2026-02-01", 0, transactions, [])).toBe(false);
  });

  it("maps exact server insight values and category presentation metadata", () => {
    const serverData: BudgetInsights = {
      revision: "9",
      granularity: "month",
      series: { labels: ["Feb"], values: [10], maxValue: 10, avgValue: 10 },
      totalSpent: 10,
      spentWindowSpanDays: 28,
      averageLabel: "monthly average",
      dateRangeLabel: "Feb 2026",
      categoryBreakdown: [
        { categoryId: "cat-1", name: "Food", icon: null, colorIndex: 1, amount: 10, count: 1, percent: 100 },
        { categoryId: "cat-2", name: "Unlisted", icon: "invalid", colorIndex: 2, amount: 0, count: 0, percent: 0 },
      ],
    };
    const mapped = mapBudgetInsightsToRangeData(serverData, [{ id: "cat-1", name: "Food", icon: "UtensilsCrossed" }]);
    expect(mapped.totalSpent).toBe(10);
    expect(mapped.categoryBreakdown[0]).toMatchObject({ categoryId: "cat-1", icon: "UtensilsCrossed", count: 1, amount: 10 });
    expect(mapped.categoryBreakdown[1].icon).toBe("Wallet");
  });

  it("builds the category cycle chart only when every displayed cycle is exact at one revision", () => {
    const cycle = (id: string, startDate: string): BudgetCycle => ({
      id, userId: "user-1", startDate, endDate: startDate, paydayDay: 1,
      needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
      rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 },
      reallocationApplied: false, createdAt: startDate, updatedAt: startDate,
    });
    const cycles = [cycle("later", "2026-02-01"), cycle("earlier", "2026-01-01")];
    const categories = [
      { id: "current-food", cycleId: "later", bucket: "needs" as const, name: "Food", isArchived: false },
      { id: "prior-food", cycleId: "earlier", bucket: "needs" as const, name: "food", isArchived: false },
    ];
    const aggregate = (cycleId: string, amount: number): BudgetCycleAggregate => ({
      cycleId, total: amount, count: amount ? 1 : 0,
      buckets: { needs: amount, wants: 0, savings: 0 },
      categories: amount ? [{ bucket: "needs", categoryId: cycleId === "later" ? "current-food" : "prior-food", amount, count: 1 }] : [],
    });
    const currentCategory = { bucket: "needs" as const, name: "Food" };
    const exact = {
      earlier: { value: aggregate("earlier", 10), status: "exact" as const, revision: "8", checkedAt: "now" },
      later: { value: { ...aggregate("later", 0), categories: [] }, status: "empty" as const, revision: "8", checkedAt: "now" },
    };

    expect(getExactCategoryCycleChartData(cycles, categories, exact, currentCategory, "8")).toEqual([
      { label: "Jan", amount: 10 }, { label: "Feb", amount: 0 },
    ]);
    expect(getExactCategoryCycleChartData(cycles, categories, exact, currentCategory, null)).toBeNull();
    expect(getExactCategoryCycleChartData(cycles, categories, { ...exact, later: { ...exact.later, status: "stale" } }, currentCategory, "8")).toBeNull();
    expect(getExactCategoryCycleChartData(cycles, categories, exact, currentCategory, "9")).toBeNull();
  });

  it("matches prior cycle category identities by normalized bucket and name", () => {
    const categories = [
      { id: "current", cycleId: "new", bucket: "needs" as const, name: "Food", isArchived: false },
      { id: "prior", cycleId: "old", bucket: "needs" as const, name: " food ", isArchived: false },
      { id: "other", cycleId: "old", bucket: "wants" as const, name: "Food", isArchived: false },
    ];
    const aggregate: BudgetCycleAggregate = {
      cycleId: "old", total: 32, count: 2,
      buckets: { needs: 10, wants: 22, savings: 0 },
      categories: [
        { bucket: "needs", categoryId: "prior", amount: 10, count: 1 },
        { bucket: "wants", categoryId: "other", amount: 22, count: 1 },
      ],
    };
    const state = { value: aggregate, status: "exact" as const, revision: "4", checkedAt: "now" };
    expect(getExactPriorCycleCategorySpend(categories, "current", "old", state, "4")).toBe(10);
    expect(getExactPriorCycleCategorySpend(categories, "current", "old", state, "5")).toBeNull();
    expect(getExactPriorCycleCategorySpend(categories, "missing", "old", state, "4")).toBeNull();
  });
});
