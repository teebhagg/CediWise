import type { BudgetState } from "../../types/budget";
import { recalculateBudgetFromAllocations } from "../budgetRecalc";

describe("recalculateBudgetFromAllocations archived categories", () => {
  it("does not allocate to or change limits on archived categories", () => {
    const state: BudgetState = {
      version: 1,
      userId: "user-1",
      prefs: {},
      incomeSources: [{
        id: "income-1", userId: "user-1", name: "Salary", type: "primary", amount: 1000,
        applyDeductions: false, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      }],
      cycles: [{
        id: "cycle-1", userId: "user-1", startDate: "2026-01-01", endDate: "2026-01-31", paydayDay: 1,
        needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
        rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false,
        createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      }],
      categories: [
        {
          id: "active", userId: "user-1", cycleId: "cycle-1", bucket: "needs", name: "Rent", limitAmount: 100,
          isCustom: false, sortOrder: 0, isArchived: false, manualOverride: false,
          createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "archived", userId: "user-1", cycleId: "cycle-1", bucket: "needs", name: "Old rent", limitAmount: 450,
          isCustom: true, sortOrder: 1, isArchived: true, manualOverride: true,
          createdAt: "2025-12-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      transactions: [],
      historyCoverage: { windowStart: "", windowEnd: "", state: "unverified" },
      historyStage: null,
      historyConfirmedIds: [],
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const result = recalculateBudgetFromAllocations(state);

    expect(result.categories.find((category) => category.id === "archived")?.limitAmount).toBe(450);
    expect(result.categories.find((category) => category.id === "active")?.limitAmount).toBe(500);
  });

  it("subtracts a locked AI category limit before distributing the remainder", () => {
    const state: BudgetState = {
      version: 1,
      userId: "user-1",
      prefs: {},
      incomeSources: [{
        id: "income-1", userId: "user-1", name: "Salary", type: "primary", amount: 1000,
        applyDeductions: false, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      }],
      cycles: [{
        id: "cycle-1", userId: "user-1", startDate: "2026-01-01", endDate: "2026-01-31", paydayDay: 1,
        needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
        rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false,
        createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      }],
      categories: [
        {
          id: "fixed-needs", userId: "user-1", cycleId: "cycle-1", bucket: "needs", name: "Rent", limitAmount: 100,
          isCustom: true, sortOrder: 0, isArchived: false, manualOverride: true,
          createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "auto-needs", userId: "user-1", cycleId: "cycle-1", bucket: "needs", name: "Food", limitAmount: 400,
          isCustom: false, sortOrder: 1, isArchived: false, manualOverride: false,
          createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      transactions: [],
      historyCoverage: { windowStart: "", windowEnd: "", state: "unverified" },
      historyStage: null,
      historyConfirmedIds: [],
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const result = recalculateBudgetFromAllocations(state);
    const needsTotal = result.categories
      .filter((category) => category.bucket === "needs" && !category.isArchived)
      .reduce((sum, category) => sum + category.limitAmount, 0);

    expect(result.categories.find((category) => category.id === "fixed-needs")?.limitAmount).toBe(100);
    expect(needsTotal).toBeCloseTo(500, 2);
  });

  it("caps historical blends at the remaining envelope after locked limits", () => {
    const state: BudgetState = {
      version: 1,
      userId: "user-1",
      prefs: {},
      incomeSources: [{
        id: "income-1", userId: "user-1", name: "Salary", type: "primary", amount: 1000,
        applyDeductions: false, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      }],
      cycles: ["2025-01", "2025-12"].map((date, index) => ({
        id: `history-${index}`, userId: "user-1", startDate: `${date}-01`, endDate: `${date}-28`, paydayDay: 1,
        needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
        rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false,
        createdAt: "2025-01-01T00:00:00.000Z", updatedAt: "2025-01-01T00:00:00.000Z",
      })).concat([{
        id: "cycle-1", userId: "user-1", startDate: "2026-01-01", endDate: "2026-01-31", paydayDay: 1,
        needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2,
        rolloverFromPrevious: { needs: 0, wants: 0, savings: 0 }, reallocationApplied: false,
        createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      }]),
      categories: [
        ...["history-0", "history-1"].flatMap((cycleId, index) => [
          {
            id: `food-${index}`, userId: "user-1", cycleId, bucket: "needs" as const, name: "Food", limitAmount: 800,
            isCustom: false, sortOrder: 0, isArchived: false, manualOverride: false,
            createdAt: "2025-01-01T00:00:00.000Z", updatedAt: "2025-01-01T00:00:00.000Z",
          },
          {
            id: `transport-${index}`, userId: "user-1", cycleId, bucket: "needs" as const, name: "Transport", limitAmount: 800,
            isCustom: false, sortOrder: 1, isArchived: false, manualOverride: false,
            createdAt: "2025-01-01T00:00:00.000Z", updatedAt: "2025-01-01T00:00:00.000Z",
          },
        ]),
        {
          id: "fixed-needs", userId: "user-1", cycleId: "cycle-1", bucket: "needs", name: "Rent", limitAmount: 100,
          isCustom: true, sortOrder: 0, isArchived: false, manualOverride: true,
          createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "auto-needs", userId: "user-1", cycleId: "cycle-1", bucket: "needs", name: "Food", limitAmount: 400,
          isCustom: false, sortOrder: 1, isArchived: false, manualOverride: false,
          createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "transport-needs", userId: "user-1", cycleId: "cycle-1", bucket: "needs", name: "Transport", limitAmount: 0,
          isCustom: false, sortOrder: 2, isArchived: false, manualOverride: false,
          createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      transactions: [0, 1].flatMap((index) => ["food", "transport"].map((name) => ({
        id: `${name}-transaction-${index}`, userId: "user-1", cycleId: `history-${index}`,
        bucket: "needs" as const, categoryId: `${name}-${index}`, amount: 800,
        occurredAt: "2025-01-15", source: "manual" as const, createdAt: "2025-01-15T00:00:00.000Z",
      }))),
      historyCoverage: { revision: "r1", windowStart: "2025-01-01", windowEnd: "2025-12-31", state: "complete" },
      historyStage: null,
      historyConfirmedIds: ["food-transaction-0", "food-transaction-1", "transport-transaction-0", "transport-transaction-1"],
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const result = recalculateBudgetFromAllocations(state);
    const needsTotal = result.categories
      .filter((category) => category.cycleId === "cycle-1" && category.bucket === "needs" && !category.isArchived)
      .reduce((sum, category) => sum + category.limitAmount, 0);

    expect(result.categories.find((category) => category.id === "fixed-needs")?.limitAmount).toBe(100);
    const food = result.categories.find((category) => category.id === "auto-needs")?.limitAmount ?? 0;
    const transport = result.categories.find((category) => category.id === "transport-needs")?.limitAmount ?? 0;
    expect(needsTotal).toBeLessThanOrEqual(500);
    expect(needsTotal).toBeGreaterThan(499.9);
    expect(food).toBeGreaterThan(0);
    expect(transport).toBeGreaterThan(food);
    expect(food / transport).toBeCloseTo(646 / 706, 2);
  });
});
