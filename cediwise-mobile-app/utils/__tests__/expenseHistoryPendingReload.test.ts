import { createExpenseHistoryLoadingState, type ExpenseHistoryState } from "../expenseHistory";
import type { BudgetTransaction } from "@/types/budget";

const row = (id: string): BudgetTransaction => ({ id, amount: 300, occurredAt: "2026-12-04T10:00:00.000Z" } as BudgetTransaction);

const loaded: ExpenseHistoryState = {
  rows: [row("a"), row("b")],
  cursor: null,
  hasMore: false,
  revision: "rev-7",
  months: ["2026-12"],
  monthTotals: { "2026-12": { status: "exact", total: 600, count: 2 } },
  categoryNames: {},
  loading: false,
  loadingMore: false,
  error: null,
  cachedFallback: false,
};

describe("expense history reload after a pending write", () => {
  it("keeps the rows already on screen when only the pending-write flag changed", () => {
    const next = createExpenseHistoryLoadingState(loaded, true, true);
    expect(next.rows).toEqual(loaded.rows);
    expect(next.loading).toBe(true);
    expect(next.monthTotals).toEqual(loaded.monthTotals);
  });

  it("clears rows when the month, search, bucket or owner changed", () => {
    const next = createExpenseHistoryLoadingState(loaded, false, true);
    expect(next.rows).toEqual([]);
    expect(next.loading).toBe(true);
  });

  it("starts empty when there is no query", () => {
    const next = createExpenseHistoryLoadingState(loaded, true, false);
    expect(next.rows).toEqual([]);
    expect(next.loading).toBe(false);
  });
});
