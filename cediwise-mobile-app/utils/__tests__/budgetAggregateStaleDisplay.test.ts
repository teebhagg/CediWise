import { isBudgetAggregateDisplayable } from "../budgetAggregateState";

describe("isBudgetAggregateDisplayable", () => {
  const value = { total: 432.06 };

  it("keeps a same-revision stale total visible while it is re-read", () => {
    expect(isBudgetAggregateDisplayable(
      { value, status: "stale", revision: "4", checkedAt: "2026-12-07T18:00:00Z" },
      "4",
    )).toBe(true);
  });

  it("hides a stale total when the history revision has moved on", () => {
    expect(isBudgetAggregateDisplayable(
      { value, status: "stale", revision: "3", checkedAt: "2026-12-07T18:00:00Z" },
      "4",
    )).toBe(false);
  });

  it("hides totals that are unavailable, pending or missing", () => {
    expect(isBudgetAggregateDisplayable({ value: null, status: "unavailable", revision: "4", checkedAt: null } as never, "4")).toBe(false);
    expect(isBudgetAggregateDisplayable({ value, status: "pending", revision: "4", checkedAt: null } as never, "4")).toBe(false);
    expect(isBudgetAggregateDisplayable(null, "4")).toBe(false);
  });

  it("shows exact and empty totals for the matching revision", () => {
    expect(isBudgetAggregateDisplayable({ value, status: "exact", revision: "4", checkedAt: "x" } as never, "4")).toBe(true);
    expect(isBudgetAggregateDisplayable({ value, status: "empty", revision: "4", checkedAt: "x" } as never, "4")).toBe(true);
  });
});
