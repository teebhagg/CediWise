import {
  acceptBudgetAggregateResult,
  createBudgetAggregateEntry,
  invalidateBudgetAggregateEntries,
  isBudgetAggregateUsable,
  markBudgetAggregatePending,
  markBudgetAggregateStale,
  markBudgetAggregateUnavailable,
  budgetAggregateScopeKey,
  type BudgetAggregateEntry,
  type BudgetAggregateMutation,
  type BudgetAggregateScope,
} from "../budgetAggregateState";

const checkedAt = "2026-11-29T12:00:00.000Z";

function entry<T>(scope: BudgetAggregateScope, value: T, status: "exact" | "empty" = "exact"): BudgetAggregateEntry<T> {
  return {
    scope,
    key: budgetAggregateScopeKey(scope),
    state: { value, status, revision: "10", checkedAt },
  };
}

describe("budget aggregate state", () => {
  it("accepts values only for a matching revision and distinguishes a complete empty result", () => {
    const exact = acceptBudgetAggregateResult({ value: 0, revision: "10", checkedAt }, "10", false);
    const empty = acceptBudgetAggregateResult({ value: [], revision: "10", checkedAt }, "10", true);
    const stale = acceptBudgetAggregateResult({ value: 12, revision: "9", checkedAt }, "10", false);

    expect(exact).toEqual({ value: 0, status: "exact", revision: "10", checkedAt });
    expect(empty).toEqual({ value: [], status: "empty", revision: "10", checkedAt });
    expect(stale).toEqual({ value: null, status: "stale", revision: "9", checkedAt });
    expect(isBudgetAggregateUsable(exact)).toBe(true);
    expect(isBudgetAggregateUsable(empty)).toBe(true);
    expect(isBudgetAggregateUsable(exact, "11")).toBe(false);
    expect(isBudgetAggregateUsable(stale)).toBe(false);
    expect(isBudgetAggregateUsable({ ...exact, status: "pending" })).toBe(false);
    expect(createBudgetAggregateEntry({ kind: "cycle", cycleId: "cycle-a" }, exact).key).toBe("cycle:cycle-a");
  });

  it("never turns missing or failed data into zero and preserves a checked value only as stale", () => {
    const exact = entry({ kind: "cycle", cycleId: "cycle-a" }, 50).state;
    expect(markBudgetAggregatePending(exact)).toEqual({ value: null, status: "pending", revision: null, checkedAt: null });
    expect(markBudgetAggregateUnavailable()).toEqual({ value: null, status: "unavailable", revision: null, checkedAt: null });
    expect(markBudgetAggregateStale(exact)).toEqual({ value: 50, status: "stale", revision: "10", checkedAt });
    expect(isBudgetAggregateUsable(markBudgetAggregateStale(exact))).toBe(false);
    expect(markBudgetAggregateStale(markBudgetAggregatePending(exact))).toEqual({ value: null, status: "unavailable", revision: null, checkedAt: null });
    expect(markBudgetAggregateStale(null)).toEqual({ value: null, status: "unavailable", revision: null, checkedAt: null });
    expect(markBudgetAggregateStale({ value: 0, status: "empty", revision: "10", checkedAt })).toEqual({ value: 0, status: "stale", revision: "10", checkedAt });
  });

  it("invalidates both old and new cycle, category and month scopes for a moved transaction", () => {
    const oldFacts = { cycleId: "cycle-a", bucket: "needs" as const, categoryId: "cat-a", occurredAt: "2026-10-31T23:30:00.000Z" };
    const newFacts = { cycleId: "cycle-b", bucket: "wants" as const, categoryId: "cat-b", occurredAt: "2026-11-01T01:00:00.000Z" };
    const mutation: BudgetAggregateMutation = { entity: "transaction", operation: "update", state: "pending", before: oldFacts, after: newFacts };
    const scopes: BudgetAggregateScope[] = [
      { kind: "cycle", cycleId: "cycle-a" },
      { kind: "cycle", cycleId: "cycle-b" },
      { kind: "bucket", cycleId: "cycle-a", bucket: "needs" },
      { kind: "bucket", cycleId: "cycle-b", bucket: "wants" },
      { kind: "category", cycleId: "cycle-a", categoryId: "cat-a" },
      { kind: "category", cycleId: "cycle-b", categoryId: "cat-b" },
      { kind: "month", month: "2026-10", timeZone: "UTC" },
      { kind: "month", month: "2026-11", timeZone: "UTC" },
    ];
    const invalidated = invalidateBudgetAggregateEntries(scopes.map((scope) => entry(scope, 3)), mutation);

    expect(invalidated.every((item) => item.state.status === "pending" && item.state.value === null)).toBe(true);
  });

  it("keeps unrelated scopes exact and uses the queried month timezone", () => {
    const scopeEntries = [
      entry({ kind: "cycle", cycleId: "cycle-a" }, 10),
      entry({ kind: "cycle", cycleId: "cycle-b" }, 20),
      entry({ kind: "bucket", cycleId: "cycle-b", bucket: "needs" }, 21),
      entry({ kind: "month", month: "2026-10", timeZone: "UTC" }, 30),
      entry({ kind: "month", month: "2026-10", timeZone: "America/Los_Angeles" }, 40),
      entry({ kind: "month", month: "2026-11", timeZone: "America/Accra" }, 50),
    ];
    const mutation: BudgetAggregateMutation = {
      entity: "transaction", operation: "create", state: "unresolved",
      after: { cycleId: "cycle-a", bucket: "needs", categoryId: null, occurredAt: "2026-11-01T01:00:00.000Z" },
    };
    const result = invalidateBudgetAggregateEntries(scopeEntries, mutation);

    expect(result[0].state.status).toBe("unavailable");
    expect(result[1].state).toBe(scopeEntries[1].state);
    expect(result[2].state).toBe(scopeEntries[2].state);
    expect(result[3].state).toBe(scopeEntries[3].state);
    expect(result[4].state.status).toBe("unavailable"); // 01:00Z is still October in Los Angeles.
    expect(result[5].state.status).toBe("unavailable"); // November in Accra.
  });

  it("fails closed for invalid transaction dates but leaves unrelated category scopes exact", () => {
    const scopes: BudgetAggregateScope[] = [
      { kind: "month", month: "2026-11", timeZone: "Bad/Zone" },
      { kind: "category", cycleId: "cycle-b", categoryId: "cat-b" },
    ];
    const mutation: BudgetAggregateMutation = {
      entity: "transaction", operation: "update", state: "pending",
      before: { cycleId: "cycle-a", bucket: "needs", categoryId: "cat-a", occurredAt: "not-a-date" },
    };
    const entries = scopes.map((scope) => entry(scope, 7));
    const result = invalidateBudgetAggregateEntries(entries, mutation);

    expect(result[0].state.status).toBe("pending");
    expect(result[1].state).toBe(entries[1].state);
  });

  it("invalidates Insights and offline scopes conservatively for ambiguous writes", () => {
    const scopes: BudgetAggregateScope[] = [
      { kind: "insights", range: "1Y", timeZone: "UTC" },
      { kind: "offline", cycleId: "cycle-a" },
      { kind: "cycle", cycleId: "cycle-b" },
    ];
    const mutation: BudgetAggregateMutation = { entity: "transaction", operation: "update", state: "unresolved" };
    const result = invalidateBudgetAggregateEntries(scopes.map((scope) => entry(scope, 100)), mutation);

    expect(result.slice(0, 2).every((item) => item.state.status === "unavailable" && item.state.value === null)).toBe(true);
    expect(result[2].state.status).toBe("unavailable");
  });

  it("invalidates category rollups and monthly scopes after a category rename", () => {
    const mutation: BudgetAggregateMutation = {
      entity: "category", operation: "update", state: "pending",
      before: { cycleId: "cycle-a", bucket: "needs", categoryId: "cat-a" },
      after: { cycleId: "cycle-a", bucket: "needs", categoryId: "cat-a" },
    };
    const result = invalidateBudgetAggregateEntries([
      entry({ kind: "cycle", cycleId: "cycle-a" }, 50),
      entry({ kind: "category", cycleId: "cycle-a", categoryId: "cat-a" }, 25),
      entry({ kind: "month", month: "2020-01", timeZone: "UTC" }, 10),
    ], mutation);

    expect(result.every((item) => item.state.status === "pending" && item.state.value === null)).toBe(true);
  });

  it("uses bucket filters on month scopes and fails closed when category mutation facts are incomplete", () => {
    const transactionMutation: BudgetAggregateMutation = {
      entity: "transaction", operation: "update", state: "pending",
      before: { cycleId: "cycle-a", bucket: "needs", categoryId: "cat-a", occurredAt: "2026-11-10T12:00:00.000Z" },
    };
    const monthEntries = [
      entry({ kind: "month", month: "2026-11", timeZone: "UTC", bucket: "needs" }, 10),
      entry({ kind: "month", month: "2026-11", timeZone: "UTC", bucket: "wants" }, 20),
    ];
    const monthResults = invalidateBudgetAggregateEntries(monthEntries, transactionMutation);
    expect(monthResults[0].state.status).toBe("pending");
    expect(monthResults[1].state).toBe(monthEntries[1].state);

    const categoryScope: BudgetAggregateScope = { kind: "category", cycleId: "cycle-b", categoryId: "cat-b" };
    const incompleteCategoryMutation: BudgetAggregateMutation = {
      entity: "category", operation: "update", state: "unresolved",
      before: { cycleId: "cycle-a" },
    };
    const knownUnrelatedCategoryMutation: BudgetAggregateMutation = {
      entity: "category", operation: "update", state: "pending",
      before: { cycleId: "cycle-a", categoryId: "cat-a" },
      after: { cycleId: "cycle-a", categoryId: "cat-a" },
    };

    expect(invalidateBudgetAggregateEntries([entry(categoryScope, 5)], incompleteCategoryMutation)[0].state.status).toBe("unavailable");
    const unrelated = entry(categoryScope, 5);
    expect(invalidateBudgetAggregateEntries([unrelated], knownUnrelatedCategoryMutation)[0].state).toBe(unrelated.state);
  });
});
