import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  keepRecurringExpenseConflict,
  loadRecurringExpenseConflicts,
  dropRecurringExpenseConflict,
  refreshThenDropRecurringExpenseConflict,
  setRecurringExpenseConflictRetry,
  markRecurringExpenseConflictRetryApplied,
  reconcileAndDiscardQueuedRecurringExpenseUpdates,
  createRecurringExpenseConflictRetry,
  ensureRecurringExpenseConflictRetryLinked,
} from "../recurringExpenseConflicts";
import { loadBudgetQueue, removeQueuedMutation, recordBudgetMutationTerminalFailure, clearBudgetMutationTerminalFailure } from "../budgetStorage";
import { flushOutbox, type OutboxMutation, type OutboxPolicy } from "../offlineOutbox";

jest.mock("../budgetStorage", () => ({
  loadBudgetQueue: jest.fn(),
  removeQueuedMutation: jest.fn(),
  recordBudgetMutationTerminalFailure: jest.fn(),
  clearBudgetMutationTerminalFailure: jest.fn(),
}));
jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => store.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => void store.set(key, value)),
  };
});

const update = (id: string, amount: number) => ({
  id,
  userId: "u",
  kind: "update_recurring_expense" as const,
  createdAt: id,
  retryCount: 0,
  payload: { id: "recurring-1", user_id: "u", amount, expected_version: amount },
});

