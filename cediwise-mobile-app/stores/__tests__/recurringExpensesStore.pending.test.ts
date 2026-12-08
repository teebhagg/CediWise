/** @jest-environment node */

import { useRecurringExpensesStore } from "../recurringExpensesStore";
import { enqueueMutation } from "@/utils/budgetStorage";

let mockServer: any[] = [];
let mockQueue: any[] = [];
const mockUpdates: { patch: any; filters: [string, string, unknown][] }[] = [];

jest.mock("@/utils/budgetStorage", () => ({
  enqueueMutation: jest.fn(async (_userId: string, mutation: any) => {
    mockQueue = [mutation, ...mockQueue];
  }),
  loadBudgetQueue: jest.fn(async () => ({ items: mockQueue })),
}));
jest.mock("@/utils/budgetSync", () => ({ flushBudgetQueue: jest.fn() }));
jest.mock("@/utils/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ order: async () => ({ data: mockServer, error: null }) }),
      }),
      update: (patch: any) => {
        const call = { patch, filters: [] as [string, string, unknown][] };
        mockUpdates.push(call);
        const chain: any = {
          eq: (c: string, v: unknown) => (call.filters.push(["eq", c, v]), chain),
          lt: (c: string, v: unknown) => (call.filters.push(["lt", c, v]), chain),
          then: (ok: any) => ok({ error: null }),
        };
        return chain;
      },
    }),
  },
}));

const row = (id: string, extra: object = {}) => ({
  id, user_id: "u1", name: id, amount: 10, frequency: "monthly", bucket: "needs",
  category_id: null, start_date: "2024-01-01", end_date: null, is_active: true,
  auto_allocate: true, created_at: "", updated_at: "", ...extra,
});
const mutation = (kind: string, payload: object) => ({
  id: `m-${kind}-${(payload as any).id}`, userId: "u1", createdAt: "2026-01-01T00:00:00Z", kind, payload,
});

async function load() {
  useRecurringExpensesStore.setState({ userId: "u1", recurringExpenses: [] });
  await useRecurringExpensesStore.getState().loadRecurringExpenses();
  return useRecurringExpensesStore.getState().recurringExpenses;
}

describe("recurring reload with unsynced changes", () => {
  beforeEach(() => {
    mockServer = [];
    mockQueue = [];
    mockUpdates.length = 0;
  });

  it("keeps queued adds, edits and deletes over the server copy", async () => {
    mockServer = [row("edited"), row("deleted")];
    mockQueue = [
      mutation("delete_recurring_expense", { id: "deleted" }),
      mutation("update_recurring_expense", { id: "edited", amount: 99 }),
      mutation("insert_recurring_expense", row("added")),
    ];
    const result = await load();
    expect(result.map((e) => [e.id, e.amount])).toEqual([["added", 10], ["edited", 99]]);
  });

  it("replays several changes to one item oldest first", async () => {
    mockServer = [row("r")];
    // The real queue lists newest first.
    mockQueue = [
      mutation("delete_recurring_expense", { id: "gone" }),
      { ...mutation("update_recurring_expense", { id: "r", is_active: true }), id: "resume" },
      { ...mutation("update_recurring_expense", { id: "r", is_active: false }), id: "pause" },
      mutation("update_recurring_expense", { id: "added", amount: 55 }),
      mutation("insert_recurring_expense", row("gone")),
      mutation("insert_recurring_expense", row("added")),
    ];
    const result = await load();
    expect(result.map((e) => [e.id, e.amount, e.isActive])).toEqual([["added", 55, true], ["r", 10, true]]);
  });

  it("does not shut off an item whose end-date extension is still queued", async () => {
    mockServer = [row("r", { end_date: "2025-01-01" })];
    mockQueue = [mutation("update_recurring_expense", { id: "r", end_date: "2099-01-01" })];
    const [item] = await load();
    expect(item).toMatchObject({ isActive: true, endDate: "2099-01-01" });
    expect(mockUpdates).toHaveLength(0);
  });

  it("only shuts off a row the server still has as expired", async () => {
    mockServer = [row("r", { end_date: "2025-01-01", version: 1 })];
    await load();
    expect(mockUpdates[0].filters.map((f) => f.slice(0, 2))).toContainEqual(["lt", "end_date"]);
  });

  it("queues sequential edits against successive server versions", async () => {
    jest.useFakeTimers();
    const expense = {
      id: "r", userId: "u1", name: "Rent", amount: 10, frequency: "monthly" as const,
      bucket: "needs" as const, categoryId: null, startDate: "2024-01-01", endDate: null,
      isActive: true, autoAllocate: true, createdAt: "", updatedAt: "", version: 1,
    };
    useRecurringExpensesStore.setState({ userId: "u1", recurringExpenses: [expense] });

    const first = await useRecurringExpensesStore.getState().updateRecurringExpense("r", { amount: 20 });
    const second = await useRecurringExpensesStore.getState().updateRecurringExpense("r", { amount: 30 });

    expect(first).not.toBe(second);
    expect(enqueueMutation).toHaveBeenCalledTimes(2);
    expect((enqueueMutation as jest.Mock).mock.calls.map(([, mutation]) => mutation.payload)).toEqual([
      expect.objectContaining({ id: "r", expected_version: 1, amount: 20, intent_uuid: expect.any(String) }),
      expect.objectContaining({ id: "r", expected_version: 2, amount: 30, intent_uuid: expect.any(String) }),
    ]);
    expect(useRecurringExpensesStore.getState().recurringExpenses[0]).toMatchObject({ amount: 30, version: 3 });
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("reuses a durable conflict retry identity and baseline when reconstructing a missing queue row", async () => {
    const expense = {
      id: "r", userId: "u1", name: "Rent", amount: 10, frequency: "monthly" as const,
      bucket: "needs" as const, categoryId: null, startDate: "2024-01-01", endDate: null,
      isActive: true, autoAllocate: true, createdAt: "", updatedAt: "", version: 9,
    };
    const mutationId = "44444444-4444-4444-8444-444444444444";
    const intentId = "55555555-5555-4555-8555-555555555555";
    useRecurringExpensesStore.setState({ userId: "u1", recurringExpenses: [expense] });

    await useRecurringExpensesStore.getState().updateRecurringExpense("r", { amount: 25 }, {
      deferSync: true,
      mutationId,
      intentId,
      expectedVersion: 7,
      conflictResolutionId: "r",
    });

    expect(enqueueMutation).toHaveBeenCalledWith("u1", expect.objectContaining({
      id: mutationId,
      kind: "update_recurring_expense",
      payload: expect.objectContaining({
        id: "r", amount: 25, expected_version: 7, intent_uuid: intentId,
        resolution_conflict_id: "r",
      }),
    }));
  });
});
