import type { BudgetState } from "../../types/budget";
import { selectMutationBase } from "../budgetMutationBase";

const make = (revision: number, userId = "u1", marker = "x"): BudgetState =>
  ({ userId, persistenceRevision: revision, transactions: [{ id: marker }] } as unknown as BudgetState);

describe("selectMutationBase (X1: stale store base after conflict write)", () => {
  it("uses the persisted state when the store revision lags behind disk", () => {
    const store = make(0, "u1", "stale");
    const persisted = make(1, "u1", "fresh");
    expect(selectMutationBase(store, persisted)).toBe(persisted);
  });

  it("keeps the store state when it is at the persisted revision", () => {
    const store = make(2, "u1", "store");
    const persisted = make(2, "u1", "disk");
    expect(selectMutationBase(store, persisted)).toBe(store);
  });

  it("uses the persisted state when the store revision is ahead of disk", () => {
    const store = make(4, "u1", "ahead");
    const persisted = make(3, "u1", "disk");
    expect(selectMutationBase(store, persisted)).toBe(persisted);
  });

  it("falls back to persisted state when the store is empty or belongs to another account", () => {
    const persisted = make(3, "u1");
    expect(selectMutationBase(null, persisted)).toBe(persisted);
    expect(selectMutationBase(make(9, "u2"), persisted)).toBe(persisted);
  });
});
