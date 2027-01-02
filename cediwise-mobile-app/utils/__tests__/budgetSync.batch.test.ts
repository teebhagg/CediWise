import { cancelQueuedTransactionDelete, flushBudgetQueue, flushBudgetQueueUntilMutationIdsCleared, retryRecurringExpenseConflictMutation, trySyncMutation, trySyncMutationWithin } from "../budgetSync";
import { clearBudgetMutationTerminalFailure, finalizeBudgetMutationProjection, loadBudgetQueue, readBudgetMutationTerminalFailure, rejectMissingBudgetMutation, updateBudgetState, updateQueuedMutation, updateQueuedMutationPayload, removeQueuedMutation } from "../budgetStorage";
import { supabase } from "../supabase";
import type { BudgetMutation } from "../../types/budget";
import { keepEditConflict } from "../editConflicts";
import { keepRecurringExpenseConflict } from "../recurringExpenseConflicts";
import AsyncStorage from "@react-native-async-storage/async-storage";

const userId = "11111111-1111-4111-8111-111111111111";

jest.mock("../budgetStorage", () => ({
  loadBudgetQueue: jest.fn(),
  updateQueuedMutation: jest.fn().mockResolvedValue(undefined),
  updateQueuedMutationPayload: jest.fn(),
  removeQueuedMutation: jest.fn().mockResolvedValue(undefined),
  finalizeBudgetMutationProjection: jest.fn().mockResolvedValue(undefined),
  rejectMissingBudgetMutation: jest.fn().mockResolvedValue(undefined),
  recordBudgetMutationTerminalFailure: jest.fn().mockResolvedValue(undefined),
  readBudgetMutationTerminalFailure: jest.fn().mockResolvedValue(null),
  clearBudgetMutationTerminalFailure: jest.fn().mockResolvedValue(undefined),
  updateBudgetState: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/stores/debtStore", () => ({
  useDebtStore: {
    getState: () => ({
      userId: "11111111-1111-4111-8111-111111111111",
      loadDebts: jest.fn(async () => undefined),
      settleTerminalPaymentMutation: jest.fn(async () => undefined),
      paymentHistoryError: null,
      error: null,
    }),
  },
}));

jest.mock("../budgetHistoryApi", () => ({
  readBudgetHistoryRows: jest.fn().mockRejectedValue(new Error("offline")),
  mapBudgetHistoryRow: jest.fn((row: Record<string, unknown>) => ({
    id: row.id, userId: row.user_id, cycleId: row.cycle_id, bucket: row.bucket,
    amount: Number(row.amount), occurredAt: row.occurred_at, source: row.source, createdAt: row.created_at,
  })),
}));

jest.mock("../editConflicts", () => ({
  EDIT_CONFLICT_ERROR: "This expense changed elsewhere. Choose which version to keep.",
  keepEditConflict: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../recurringExpenseConflicts", () => ({
  RECURRING_EXPENSE_CONFLICT_ERROR: "This recurring expense changed elsewhere. Choose which version to keep.",
  keepRecurringExpenseConflict: jest.fn().mockResolvedValue(undefined),
  ensureRecurringExpenseConflictRetryLinked: jest.fn().mockResolvedValue(true),
}));

jest.mock("../supabase", () => ({
  supabase: {
    auth: { getSession: jest.fn(async () => ({
      data: { session: { user: { id: userId }, access_token: "token-a" } },
      error: null,
    })) },
    rpc: jest.fn(),
    from: jest.fn().mockReturnThis(),
    insert: jest.fn().mockResolvedValue({ error: null }),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    upsert: jest.fn().mockResolvedValue({ error: null }),
  },
}));