describe("recurring expense conflicts", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.setItem("@cediwise_recurring_expense_conflicts:u", "[]");
  });

  it("retains the newest queued update and removes the stale update chain", async () => {
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [update("newest", 140), update("older", 120)] });
    await expect(keepRecurringExpenseConflict("u", update("older", 120))).resolves.toEqual(["newest", "older"]);
    expect(await loadRecurringExpenseConflicts("u")).toEqual([
      { recordId: "recurring-1", mine: { amount: 140 } },
    ]);
    expect(recordBudgetMutationTerminalFailure).toHaveBeenNthCalledWith(1, "u", "newest", expect.any(String));
    expect((removeQueuedMutation as jest.Mock).mock.calls.map(([userId, id]) => [userId, id])).toEqual([
      ["u", "newest"], ["u", "older"],
    ]);
  });

  it("clears only the resolved recurring expense conflict", async () => {
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [update("pending", 140)] });
    await keepRecurringExpenseConflict("u", update("pending", 140));
    await dropRecurringExpenseConflict("u", "recurring-1");
    expect(await loadRecurringExpenseConflicts("u")).toEqual([]);
  });

  it("keeps retry identity and applied status durable across a failed refresh", async () => {
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [update("pending", 140)] });
    await keepRecurringExpenseConflict("u", update("pending", 140));
    await setRecurringExpenseConflictRetry("u", "recurring-1", "pending", "22222222-2222-4222-8222-222222222222", 3);
    await markRecurringExpenseConflictRetryApplied("u", "recurring-1");

    await expect(refreshThenDropRecurringExpenseConflict(
      "u", "recurring-1", async () => {}, () => "refresh failed",
    )).rejects.toThrow("refresh failed");

    expect(await loadRecurringExpenseConflicts("u")).toEqual([{
      recordId: "recurring-1", mine: { amount: 140 },
      retryMutationId: "pending", retryIntentId: "22222222-2222-4222-8222-222222222222",
      retryExpectedVersion: 3, retryApplied: true,
    }]);
  });

  it("persists a stable retry identity before enqueue and keeps it recoverable if enqueue fails", async () => {
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [] });
    await keepRecurringExpenseConflict("u", update("original", 140));
    let savedDuringEnqueue: Awaited<ReturnType<typeof loadRecurringExpenseConflicts>> = [];
    const enqueue = jest.fn(async (_identity: { mutationId: string; intentId: string; expectedVersion: number; conflictRecordId: string }) => {
      savedDuringEnqueue = await loadRecurringExpenseConflicts("u");
      throw new Error("simulated interruption");
    });

    await expect(createRecurringExpenseConflictRetry("u", "recurring-1", 7, enqueue))
      .rejects.toThrow("simulated interruption");

    expect(enqueue).toHaveBeenCalledTimes(1);
    const identity = enqueue.mock.calls[0][0];
    expect(savedDuringEnqueue).toEqual([expect.objectContaining({
      recordId: "recurring-1", retryMutationId: identity.mutationId,
      retryIntentId: identity.intentId, retryExpectedVersion: 7,
    })]);
    expect(identity.expectedVersion).toBe(7);
  });

  it("does not enqueue a retry if its saved conflict record disappeared", async () => {
    const enqueue = jest.fn(async () => {});

    await expect(createRecurringExpenseConflictRetry("u", "recurring-1", 7, enqueue))
      .rejects.toThrow("The saved recurring expense conflict is no longer available.");
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("repairs the saved conflict link from a tagged queued retry before sending", async () => {
    const payload = {
      id: "recurring-1", user_id: "u", intent_uuid: "22222222-2222-4222-8222-222222222222",
      expected_version: 7, amount: 160, resolution_conflict_id: "recurring-1",
    };

    await expect(ensureRecurringExpenseConflictRetryLinked("u", "queued-id", payload)).resolves.toBe(true);
    expect(await loadRecurringExpenseConflicts("u")).toEqual([expect.objectContaining({
      recordId: "recurring-1", mine: { amount: 160 }, retryMutationId: "queued-id",
      retryIntentId: payload.intent_uuid, retryExpectedVersion: 7,
    })]);
  });

  it("does not discard an attempted retry when its receipt cannot be verified", async () => {
    const retry = {
      ...update("new", 140), retryCount: 1, lastAttemptAt: "2026-12-03T10:00:00Z",
      payload: { ...update("new", 140).payload, intent_uuid: "22222222-2222-4222-8222-222222222222" },
    };
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [retry] });
    await expect(reconcileAndDiscardQueuedRecurringExpenseUpdates("u", "recurring-1", async () => ({
      data: null, error: { message: "receipt read failed" },
    }))).rejects.toThrow("receipt read failed");
    expect(removeQueuedMutation).not.toHaveBeenCalled();
  });

  it("removes pending recurring retries and terminal errors after receipts are reconciled", async () => {
    const newRetry = {
      ...update("new", 140), retryCount: 1, lastAttemptAt: "2026-12-03T10:00:00Z",
      payload: { ...update("new", 140).payload, intent_uuid: "22222222-2222-4222-8222-222222222222" },
    };
    const oldRetry = {
      ...update("old", 120), retryCount: 1, lastAttemptAt: "2026-12-03T10:00:00Z",
      payload: { ...update("old", 120).payload, intent_uuid: "33333333-3333-4333-8333-333333333333" },
    };
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [newRetry, oldRetry] });
    const readReceipt = jest.fn()
      .mockResolvedValueOnce({ data: [{ intent_uuid: "22222222-2222-4222-8222-222222222222", record_id: "recurring-1", outcome: "applied" }], error: null })
      .mockResolvedValueOnce({ data: [], error: null });
    await expect(reconcileAndDiscardQueuedRecurringExpenseUpdates("u", "recurring-1", readReceipt)).resolves.toEqual(["new", "old"]);
    expect(readReceipt).toHaveBeenCalledTimes(2);
    expect(removeQueuedMutation).toHaveBeenCalledTimes(2);
    expect(clearBudgetMutationTerminalFailure).toHaveBeenNthCalledWith(1, "u", "new");
    expect(clearBudgetMutationTerminalFailure).toHaveBeenNthCalledWith(2, "u", "old");
  });

  it("finishes Keep latest receipt reconciliation and discard before a background flush can start", async () => {
    const retry = {
      ...update("retry", 140), retryCount: 1, lastAttemptAt: "2026-12-03T10:00:00Z",
      payload: { ...update("retry", 140).payload, intent_uuid: "22222222-2222-4222-8222-222222222222" },
    };
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [retry] });
    const order: string[] = [];
    (removeQueuedMutation as jest.Mock).mockImplementation(async () => { order.push("discarded"); });
    let releaseReceipt: (() => void) | undefined;
    let signalReceiptRead: (() => void) | undefined;
    const receiptRead = new Promise<void>((resolve) => { signalReceiptRead = resolve; });
    const discard = reconcileAndDiscardQueuedRecurringExpenseUpdates("u", "recurring-1", async () => {
      signalReceiptRead?.();
      await new Promise<void>((resolve) => { releaseReceipt = resolve; });
      return { data: [], error: null };
    }).then(() => { order.push("discard-complete"); });
    await receiptRead;

    type FlushItem = OutboxMutation & { payload: { id: string } };
    const policy: OutboxPolicy<FlushItem> = {
      loadQueue: jest.fn(async () => ({ items: [{
        id: "after-discard", userId: "u", kind: "update", createdAt: "2026-12-03T11:00:00Z",
        retryCount: 0, payload: { id: "recurring-1" },
      }] })),
      updateQueuedMutation: jest.fn(async () => {}),
      removeQueuedMutation: jest.fn(async () => {}),
      attemptMutation: jest.fn(async () => { order.push("flush-started"); return { ok: true as const }; }),
      getCurrentUserId: jest.fn(async () => "u"),
    };
    const flush = flushOutbox("u", policy);
    await Promise.resolve();
    expect(policy.loadQueue).not.toHaveBeenCalled();

    releaseReceipt?.();
    await Promise.all([discard, flush]);
    expect(removeQueuedMutation).toHaveBeenCalledWith("u", "retry");
    expect(order.indexOf("discarded")).toBeLessThan(order.indexOf("flush-started"));
    expect(order).toContain("discard-complete");
    expect(policy.attemptMutation).toHaveBeenCalledTimes(1);
  });
});