describe("flushBudgetQueueUntilMutationIdsCleared", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readBudgetMutationTerminalFailure as jest.Mock).mockResolvedValue(null);
    (supabase!.from as jest.Mock).mockReturnValue({
      upsert: jest.fn().mockResolvedValue({ error: null }),
    });
  });

  const makeMutation = (id: string, overrides = {}) => ({
    id,
    userId,
    kind: "upsert_profile", // Using profile to avoid complex payload requirements in attemptMutationRemote
    payload: { id: userId },
    createdAt: new Date().toISOString(),
    retryCount: 0,
    ...overrides,
  });

  it("should return ok immediately if mutationIds is empty", async () => {
    const result = await flushBudgetQueueUntilMutationIdsCleared(userId, []);
    expect(result).toEqual({ ok: true });
  });

  describe("a new month saved after new pay settings", () => {
    const cycleId = "22222222-2222-4222-8222-222222222222";
    const cycle = makeMutation("cycle", { kind: "upsert_cycle", payload: { id: cycleId, user_id: userId, income_target: 2000 } });
    const pay = makeMutation("pay", { payload: { id: userId, income_pattern: "variable", monthly_budget_target: 2000 } });
    /** Newest first, as the app stores it. Writes to `failing` tables fail. */
    const serve = (newestFirst: ReturnType<typeof makeMutation>[], failing: string[] = []) => {
      let items = newestFirst;
      const sent: string[] = [];
      (loadBudgetQueue as jest.Mock).mockImplementation(async () => ({ items: [...items] }));
      (removeQueuedMutation as jest.Mock).mockImplementation(async (_user, id) => { items = items.filter((item) => item.id !== id); });
      (supabase!.from as jest.Mock).mockImplementation((table: string) => {
        const done = { error: null, eq: () => done };
        return {
          upsert: async () => { sent.push(table); return { error: failing.includes(table) ? { message: "offline" } : null }; },
          update: () => done,
        };
      });
      return { sent, left: () => items.map(({ id }) => id) };
    };
    afterEach(() => {
      (loadBudgetQueue as jest.Mock).mockReset();
      (removeQueuedMutation as jest.Mock).mockReset().mockResolvedValue(undefined);
    });

    it("waits when the settings fail to sync, sent one by one or together", async () => {
      const { sent, left } = serve([cycle, pay], ["profiles"]);
      await trySyncMutation(userId, pay as BudgetMutation);
      await expect(trySyncMutation(userId, cycle as BudgetMutation)).resolves.toMatchObject({ ok: false });
      await flushBudgetQueue(userId);
      expect(sent).toEqual(["profiles", "profiles"]);
      expect(left()).toEqual(["cycle", "pay"]);
    });

    it("is sent once the settings have synced", async () => {
      const { sent, left } = serve([cycle, pay]);
      await flushBudgetQueue(userId);
      expect(sent).toEqual(["profiles", "budget_cycles"]);
      expect(left()).toEqual([]);
    });

    it("does not wait for other preferences or for later pay changes", async () => {
      const interests = makeMutation("interests", { payload: { id: userId, interests: [] } });
      const { sent } = serve([pay, cycle, interests], ["profiles"]);
      await trySyncMutation(userId, cycle as BudgetMutation);
      expect(sent).toEqual(["budget_cycles"]);
    });
  });

  it("should return ok if all mutations are cleared in first round", async () => {
    const mutationIds = ["m1", "m2"];
    
    // We let the real flushBudgetQueue run. It will call loadBudgetQueue, then trySyncMutation.
    // trySyncMutation will call updateQueuedMutation and attemptMutationRemote (which calls supabase).
    
    (loadBudgetQueue as jest.Mock)
      .mockResolvedValueOnce({ items: [makeMutation("m1"), makeMutation("m2")] }) // Round 0 start
      .mockResolvedValueOnce({ items: [makeMutation("m1"), makeMutation("m2")] }) // pendingWithError Round 0
      .mockResolvedValueOnce({ items: [makeMutation("m1"), makeMutation("m2")] }) // Inside flushBudgetQueue call
      .mockResolvedValueOnce({ items: [] }); // Round 1 start -> success!

    const result = await flushBudgetQueueUntilMutationIdsCleared(userId, mutationIds);
    
    expect(result).toEqual({ ok: true });
    expect(loadBudgetQueue).toHaveBeenCalled();
  });

  it("should return error if a mutation records an error", async () => {
    const mutationIds = ["m1"];
    const errorMsg = "Supabase error";

    // Mock supabase to return an error
    (supabase!.from as jest.Mock).mockReturnValue({
      upsert: jest.fn().mockResolvedValue({ error: { message: errorMsg } }),
    });

    (loadBudgetQueue as jest.Mock)
      .mockResolvedValueOnce({ items: [makeMutation("m1")] }) // Round 0 start
      .mockResolvedValueOnce({ items: [makeMutation("m1")] }) // pendingWithError Round 0
      .mockResolvedValueOnce({ items: [makeMutation("m1")] }) // Inside flushBudgetQueue
      .mockResolvedValueOnce({ items: [makeMutation("m1", { lastError: errorMsg })] }) // Round 1 start -> error!
      .mockResolvedValueOnce({ items: [makeMutation("m1", { lastError: errorMsg })] }); // pendingWithError Round 1

    const result = await flushBudgetQueueUntilMutationIdsCleared(userId, mutationIds);

    expect(result).toEqual({ ok: false, error: errorMsg, retryable: true });
  });

  it("should return error if max rounds reached and mutations still pending", async () => {
    const mutationIds = ["m1"];

    // Mock loadBudgetQueue to always return the same mutation
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [makeMutation("m1")] });
    
    // Mock supabase to return error so it doesn't get removed from queue (if it were real)
    // Actually, flushBudgetQueue calls loadBudgetQueue too.
    
    const result = await flushBudgetQueueUntilMutationIdsCleared(userId, mutationIds, { maxRounds: 2 });

    if (result.ok === false) {
      expect(result.error).toContain("Could not sync yet");
    } else {
      throw new Error("Result should not be ok");
    }
  });

  it("should stop early if a mutation already has an error before flushing", async () => {
    const mutationIds = ["m1"];
    const errorMsg = "Previous error";

    (loadBudgetQueue as jest.Mock).mockResolvedValue({
      items: [makeMutation("m1", { lastError: errorMsg })]
    });

    const result = await flushBudgetQueueUntilMutationIdsCleared(userId, mutationIds);

    expect(result).toEqual({ ok: false, error: errorMsg, retryable: true });
  });

  it("does not treat a terminally rejected rollover removed from the queue as success", async () => {
    const mutation = makeMutation("rollover-1", {
      kind: "insert_vault_deposit",
      payload: {
        id: "22222222-2222-4222-8222-222222222222",
        user_id: userId,
        source: "cycle_rollover",
        amount: 75,
        source_cycle_id: "33333333-3333-4333-8333-333333333333",
        expected_history_revision: "7",
        expected_income_revision: "3",
        disposable_income: 100,
      },
    });
    (supabase!.rpc as jest.Mock).mockResolvedValue({ data: null, error: { code: "40001", message: "budget history revision changed" } });
    (loadBudgetQueue as jest.Mock)
      .mockResolvedValueOnce({ items: [mutation] })
      .mockResolvedValueOnce({ items: [mutation] })
      .mockResolvedValueOnce({ items: [mutation] })
      .mockResolvedValueOnce({ items: [] });

    const result = await flushBudgetQueueUntilMutationIdsCleared(userId, [mutation.id]);

    expect(result).toEqual({ ok: false, error: "budget history revision changed" });
    expect(rejectMissingBudgetMutation).toHaveBeenCalledWith(userId, mutation.id);
  });

  it("recovers a terminal outcome persisted by another concurrent flush", async () => {
    (readBudgetMutationTerminalFailure as jest.Mock).mockResolvedValue("rollover rejected by server");
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [] });

    const result = await flushBudgetQueueUntilMutationIdsCleared(userId, ["rollover-concurrent"]);

    expect(result).toEqual({ ok: false, error: "rollover rejected by server" });
  });
});

describe("budget mutation receipts", () => {
  const intentId = "22222222-2222-4222-8222-222222222222";
  const recordId = "33333333-3333-4333-8333-333333333333";
  const createReceipt = (outcome = "applied", id = recordId, receiptIntentId = intentId) => ({
    data: [{ intent_uuid: receiptIntentId, record_id: id, revision: 17, outcome }],
    error: null,
  });
  const rpc = supabase!.rpc as jest.Mock;
  const getSession = supabase!.auth.getSession as jest.Mock;
  let items: BudgetMutation[];

  const mutation = (overrides: Partial<BudgetMutation> = {}): BudgetMutation => ({
    id: "queue-entry",
    userId,
    kind: "update_transaction",
    payload: { id: recordId, user_id: userId, intent_uuid: intentId, amount: 30 },
    createdAt: "2026-11-29T12:00:00.000Z",
    retryCount: 0,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (readBudgetMutationTerminalFailure as jest.Mock).mockResolvedValue(null);
    rpc.mockReset().mockResolvedValue(createReceipt());
    getSession.mockReset().mockResolvedValue({ data: { session: { user: { id: userId }, access_token: "token-a" } }, error: null });
    items = [mutation()];
    (loadBudgetQueue as jest.Mock).mockReset().mockImplementation(async () => ({ items }));
    (updateQueuedMutation as jest.Mock).mockImplementation(async (_userId, id, patch) => {
      items = items.map((item) => item.id === id ? { ...item, ...patch } : item);
    });
    (updateQueuedMutationPayload as jest.Mock).mockImplementation(async (_userId, id, payload) => {
      items = items.map((item) => item.id === id ? { ...item, payload } : item);
    });
    (removeQueuedMutation as jest.Mock).mockImplementation(async (_userId, id) => {
      items = items.filter((item) => item.id !== id);
    });
  });

  it.each([
    ["insert_transaction", "transaction", "create", { amount: 30 }, { amount: 30 }],
    ["update_transaction", "transaction", "update", { amount: 30, previous_amount: 25 }, { amount: 30 }],
    ["update_recurring_expense", "recurring_expense", "update", { amount: 30, expected_version: 4 }, { amount: 30, expected_version: 4 }],
    ["delete_transaction", "transaction", "delete", {}, {}],
    ["upsert_category", "category", "create", { name: "Food" }, { name: "Food" }],
    ["delete_category", "category", "delete", {}, {}],
    ["archive_category", "category", "update", {}, { is_archived: true, updated_at: "2026-11-29T12:00:00.000Z" }],
    ["update_category_limit", "category", "update", { limit_amount: 30 }, {
      limit_amount: 30, manual_override: false, updated_at: "2026-11-29T12:00:00.000Z",
    }],
  ] as const)("uses the receipt RPC for %s", async (kind, entity, operation, fields, expected) => {
    items = [mutation({ kind, payload: { id: recordId, intent_uuid: intentId, ...fields } })];

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 1, failCount: 0 });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("apply_budget_mutation", {
      p_intent_uuid: intentId, p_entity: entity, p_operation: operation,
      p_record_id: recordId, p_payload: { ...expected, user_id: userId },
    });
    expect(removeQueuedMutation).toHaveBeenCalledWith(userId, "queue-entry");
    expect(supabase!.from).not.toHaveBeenCalled();
  });

  it("upgrades a legacy recurring update before sending and reuses its intent after retry", async () => {
    const legacy = mutation({
      kind: "update_recurring_expense",
      payload: { id: recordId, user_id: userId, amount: 45 },
    });
    items = [legacy];
    const maybeSingle = jest.fn().mockResolvedValue({ data: { version: 7 }, error: null });
    const query = { select: jest.fn(), eq: jest.fn(), maybeSingle };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    (supabase!.from as jest.Mock).mockReturnValue(query);

    rpc.mockResolvedValueOnce({ data: null, error: { message: "temporary network failure" } });
    await expect(trySyncMutation(userId, legacy)).resolves.toEqual({ ok: false, error: "temporary network failure" });

    const upgraded = items[0];
    expect(upgraded.id).toBe(legacy.id);
    expect(upgraded.payload).toMatchObject({ id: recordId, user_id: userId, amount: 45, expected_version: 7 });
    expect(upgraded.payload.intent_uuid).toMatch(/^[0-9a-f-]{36}$/i);
    const stableIntent = String(upgraded.payload.intent_uuid);

    rpc.mockResolvedValueOnce({ data: [], error: null }).mockResolvedValueOnce(createReceipt("applied", recordId, stableIntent));
    await expect(trySyncMutation(userId, upgraded)).resolves.toEqual({ ok: true });

    expect(updateQueuedMutationPayload).toHaveBeenCalledWith(userId, legacy.id, expect.objectContaining({
      expected_version: 7, intent_uuid: stableIntent,
    }));
    expect(rpc.mock.calls.map(([name, args]) => [name, args.p_intent_uuid, args.p_payload?.expected_version])).toEqual([
      ["apply_budget_mutation", stableIntent, 7],
      ["read_budget_mutation_receipt", stableIntent, undefined],
      ["apply_budget_mutation", stableIntent, 7],
    ]);
    expect(maybeSingle).toHaveBeenCalledTimes(1);
    expect(items).toEqual([]);
  });

  it("repairs retry linkage before sending and strips its local marker from the RPC payload", async () => {
    const retry = mutation({
      kind: "update_recurring_expense",
      payload: {
        id: recordId, user_id: userId, intent_uuid: intentId, expected_version: 4,
        amount: 42, resolution_conflict_id: recordId,
      },
    });
    items = [retry];
    const { ensureRecurringExpenseConflictRetryLinked } = jest.requireMock("../recurringExpenseConflicts") as {
      ensureRecurringExpenseConflictRetryLinked: jest.Mock;
    };

    await expect(trySyncMutation(userId, retry)).resolves.toEqual({ ok: true });

    expect(ensureRecurringExpenseConflictRetryLinked).toHaveBeenCalledWith(userId, retry.id, retry.payload);
    expect(rpc).toHaveBeenCalledWith("apply_budget_mutation", expect.objectContaining({
      p_payload: { expected_version: 4, amount: 42, user_id: userId },
    }));
  });

  it("retries a saved retry with lastError and reports success only after an applied receipt", async () => {
    const retry = mutation({
      id: "resolution-retry", kind: "update_recurring_expense", retryCount: 1,
      lastError: "Network request failed",
      payload: {
        id: recordId, user_id: userId, intent_uuid: intentId, expected_version: 4,
        amount: 42, resolution_conflict_id: recordId,
      },
    });
    items = [retry];
    rpc.mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce(createReceipt("applied", recordId, intentId));

    await expect(retryRecurringExpenseConflictMutation(userId, recordId, retry.id, intentId))
      .resolves.toEqual({ ok: true });

    expect(clearBudgetMutationTerminalFailure).toHaveBeenCalledWith(userId, retry.id);
    expect(updateQueuedMutation).toHaveBeenCalledWith(userId, retry.id, { lastError: undefined });
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([
      "read_budget_mutation_receipt", "read_budget_mutation_receipt",
      "apply_budget_mutation", "read_budget_mutation_receipt",
    ]);
    expect(items).toEqual([]);
  });

  it("does not treat a missing queue item with no receipt as a successful retry", async () => {
    items = [];
    rpc.mockResolvedValueOnce({ data: [], error: null });

    await expect(retryRecurringExpenseConflictMutation(userId, recordId, "missing-retry", intentId))
      .resolves.toMatchObject({ ok: false, missing: true });
  });

  it("accepts an absent queue item only when its immutable receipt proves applied", async () => {
    items = [];
    rpc.mockResolvedValueOnce(createReceipt("applied", recordId, intentId));

    await expect(retryRecurringExpenseConflictMutation(userId, recordId, "missing-retry", intentId))
      .resolves.toEqual({ ok: true });
  });

  it.each([
    [createReceipt("conflict"), "This recurring expense changed elsewhere. Choose which version to keep."],
    [createReceipt("not_found"), "This budget record was removed on another device. The stale local edit was cleared."],
    [createReceipt("unknown"), "Budget mutation outcome is unresolved. Retry sync."],
    [createReceipt("applied", recordId, recordId.toUpperCase()), "Budget mutation receipt could not be verified. Retry sync."],
  ])("does not resolve an absent retry from a terminal or invalid receipt", async (receipt, error) => {
    items = [];
    rpc.mockResolvedValueOnce(receipt);

    await expect(retryRecurringExpenseConflictMutation(userId, recordId, "missing-retry", intentId))
      .resolves.toEqual({ ok: false, error });
  });

  it("rebases a chain of legacy recurring updates one server version at a time", async () => {
    const older = mutation({
      id: "legacy-older", createdAt: "2026-12-02T10:00:00Z", kind: "update_recurring_expense",
      payload: { id: recordId, user_id: userId, amount: 20 },
    });
    const newer = mutation({
      id: "legacy-newer", createdAt: "2026-12-02T10:01:00Z", kind: "update_recurring_expense",
      payload: { id: recordId, user_id: userId, amount: 25 },
    });
    items = [newer, older]; // persisted queue is newest first
    let serverVersion = 7;
    const query = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn(async () => ({ data: { version: serverVersion }, error: null })),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    (supabase!.from as jest.Mock).mockReturnValue(query);
    rpc.mockImplementation(async (name, args) => {
      if (name !== "apply_budget_mutation") return { data: [], error: null };
      const expectedVersion = args.p_payload.expected_version;
      serverVersion = expectedVersion + 1;
      return createReceipt("applied", recordId, args.p_intent_uuid);
    });

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 2, failCount: 0 });

    expect(rpc.mock.calls.map(([name, args]) => [name, args.p_payload?.amount, args.p_payload?.expected_version])).toEqual([
      ["apply_budget_mutation", 20, 7],
      ["apply_budget_mutation", 25, 8],
    ]);
    expect(updateQueuedMutationPayload).toHaveBeenNthCalledWith(1, userId, older.id, expect.objectContaining({
      id: recordId, user_id: userId, amount: 20, expected_version: 7,
    }));
    expect(updateQueuedMutationPayload).toHaveBeenNthCalledWith(2, userId, newer.id, expect.objectContaining({
      id: recordId, user_id: userId, amount: 25, expected_version: 8,
    }));
    expect(query.maybeSingle).toHaveBeenCalledTimes(2);
    expect(items).toEqual([]);
  });

  it("does not baseline a legacy recurring edit until its earlier queued edit is applied", async () => {
    const older = mutation({ id: "legacy-older", kind: "update_recurring_expense", payload: { id: recordId, user_id: userId, amount: 20 } });
    const newer = mutation({ id: "legacy-newer", kind: "update_recurring_expense", payload: { id: recordId, user_id: userId, amount: 25 } });
    items = [newer, older];

    await expect(trySyncMutation(userId, newer)).resolves.toEqual({
      ok: false, error: "An earlier change to this budget record is waiting to sync.",
    });

    expect(supabase!.from).not.toHaveBeenCalled();
    expect(updateQueuedMutationPayload).not.toHaveBeenCalled();
    expect(items.map((item) => item.payload)).toEqual([newer.payload, older.payload]);
    expect(items[0]).toMatchObject({ retryCount: 1, lastError: "An earlier change to this budget record is waiting to sync." });
  });

  it("resolves a lost response on retry without replaying another device's later edit", async () => {
    rpc.mockRejectedValueOnce(new Error("Network request failed")).mockResolvedValueOnce(createReceipt());

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 0, failCount: 1 });
    expect(items[0]).toMatchObject({ retryCount: 1, lastError: "Network request failed" });
    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 1, failCount: 0 });

    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["apply_budget_mutation", "read_budget_mutation_receipt"]);
    expect(rpc).toHaveBeenLastCalledWith("read_budget_mutation_receipt", { p_intent_uuid: intentId });
    expect(items).toEqual([]);
  });

  it("reuses the exact intent and write after a valid empty receipt lookup", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Timed out" } })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce(createReceipt());

    await flushBudgetQueue(userId);
    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 1, failCount: 0 });
    expect(rpc.mock.calls[2]).toEqual(rpc.mock.calls[0]);
  });

  it.each([
    [createReceipt("unknown"), "Budget mutation outcome is unresolved. Retry sync."],
    [createReceipt("applied", intentId), "Budget mutation receipt could not be verified. Retry sync."],
    [{ data: [], error: null }, "Budget mutation receipt could not be verified. Retry sync."],
  ])("keeps failed or unverified receipts queued", async (response, error) => {
    rpc.mockResolvedValueOnce(response);

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 0, failCount: 1 });

    expect(items[0].lastError).toBe(error);
    expect(removeQueuedMutation).not.toHaveBeenCalled();
  });

  it("treats a missing delete target as already deleted", async () => {
    items = [mutation({ kind: "delete_transaction", payload: { id: recordId, user_id: userId, intent_uuid: intentId } })];
    rpc.mockResolvedValueOnce(createReceipt("not_found"));

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 1, failCount: 0 });
    expect(finalizeBudgetMutationProjection).toHaveBeenCalledWith(userId, "queue-entry");
    expect(items).toHaveLength(0);
  });

  it("cancels a queued delete only after confirming the server has no receipt", async () => {
    const snapshot = {
      id: recordId, userId, cycleId: "22222222-2222-4222-8222-222222222222",
      bucket: "needs", amount: 12, occurredAt: "2026-12-03T12:00:00.000Z",
      source: "manual", createdAt: "2026-12-03T12:00:00.000Z",
    };
    items = [mutation({ kind: "delete_transaction", payload: {
      id: recordId, user_id: userId, intent_uuid: intentId,
      local_transaction_snapshot: snapshot,
    } })];
    rpc.mockResolvedValueOnce({ data: [], error: null });
    const query = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: {
        id: recordId, user_id: userId, cycle_id: "22222222-2222-4222-8222-222222222222",
        bucket: "needs", amount: 12, occurred_at: "2026-12-03T12:00:00.000Z",
        source: "manual", created_at: "2026-12-03T12:00:00.000Z",
      }, error: null }),
    };
    (supabase!.from as jest.Mock).mockReturnValue(query);

    await expect(cancelQueuedTransactionDelete(userId, "queue-entry")).resolves.toBe("canceled");

    expect(updateQueuedMutationPayload).toHaveBeenCalledWith(userId, "queue-entry", expect.objectContaining({ cancel_requested: true }));
    expect(updateBudgetState).toHaveBeenCalled();
    expect(removeQueuedMutation).toHaveBeenCalledWith(userId, "queue-entry");
  });

  it("keeps a queued delete when the server receipt cannot be checked", async () => {
    const snapshot = {
      id: recordId, userId, cycleId: "22222222-2222-4222-8222-222222222222",
      bucket: "needs", amount: 12, occurredAt: "2026-12-03T12:00:00.000Z",
      source: "manual", createdAt: "2026-12-03T12:00:00.000Z",
    };
    items = [mutation({ kind: "delete_transaction", payload: {
      id: recordId, user_id: userId, intent_uuid: intentId,
      local_transaction_snapshot: snapshot,
    } })];
    rpc.mockResolvedValueOnce({ data: null, error: { message: "offline" } });

    await expect(cancelQueuedTransactionDelete(userId, "queue-entry")).resolves.toMatchObject({ error: expect.stringContaining("We couldn't confirm") });

    expect(updateBudgetState).not.toHaveBeenCalled();
    expect(removeQueuedMutation).not.toHaveBeenCalled();
  });

  it("does not restore a stale expense when neither the server nor queue has it", async () => {
    items = [mutation({ kind: "delete_transaction", payload: { id: recordId, user_id: userId, intent_uuid: intentId } })];
    rpc.mockResolvedValueOnce({ data: [], error: null });
    const query = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    };
    (supabase!.from as jest.Mock).mockReturnValue(query);

    await expect(cancelQueuedTransactionDelete(userId, "queue-entry")).resolves.toBe("already_deleted");

    expect(updateBudgetState).not.toHaveBeenCalled();
    expect(removeQueuedMutation).toHaveBeenCalledWith(userId, "queue-entry");
  });

  it("restores a local expense when its queued insert has not reached the server yet", async () => {
    const cycleId = "22222222-2222-4222-8222-222222222222";
    const insert = mutation({ id: "queued-insert", kind: "insert_transaction", payload: {
      id: recordId, user_id: userId, cycle_id: cycleId, bucket: "needs", amount: 12,
      occurred_at: "2026-12-03T12:00:00.000Z", source: "manual", created_at: "2026-12-03T12:00:00.000Z",
    } });
    const deletion = mutation({ id: "queued-delete", kind: "delete_transaction", payload: { id: recordId, user_id: userId, intent_uuid: intentId } });
    items = [deletion, insert];
    rpc.mockResolvedValueOnce({ data: [], error: null });
    const query = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    };
    (supabase!.from as jest.Mock).mockReturnValue(query);

    await expect(cancelQueuedTransactionDelete(userId, "queued-delete")).resolves.toBe("canceled");

    expect(updateBudgetState).toHaveBeenCalled();
    expect(removeQueuedMutation).toHaveBeenCalledWith(userId, "queued-delete");
  });

  it("sends the version with a delete and does not count a refused one as done", async () => {
    items = [mutation({ kind: "delete_transaction", payload: { id: recordId, user_id: userId, intent_uuid: intentId, expected_version: 3 } })];
    rpc.mockResolvedValueOnce(createReceipt("conflict"));

    await expect(trySyncMutation(userId, items[0])).resolves.toEqual({
      ok: false, error: "This expense changed elsewhere. Choose which version to keep.", terminal: true,
    });
    expect(rpc).toHaveBeenCalledWith("apply_budget_mutation", expect.objectContaining({
      p_operation: "delete", p_payload: { expected_version: 3, user_id: userId },
    }));
    expect(keepEditConflict).toHaveBeenCalledWith(userId, expect.objectContaining({ id: "queue-entry" }));
  });

  it("retains a recurring update conflict and does not report it as synced", async () => {
    const recurring = mutation({
      kind: "update_recurring_expense",
      payload: { id: recordId, user_id: userId, intent_uuid: intentId, expected_version: 2, amount: 45 },
    });
    items = [recurring];
    rpc.mockResolvedValueOnce(createReceipt("conflict"));

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 0, failCount: 1 });

    expect(rpc).toHaveBeenCalledWith("apply_budget_mutation", expect.objectContaining({
      p_entity: "recurring_expense", p_operation: "update",
      p_payload: { expected_version: 2, amount: 45, user_id: userId },
    }));
    expect(keepRecurringExpenseConflict).toHaveBeenCalledWith(userId, expect.objectContaining({ id: recurring.id }));
  });

  it("does not send a queued delete after its preceding edit conflicts", async () => {
    const update = mutation({
      id: "queued-edit",
      kind: "update_transaction",
      payload: { id: recordId, user_id: userId, intent_uuid: intentId, amount: 30, expected_version: 1 },
    });
    const deletion = mutation({
      id: "queued-delete",
      kind: "delete_transaction",
      payload: { id: recordId, user_id: userId, intent_uuid: "44444444-4444-4444-8444-444444444444", expected_version: 2 },
    });
    // Stored newest first; the sync policy must send the edit before its dependent delete.
    items = [deletion, update];
    rpc.mockResolvedValueOnce(createReceipt("conflict"));
    await AsyncStorage.setItem(`@cediwise_edit_conflicts:${userId}`, "[]");
    const { keepEditConflict: keepConflict } = jest.requireActual("../editConflicts") as typeof import("../editConflicts");
    (keepEditConflict as jest.Mock).mockImplementation(keepConflict);

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 0, failCount: 1 });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("apply_budget_mutation", expect.objectContaining({
      p_operation: "update",
      p_payload: expect.objectContaining({ expected_version: 1, user_id: userId }),
    }));
    expect(removeQueuedMutation).toHaveBeenCalledWith(userId, deletion.id);
    expect(removeQueuedMutation).toHaveBeenCalledWith(userId, update.id);
    expect(items).toEqual([]);
  });

  it("applies an offline edit before its dependent delete when the server version is unchanged", async () => {
    const updateIntent = "55555555-5555-4555-8555-555555555555";
    const deleteIntent = "66666666-6666-4666-8666-666666666666";
    const update = mutation({
      id: "queued-edit",
      kind: "update_transaction",
      payload: { id: recordId, user_id: userId, intent_uuid: updateIntent, amount: 30, expected_version: 1 },
    });
    const deletion = mutation({
      id: "queued-delete",
      kind: "delete_transaction",
      payload: { id: recordId, user_id: userId, intent_uuid: deleteIntent, expected_version: 2 },
    });
    items = [deletion, update];
    rpc.mockResolvedValueOnce(createReceipt("applied", recordId, updateIntent))
      .mockResolvedValueOnce(createReceipt("applied", recordId, deleteIntent));

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 2, failCount: 0 });

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.map(([name, args]) => [name, args.p_operation, args.p_payload.expected_version])).toEqual([
      ["apply_budget_mutation", "update", 1],
      ["apply_budget_mutation", "delete", 2],
    ]);
    expect((removeQueuedMutation as jest.Mock).mock.calls.map(([, id]) => id)).toEqual([update.id, deletion.id]);
    expect(keepEditConflict).not.toHaveBeenCalled();
    expect(items).toEqual([]);
  });

  it("clears an edit whose immutable receipt says the row is gone and reports stale state", async () => {
    rpc.mockResolvedValueOnce(createReceipt("not_found"));
    (rejectMissingBudgetMutation as jest.Mock).mockImplementation(async (_accountId, id) => {
      items = items.filter((item) => item.id !== id);
    });

    await expect(trySyncMutation(userId, items[0])).resolves.toEqual({
      ok: false,
      error: "This budget record was removed on another device. The stale local edit was cleared.",
      terminal: true,
    });
    expect(rejectMissingBudgetMutation).toHaveBeenCalledWith(userId, "queue-entry");
    expect(items).toHaveLength(0);
  });

  it("retains the intent when a retry's receipt lookup fails", async () => {
    items = [mutation({ retryCount: 1 })];
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Receipt lookup failed" } });

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 0, failCount: 1 });

    expect(rpc.mock.calls).toEqual([["read_budget_mutation_receipt", { p_intent_uuid: intentId }]]);
    expect(items[0].lastError).toBe("Receipt lookup failed");
  });

  it("keeps the outgoing account's write queued if the account changes during receipt lookup", async () => {
    items = [mutation({ retryCount: 1 })];
    rpc.mockImplementationOnce(async () => {
      getSession.mockResolvedValue({ data: { session: { user: { id: recordId } } }, error: null });
      return createReceipt();
    });

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 0, failCount: 1 });

    expect(rpc.mock.calls).toEqual([["read_budget_mutation_receipt", { p_intent_uuid: intentId }]]);
    expect(removeQueuedMutation).not.toHaveBeenCalled();
    expect(items[0].lastError).toContain("active account changed");
  });

  it("does not report an account change when the session cannot be read offline", async () => {
    items = [mutation()];
    getSession.mockResolvedValue({ data: { session: null }, error: new Error("fetch failed") });

    const result = await trySyncMutation(userId, items[0]);

    expect(result).toEqual({ ok: false, error: expect.stringContaining("waiting for a connection"), terminal: false });
    expect(result).not.toHaveProperty("cancelled");
    expect(rpc).not.toHaveBeenCalled();
    expect(removeQueuedMutation).not.toHaveBeenCalled();
    expect(items).toHaveLength(1);
  });

  it("says the session is waiting for a connection, not an account change, when a recurring retry runs offline", async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: new Error("fetch failed") });

    const result = await retryRecurringExpenseConflictMutation(userId, recordId, "mutation-offline", recordId);

    expect(result).toEqual({ ok: false, error: expect.stringContaining("waiting for a connection") });
    expect(JSON.stringify(result)).not.toContain("active account changed");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("bounds a sync the server never answers and leaves the write queued", async () => {
    items = [mutation()];
    let releaseRequest: (value: unknown) => void = () => undefined;
    rpc.mockImplementationOnce(() => new Promise((resolve) => { releaseRequest = resolve; }));

    const result = await trySyncMutationWithin(userId, items[0], 50);

    expect(result).toMatchObject({ ok: false, terminal: false, error: expect.stringContaining("Saved on this device") });
    expect(removeQueuedMutation).not.toHaveBeenCalled();
    // Release the hung request so the shared sync lock is free for later tests.
    releaseRequest({ data: null, error: { message: "test cleanup" } });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  it("still reports an account change when a different account is signed in", async () => {
    items = [mutation()];
    getSession.mockResolvedValue({ data: { session: { user: { id: recordId }, access_token: "token-b" } }, error: null });

    await expect(trySyncMutation(userId, items[0])).resolves.toMatchObject({
      ok: false, error: expect.stringContaining("active account changed"),
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("waits for an earlier edit to the same record even during immediate sync", async () => {
    const laterIntent = "44444444-4444-4444-8444-444444444444";
    const earlier = mutation({ retryCount: 1 });
    const later = mutation({
      id: "later-edit",
      payload: { ...earlier.payload, intent_uuid: laterIntent, amount: 70 },
    });
    items = [later, earlier];

    await expect(trySyncMutation(userId, later)).resolves.toEqual({
      ok: false, error: "An earlier change to this budget record is waiting to sync.",
    });
    expect(rpc).not.toHaveBeenCalled();

    await expect(trySyncMutation(userId, earlier)).resolves.toEqual({ ok: true });
    rpc.mockResolvedValueOnce({ data: [], error: null }).mockResolvedValueOnce({
      data: [{ intent_uuid: laterIntent, record_id: recordId, revision: 18, outcome: "applied" }],
      error: null,
    });
    await expect(trySyncMutation(userId, later)).resolves.toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("apply_budget_mutation", expect.objectContaining({
      p_intent_uuid: laterIntent, p_payload: { user_id: userId, amount: 70 },
    }));
  });

  it("sends only editable columns for an update, not the replay snapshot metadata", async () => {
    const completeMutation = mutation({
      payload: {
        id: recordId, user_id: userId, intent_uuid: intentId, bucket: "needs", category_id: null,
        amount: 30, note: "edited", occurred_at: "2026-11-28T00:00:00.000Z", cycle_id: "55555555-5555-4555-8555-555555555555",
        source: "manual", debt_id: "66666666-6666-4666-8666-666666666666", created_at: "2026-11-01T00:00:00.000Z",
      },
    });
    items = [completeMutation];
    await expect(trySyncMutation(userId, completeMutation)).resolves.toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("apply_budget_mutation", expect.objectContaining({
      p_payload: { user_id: userId, bucket: "needs", category_id: null, amount: 30, note: "edited", occurred_at: "2026-11-28T00:00:00.000Z" },
    }));
  });

  it("holds category deletion behind an earlier expense that still references it", async () => {
    const categoryId = "77777777-7777-4777-8777-777777777777";
    const expense = mutation({
      id: "expense", kind: "insert_transaction", createdAt: "2026-11-29T12:00:00.000Z",
      payload: { id: recordId, user_id: userId, intent_uuid: intentId, category_id: categoryId, amount: 10 },
    });
    const deletion = mutation({
      id: "category-delete", kind: "delete_category", createdAt: "2026-11-29T12:01:00.000Z",
      payload: { id: categoryId, user_id: userId, intent_uuid: "88888888-8888-4888-8888-888888888888" },
    });
    items = [deletion, expense];
    await expect(trySyncMutation(userId, deletion)).resolves.toEqual({
      ok: false, error: "An earlier expense using this category is waiting to sync.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps newer profile preference writes behind an earlier pending preference", async () => {
    const older = mutation({
      id: "older-profile", kind: "upsert_profile", createdAt: "2026-11-29T12:00:00.000Z",
      payload: { id: userId, local_prefs: { budgetEnforcement: "strict" } },
    });
    const newer = mutation({
      id: "newer-profile", kind: "upsert_profile", createdAt: "2026-11-29T12:01:00.000Z",
      payload: { id: userId, local_prefs: { budgetEnforcement: "flexible" } },
    });
    items = [newer, older];
    const profileUpsert = jest.fn().mockResolvedValue({ error: null });
    (supabase!.from as jest.Mock).mockReturnValue({ upsert: profileUpsert });

    await expect(trySyncMutation(userId, newer)).resolves.toEqual({
      ok: false, error: "An earlier budget preference change is waiting to sync.",
    });
    expect(profileUpsert).not.toHaveBeenCalled();
    await expect(trySyncMutation(userId, older)).resolves.toEqual({ ok: true });
    await expect(trySyncMutation(userId, newer)).resolves.toEqual({ ok: true });
    expect(items).toHaveLength(0);
  });

  it("does not send a mutation removed from the queue before the request", async () => {
    (loadBudgetQueue as jest.Mock).mockResolvedValueOnce({ items });
    items = [];

    await expect(flushBudgetQueue(userId)).resolves.toEqual({ okCount: 0, failCount: 1 });

    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    { id: recordId, user_id: userId },
    { id: recordId, user_id: recordId, intent_uuid: intentId },
  ])("rejects missing intent or mismatched owner before calling the RPC", async (payload) => {
    items = [mutation({ payload })];

    await expect(trySyncMutation(userId, items[0])).resolves.toMatchObject({ ok: false });

    expect(rpc).not.toHaveBeenCalled();
    expect(items).toHaveLength(1);
  });
});

describe("revision checked vault rollover sync", () => {
  const id = "33333333-3333-4333-8333-333333333333";
  const cycleId = "44444444-4444-4444-8444-444444444444";
  let items: BudgetMutation[];

  beforeEach(() => {
    jest.clearAllMocks();
    (readBudgetMutationTerminalFailure as jest.Mock).mockResolvedValue(null);
    items = [];
    (loadBudgetQueue as jest.Mock).mockImplementation(async () => ({ items }));
    (removeQueuedMutation as jest.Mock).mockImplementation(async (_accountId: string, mutationId: string) => {
      items = items.filter((item) => item.id !== mutationId);
    });
    (supabase!.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: { user: { id: userId }, access_token: "token-a" } }, error: null,
    });
  });

  const rollover = (payloadOverrides: Record<string, unknown> = {}): BudgetMutation => ({
    id: "rollover-queue-entry",
    userId,
    kind: "insert_vault_deposit",
    payload: {
      id,
      user_id: userId,
      source: "cycle_rollover",
      source_cycle_id: cycleId,
      amount: 98,
      expected_history_revision: "6",
      expected_income_revision: "4",
      disposable_income: 100,
      ...payloadOverrides,
    },
    createdAt: "2026-11-29T12:00:00.000Z",
    retryCount: 0,
  });

  it("uses the guarded RPC and validates its confirmation", async () => {
    items = [rollover()];
    (supabase!.rpc as jest.Mock).mockResolvedValue({
      data: { id, source_cycle_id: cycleId, amount: 98, revision: "6", outcome: "inserted" }, error: null,
    });
    await expect(trySyncMutation(userId, rollover())).resolves.toEqual({ ok: true });
    expect(supabase!.rpc).toHaveBeenCalledWith("insert_budget_rollover_deposit", expect.objectContaining({
      p_expected_revision: "6", p_expected_income_revision: "4", p_source_cycle_id: cycleId, p_amount: 98, p_disposable_income: 100,
    }));
    expect(supabase!.from).not.toHaveBeenCalledWith("vault_deposits");
  });

  it("rejects a stale snapshot without falling back to direct insert", async () => {
    items = [rollover()];
    (supabase!.rpc as jest.Mock).mockResolvedValue({
      data: null, error: { code: "40001", message: "budget history revision changed" },
    });
    await expect(trySyncMutation(userId, rollover())).resolves.toMatchObject({ ok: false, error: "budget history revision changed" });
    expect(supabase!.from).not.toHaveBeenCalledWith("vault_deposits");
  });
});

describe("atomic debt-payment outbox sync", () => {
  const clientId = "55555555-5555-4555-8555-555555555551";
  const debtId = "55555555-5555-4555-8555-555555555552";
  const transactionId = "55555555-5555-4555-8555-555555555553";
  const cycleId = "55555555-5555-4555-8555-555555555554";
  const paymentId = "55555555-5555-4555-8555-555555555555";
  let items: BudgetMutation[];

  beforeEach(() => {
    jest.clearAllMocks();
    items = [];
    (loadBudgetQueue as jest.Mock).mockImplementation(async () => ({ items }));
    (removeQueuedMutation as jest.Mock).mockImplementation(async (_accountId: string, mutationId: string) => {
      items = items.filter((item) => item.id !== mutationId);
    });
    (readBudgetMutationTerminalFailure as jest.Mock).mockResolvedValue(null);
    (supabase!.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: { user: { id: userId }, access_token: "token-a" } }, error: null,
    });
    (supabase!.rpc as jest.Mock).mockResolvedValue({ data: null, error: null });
  });

  const mutation = (kind: "record_debt_payment" | "void_debt_payment", payload: Record<string, unknown>): BudgetMutation => ({
    id: clientId,
    userId,
    kind,
    payload,
    createdAt: "2026-12-07T12:00:00.000Z",
    retryCount: 0,
  });

  it("routes a current payment intent to the atomic RPC", async () => {
    const queued = mutation("record_debt_payment", {
      client_id: clientId,
      debt_id: debtId,
      amount: 20,
      budget_transaction_id: transactionId,
      cycle_id: cycleId,
      category_id: null,
      occurred_at: "2026-12-07T12:00:00.000Z",
      interest_rate_at_payment: 12.5,
    });
    items = [queued];

    await expect(trySyncMutation(userId, queued)).resolves.toEqual({ ok: true });
    expect(supabase!.rpc).toHaveBeenCalledWith("record_debt_payment", {
      p_client_id: clientId,
      p_debt_id: debtId,
      p_amount: 20,
      p_budget_transaction_id: transactionId,
      p_cycle_id: cycleId,
      p_category_id: null,
      p_occurred_at: "2026-12-07T12:00:00.000Z",
      p_interest_rate_at_payment: 12.5,
    });
    expect(supabase!.from).not.toHaveBeenCalledWith("debts");
  });

  it("routes a void intent to its idempotent RPC", async () => {
    const queued = mutation("void_debt_payment", {
      client_id: clientId,
      payment_id: paymentId,
    });
    items = [queued];

    await expect(trySyncMutation(userId, queued)).resolves.toEqual({ ok: true });
    expect(supabase!.rpc).toHaveBeenCalledWith("void_debt_payment", {
      p_client_id: clientId,
      p_payment_id: paymentId,
    });
  });

  it("retries a payment after a lost response with the same client id and clears it once", async () => {
    const queued = mutation("record_debt_payment", {
      client_id: clientId,
      debt_id: debtId,
      amount: 20,
      budget_transaction_id: transactionId,
      cycle_id: cycleId,
      category_id: null,
      occurred_at: "2026-12-07T12:00:00.000Z",
      interest_rate_at_payment: null,
    });
    items = [queued];
    // First response is lost after the server may already have committed the payment.
    (supabase!.rpc as jest.Mock)
      .mockResolvedValueOnce({ data: null, error: { message: "fetch failed", code: "" } })
      .mockResolvedValueOnce({ data: null, error: null });

    await expect(trySyncMutation(userId, queued)).resolves.toMatchObject({ ok: false });
    expect(items).toHaveLength(1);

    await flushBudgetQueue(userId);

    const calls = (supabase!.rpc as jest.Mock).mock.calls.filter(([name]) => name === "record_debt_payment");
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
    expect(calls[0][1]).toMatchObject({ p_client_id: clientId });
    expect(items).toHaveLength(0);
  });

  describe("debt payment persistence boundary", () => {
    const paymentPayload = () => ({
      client_id: clientId,
      debt_id: debtId,
      amount: 20,
      budget_transaction_id: transactionId,
      cycle_id: cycleId,
      category_id: null,
      occurred_at: "2026-12-07T12:00:00.000Z",
      interest_rate_at_payment: null,
    });

    it("keeps a payment queued when the server cannot be reached", async () => {
      const queued = mutation("record_debt_payment", paymentPayload());
      items = [queued];
      (supabase!.rpc as jest.Mock).mockResolvedValueOnce({ data: null, error: { code: "", message: "fetch failed" } });

      const result = await trySyncMutation(userId, queued);
      expect(result).toMatchObject({ ok: false });
      expect(result).not.toMatchObject({ terminal: true });
      expect(items).toHaveLength(1);
    });

    it("acknowledges a payment only after the RPC succeeds", async () => {
      const queued = mutation("record_debt_payment", paymentPayload());
      items = [queued];
      (supabase!.rpc as jest.Mock).mockResolvedValueOnce({ data: null, error: null });

      await expect(trySyncMutation(userId, queued)).resolves.toEqual({ ok: true });
    });
  });

  it("does not send a payment while its queued debt create is still offline", async () => {
    const debtCreate: BudgetMutation = {
      id: "55555555-5555-4555-8555-555555555556",
      userId,
      kind: "insert_debt",
      payload: { id: debtId, user_id: userId, name: "Loan" },
      createdAt: "2026-12-07T11:00:00.000Z",
      retryCount: 0,
    };
    const payment = mutation("record_debt_payment", {
      client_id: clientId,
      debt_id: debtId,
      amount: 20,
      budget_transaction_id: transactionId,
      cycle_id: cycleId,
      category_id: null,
      occurred_at: "2026-12-07T12:00:00.000Z",
      interest_rate_at_payment: null,
    });
    items = [payment, debtCreate]; // Durable budget queues are newest first.
    (supabase!.from as jest.Mock).mockReturnValueOnce({
      insert: jest.fn().mockResolvedValue({ error: { message: "offline" } }),
    });

    await expect(trySyncMutation(userId, payment)).resolves.toMatchObject({ ok: false });
    expect(supabase!.rpc).not.toHaveBeenCalled();
    expect(items).toHaveLength(2);
  });

  it("also holds a background payment flush behind its offline debt create", async () => {
    const debtCreate: BudgetMutation = {
      id: "55555555-5555-4555-8555-555555555556",
      userId,
      kind: "insert_debt",
      payload: { id: debtId, user_id: userId, name: "Loan" },
      createdAt: "2026-12-07T11:00:00.000Z",
      retryCount: 0,
    };
    const payment = mutation("record_debt_payment", {
      client_id: clientId,
      debt_id: debtId,
      amount: 20,
      budget_transaction_id: transactionId,
      cycle_id: cycleId,
      category_id: null,
      occurred_at: "2026-12-07T12:00:00.000Z",
      interest_rate_at_payment: null,
    });
    items = [payment, debtCreate];
    (supabase!.from as jest.Mock).mockReturnValueOnce({
      insert: jest.fn().mockResolvedValue({ error: { message: "offline" } }),
    });

    await flushBudgetQueue(userId);

    expect(supabase!.rpc).not.toHaveBeenCalled();
    expect(items).toHaveLength(2);
  });

  it("keeps a later repayment behind an earlier void on the same debt", async () => {
    const earlierVoid = {
      ...mutation("void_debt_payment", {
        client_id: "55555555-5555-4555-8555-555555555557",
        payment_id: paymentId,
        debt_id: debtId,
      }),
      id: "55555555-5555-4555-8555-555555555557",
    };
    const laterPayment = mutation("record_debt_payment", {
      client_id: clientId,
      debt_id: debtId,
      amount: 80,
      budget_transaction_id: transactionId,
      cycle_id: cycleId,
      category_id: null,
      occurred_at: "2026-12-07T12:00:00.000Z",
      interest_rate_at_payment: null,
    });
    items = [laterPayment, earlierVoid];

    await expect(trySyncMutation(userId, laterPayment)).resolves.toMatchObject({ ok: false });
    expect(supabase!.rpc).not.toHaveBeenCalled();
    expect(items).toHaveLength(2);
  });

  it("rejects an old balance-snapshot payload without overwriting debt", async () => {
    const queued = mutation("record_debt_payment", {
      id: debtId,
      remaining_amount: 0,
      is_active: false,
    });
    items = [queued];

    await expect(trySyncMutation(userId, queued)).resolves.toMatchObject({ ok: false, terminal: true });
    expect(supabase!.rpc).not.toHaveBeenCalled();
    expect(supabase!.from).not.toHaveBeenCalledWith("debts");
    expect(rejectMissingBudgetMutation).toHaveBeenCalledWith(userId, clientId);
  });
});
