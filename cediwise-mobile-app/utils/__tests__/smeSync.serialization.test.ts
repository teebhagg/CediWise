/* eslint-disable import/first */
const mockQueueByUser = new Map<string, any[]>();
let mockQueueLoadSnapshots: (any[] | null)[] = [];
const mockFrom = jest.fn();
const mockInsert = jest.fn();
const mockUpsert = jest.fn();
const mockSelect = jest.fn();
const mockMaybeSingle = jest.fn();
const mockEq = jest.fn();
const mockRpc = jest.fn();
const mockSMEStates = new Map<string, any>();
let mockActiveUserId: string | null = "00000000-0000-4000-8000-000000000001";
let mockSessionError: { message: string } | null = null;
let mockAuthStateCallback: ((event: string, session?: { user: { id: string } } | null) => void) | null = null;

jest.mock("../smeStorage", () => ({
  loadSMEQueue: async (userId: string) => {
    const snapshot = mockQueueLoadSnapshots.shift();
    return { items: [...(snapshot ?? mockQueueByUser.get(userId) ?? [])] };
  },
  updateSMEQueuedMutation: async (
    userId: string,
    mutationId: string,
    patch: Record<string, unknown>,
  ) => {
    const items = mockQueueByUser.get(userId) ?? [];
    mockQueueByUser.set(
      userId,
      items.map((item) => item.id === mutationId ? { ...item, ...patch } : item),
    );
  },
  removeSMEQueuedMutation: async (userId: string, mutationId: string) => {
    mockQueueByUser.set(
      userId,
      (mockQueueByUser.get(userId) ?? []).filter((item) => item.id !== mutationId),
    );
  },
  removeSMEQueuedMutations: async (userId: string, mutationIds: string[]) => {
    const ids = new Set(mutationIds);
    mockQueueByUser.set(
      userId,
      (mockQueueByUser.get(userId) ?? []).filter((item) => !ids.has(item.id)),
    );
  },
  loadSMEState: async (userId: string) => mockSMEStates.get(userId) ?? {
    version: 1,
    userId,
    profile: null,
    transactions: [],
    categories: [],
    draftBatchTransactions: [],
    lastUsedType: null,
    lastUsedCategory: null,
    lastUsedPaymentMethod: null,
    updatedAt: new Date().toISOString(),
  },
  updateSMEState: async (
    userId: string,
    update: (state: any) => any,
    afterPersist?: (state: any) => void | Promise<void>,
  ) => {
    const current = mockSMEStates.get(userId) ?? {
      version: 1,
      userId,
      profile: null,
      transactions: [],
      categories: [],
      draftBatchTransactions: [],
      lastUsedType: null,
      lastUsedCategory: null,
      lastUsedPaymentMethod: null,
      updatedAt: new Date().toISOString(),
    };
    const next = update(current);
    mockSMEStates.set(userId, next);
    await afterPersist?.(next);
    return next;
  },
}));

jest.mock("../supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { user: mockActiveUserId ? { id: mockActiveUserId } : null } },
        error: mockSessionError,
      }),
      onAuthStateChange: (callback: (event: string, session?: { user: { id: string } } | null) => void) => {
        mockAuthStateCallback = callback;
        return { data: { subscription: { unsubscribe: jest.fn() } } };
      },
    },
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

import {
  applySMETransactionPatch,
  flushSMEQueue,
  flushSMEQueueUntilMutationIdsCleared,
  resolveSMETransactionConflict,
  trySyncSMEMutation,
} from "../smeSync";

const USER_ID = "00000000-0000-4000-8000-000000000001";

function transactionMutation(id: string, createdAt = "2026-11-28T00:00:00.000Z") {
  return {
    id: `mutation-${id}`,
    userId: USER_ID,
    kind: "sme_insert_transaction" as const,
    payload: {
      id,
      user_id: USER_ID,
      type: "income",
      amount: 20,
      description: "Sale",
      category: "Sales",
      transaction_date: "2026-11-28",
    },
    createdAt,
    retryCount: 0,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

describe("SME queue serialization", () => {
  it("rebases only patched fields over the canonical server row and recalculates merged VAT", () => {
    const canonical = {
      id: "00000000-0000-4000-8000-000000000099",
      userId: USER_ID,
      type: "income" as const,
      amount: 200,
      description: "Saved by another device",
      category: "Sales",
      transactionDate: "2026-11-28",
      paymentMethod: "cash" as const,
      vatApplicable: true,
      vatAmount: 33.33,
      auditReason: null,
      revision: 4,
      notes: null,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };
    const notesCorrection = applySMETransactionPatch(canonical, { notes: "Local note" });
    expect(notesCorrection).toMatchObject({ amount: 200, description: "Saved by another device", notes: "Local note", revision: 4 });

    const amountCorrection = applySMETransactionPatch(canonical, { amount: 175 });
    expect(amountCorrection).toMatchObject({ amount: 175, vatApplicable: true, vatAmount: 29.17 });
  });

  beforeEach(() => {
    mockQueueByUser.clear();
    mockQueueLoadSnapshots = [];
    mockSMEStates.clear();
    mockActiveUserId = USER_ID;
    mockSessionError = null;
    mockInsert.mockReset().mockResolvedValue({ error: null });
    mockUpsert.mockReset().mockResolvedValue({ error: null });
    mockSelect.mockReset();
    mockMaybeSingle.mockReset().mockResolvedValue({
      data: { id: "00000000-0000-4000-8000-000000000000" },
      error: null,
    });
    mockEq.mockReset();
    mockFrom.mockReset().mockImplementation(() => ({
      insert: mockInsert,
      upsert: (...args: unknown[]) => {
        const write = mockUpsert(...args);
        return {
          select: (...selectArgs: unknown[]) => {
            mockSelect(...selectArgs);
            return {
              maybeSingle: async () => {
                const writeResult = await write;
                if (writeResult?.error) return writeResult;
                return mockMaybeSingle();
              },
            };
          },
        };
      },
      select: (...args: unknown[]) => {
        mockSelect(...args);
        return {
          eq: (...eqArgs: unknown[]) => {
            mockEq(...eqArgs);
            return {
              eq: (...nextEqArgs: unknown[]) => {
                mockEq(...nextEqArgs);
                return { maybeSingle: mockMaybeSingle };
              },
              maybeSingle: mockMaybeSingle,
            };
          },
        };
      },
    }));
    mockRpc.mockReset().mockResolvedValue({
      data: { status: "applied", revision: 1 },
      error: null,
    });
  });

  it("serializes concurrent flushes and retries inserts with their stable row ID", async () => {
    const first = transactionMutation("00000000-0000-4000-8000-000000000011");
    mockQueueByUser.set(USER_ID, [first]);
    const pendingInsert = deferred<{ data: { status: string; revision: number }; error: null }>();
    mockRpc.mockReturnValue(pendingInsert.promise);

    const firstFlush = flushSMEQueue(USER_ID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const secondFlush = flushSMEQueue(USER_ID);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("sme_apply_transaction_mutation", expect.objectContaining({
      p_action: "created",
      p_transaction_id: first.payload.id,
      p_transaction: expect.objectContaining(first.payload),
    }));

    pendingInsert.resolve({ data: { status: "applied", revision: 1 }, error: null });
    await Promise.all([firstFlush, secondFlush]);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockQueueByUser.get(USER_ID)).toEqual([]);
  });

  it("stops the remaining flush when the active account changes", async () => {
    const first = transactionMutation("00000000-0000-4000-8000-000000000021");
    const second = transactionMutation(
      "00000000-0000-4000-8000-000000000022",
      "2026-11-28T00:00:01.000Z",
    );
    mockQueueByUser.set(USER_ID, [first, second]);
    const pendingInsert = deferred<{ data: { status: string; revision: number }; error: null }>();
    mockRpc.mockReturnValue(pendingInsert.promise);

    const flush = flushSMEQueue(USER_ID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    mockActiveUserId = "00000000-0000-4000-8000-000000000002";
    pendingInsert.resolve({ data: { status: "applied", revision: 1 }, error: null });

    const result = await flush;
    expect(result.cancelled).toBe(true);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockQueueByUser.get(USER_ID)?.map((item) => item.id)).toEqual([second.id]);
  });

  it("does not replay a selected mutation after an overlapping caller clears it", async () => {
    const mutation = transactionMutation("00000000-0000-4000-8000-000000000031");
    mockQueueByUser.set(USER_ID, [mutation]);
    const pendingUpsert = deferred<{ data: { status: string; revision: number }; error: null }>();
    mockRpc.mockReturnValue(pendingUpsert.promise);

    const firstAttempt = trySyncSMEMutation(USER_ID, mutation);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const secondAttempt = trySyncSMEMutation(USER_ID, mutation);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockRpc).toHaveBeenCalledTimes(1);
    pendingUpsert.resolve({ data: { status: "applied", revision: 1 }, error: null });
    await Promise.all([firstAttempt, secondAttempt]);

    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockQueueByUser.get(USER_ID)).toEqual([]);
  });

  it("rechecks a stale selected successor after atomically discarding the row queue", async () => {
    const rowId = "00000000-0000-4000-8000-000000000032";
    const first = {
      ...transactionMutation(rowId),
      id: "terminal-correction",
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation(rowId).payload,
        operation_id: "00000000-0000-4000-8000-000000000033",
        expected_revision: 1,
        patch: { amount: 25 },
      },
      terminalOutcome: "conflict",
      lastError: "Newer saved version",
    };
    const successor = {
      ...transactionMutation(rowId),
      id: "queued-successor",
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation(rowId).payload,
        operation_id: "00000000-0000-4000-8000-000000000034",
        expected_revision: 2,
        patch: { notes: "Should be discarded" },
      },
    };
    mockQueueByUser.set(USER_ID, [first, successor]);
    const pendingServerRead = deferred<{ data: Record<string, unknown>; error: null }>();
    mockMaybeSingle.mockReturnValue(pendingServerRead.promise);

    const resolution = resolveSMETransactionConflict(USER_ID, rowId, "use_server");
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Simulate a flush that selected the successor after observing the old
    // implementation's intermediate queue state between per-item removals.
    mockQueueLoadSnapshots = [null, [successor]];
    const waitingFlush = flushSMEQueue(USER_ID);
    pendingServerRead.resolve({
      data: {
        id: rowId,
        user_id: USER_ID,
        type: "income",
        amount: 20,
        description: "Saved row",
        category: "Sales",
        transaction_date: "2026-11-28",
        payment_method: "cash",
        vat_applicable: false,
        vat_amount: 0,
        notes: null,
        revision: 3,
        created_at: "2026-11-28T00:00:00.000Z",
        updated_at: "2026-11-28T00:00:00.000Z",
      },
      error: null,
    });

    const [resolved] = await Promise.all([resolution, waitingFlush]);
    expect(resolved).toEqual({ ok: true });
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockQueueByUser.get(USER_ID)).toEqual([]);
  });

  it("does not clear cached ledger data when the account changes during conflict resolution", async () => {
    const rowId = "00000000-0000-4000-8000-000000000035";
    const mutation = {
      ...transactionMutation(rowId),
      id: "terminal-account-change",
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation(rowId).payload,
        operation_id: "00000000-0000-4000-8000-000000000036",
        expected_revision: 1,
        patch: { amount: 25 },
      },
      terminalOutcome: "conflict",
      lastError: "Newer saved version",
    };
    mockQueueByUser.set(USER_ID, [mutation]);
    const cachedRow = {
      id: rowId,
      userId: USER_ID,
      type: "income",
      amount: 25,
      description: "Local row",
      category: "Sales",
      transactionDate: "2026-11-28",
      paymentMethod: "cash",
      vatApplicable: false,
      vatAmount: 0,
      revision: 1,
      notes: null,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };
    mockSMEStates.set(USER_ID, {
      version: 1,
      userId: USER_ID,
      profile: null,
      transactions: [cachedRow],
      categories: [],
      draftBatchTransactions: [],
      lastUsedType: null,
      lastUsedCategory: null,
      lastUsedPaymentMethod: null,
      updatedAt: "2026-11-28T00:00:00.000Z",
    });
    const pendingServerRead = deferred<{ data: null; error: null }>();
    mockMaybeSingle.mockReturnValue(pendingServerRead.promise);

    const resolution = resolveSMETransactionConflict(USER_ID, rowId, "use_server");
    await new Promise((resolve) => setTimeout(resolve, 0));
    mockActiveUserId = "00000000-0000-4000-8000-000000000002";
    mockAuthStateCallback?.("SIGNED_IN", { user: { id: mockActiveUserId } });
    pendingServerRead.resolve({ data: null, error: null });

    await expect(resolution).resolves.toMatchObject({ ok: false });
    expect(mockSMEStates.get(USER_ID)?.transactions).toEqual([cachedRow]);
    expect(mockQueueByUser.get(USER_ID)).toEqual([mutation]);
  });

  it("cancels a queued dispatch when sign-out and same-account sign-in occur while it waits for the mutation lock", async () => {
    const rowId = "00000000-0000-4000-8000-000000000037";
    const successorRowId = "00000000-0000-4000-8000-000000000040";
    const first = {
      ...transactionMutation(rowId),
      id: "terminal-head",
      kind: "sme_update_transaction" as const,
      payload: { ...transactionMutation(rowId).payload, operation_id: "00000000-0000-4000-8000-000000000038", patch: { amount: 25 } },
      terminalOutcome: "conflict",
    };
    const successor = {
      ...transactionMutation(successorRowId),
      id: "waiting-successor",
      kind: "sme_update_transaction" as const,
      payload: { ...transactionMutation(successorRowId).payload, operation_id: "00000000-0000-4000-8000-000000000039", expected_revision: 1, patch: { notes: "Retry after re-auth" } },
    };
    mockQueueByUser.set(USER_ID, [first, successor]);
    const pendingServerRead = deferred<{ data: Record<string, unknown>; error: null }>();
    mockMaybeSingle.mockReturnValue(pendingServerRead.promise);

    const resolution = resolveSMETransactionConflict(USER_ID, rowId, "use_server");
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The outbox sees the transient selection it could have observed between
    // the old implementation's per-item queue removals.
    mockQueueLoadSnapshots = [null, [successor]];
    const waitingFlush = flushSMEQueue(USER_ID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    mockAuthStateCallback?.("SIGNED_OUT", null);
    mockActiveUserId = USER_ID;
    mockAuthStateCallback?.("SIGNED_IN", { user: { id: USER_ID } });
    pendingServerRead.resolve({
      data: {
        id: rowId,
        user_id: USER_ID,
        type: "income",
        amount: 20,
        description: "Saved row",
        category: "Sales",
        transaction_date: "2026-11-28",
        payment_method: "cash",
        vat_applicable: false,
        vat_amount: 0,
        notes: null,
        revision: 3,
        created_at: "2026-11-28T00:00:00.000Z",
        updated_at: "2026-11-28T00:00:00.000Z",
      },
      error: null,
    });

    const [resolved, cancelledFlush] = await Promise.all([resolution, waitingFlush]);
    expect(resolved).toMatchObject({ ok: false });
    expect(cancelledFlush).toMatchObject({ cancelled: true });
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockQueueByUser.get(USER_ID)?.map((item) => item.id)).toEqual([first.id, successor.id]);
    expect(mockQueueByUser.get(USER_ID)?.find((item) => item.id === successor.id)?.lastError).toBeUndefined();

    const retry = await flushSMEQueue(USER_ID);
    expect(retry).toMatchObject({ okCount: 1, failCount: 0 });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc.mock.calls[0][1].p_transaction_id).toBe(successorRowId);
    expect(mockQueueByUser.get(USER_ID)?.map((item) => item.id)).toEqual([first.id]);
  });

  it("keeps a mutation queued when its payload belongs to another account", async () => {
    const mutation = transactionMutation("00000000-0000-4000-8000-000000000041");
    mutation.payload.user_id = "00000000-0000-4000-8000-000000000002";
    mockQueueByUser.set(USER_ID, [mutation]);

    const result = await flushSMEQueue(USER_ID);

    expect(result).toEqual({ okCount: 0, failCount: 1 });
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockQueueByUser.get(USER_ID)?.[0].lastError).toBe(
      "SME mutation user does not match its account queue.",
    );
  });

  it("increments retries from persisted queue state when a selected attempt fails twice", async () => {
    const mutation = transactionMutation("00000000-0000-4000-8000-000000000051");
    mockQueueByUser.set(USER_ID, [mutation]);
    mockRpc.mockResolvedValue({ data: null, error: { message: "temporary network failure" } });

    await trySyncSMEMutation(USER_ID, mutation);
    await trySyncSMEMutation(USER_ID, mutation);

    expect(mockQueueByUser.get(USER_ID)?.[0].retryCount).toBe(2);
    expect(mockQueueByUser.get(USER_ID)?.[0].lastError).toBe(
      "temporary network failure",
    );
  });

  it("flushes earlier same-row corrections before the selected correction and advances its revision", async () => {
    const rowId = "00000000-0000-4000-8000-000000000052";
    const first = {
      ...transactionMutation(rowId),
      id: "correction-first",
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation(rowId).payload,
        operation_id: "00000000-0000-4000-8000-000000000053",
        expected_revision: 1,
        audit_reason: "First correction",
        patch: { amount: 25 },
      },
    };
    const selected = {
      ...transactionMutation(rowId),
      id: "correction-second",
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation(rowId).payload,
        operation_id: "00000000-0000-4000-8000-000000000054",
        expected_revision: 1,
        audit_reason: "Second correction",
        patch: { description: "Updated description" },
      },
    };
    mockQueueByUser.set(USER_ID, [first, selected]);
    mockRpc.mockImplementation(async (_name: string, args: Record<string, any>) => ({
      data: { status: "applied", revision: Number(args.p_expected_revision) + 1, applied_revision: Number(args.p_expected_revision) + 1 },
      error: null,
    }));

    const result = await trySyncSMEMutation(USER_ID, selected);

    expect(result).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockRpc.mock.calls.map(([, args]) => args.p_expected_revision)).toEqual([1, 2]);
    expect(mockRpc.mock.calls.map(([, args]) => args.p_transaction)).toEqual([
      { amount: 25 },
      { description: "Updated description" },
    ]);
    expect(mockQueueByUser.get(USER_ID)).toEqual([]);
  });

  it("drains queued same-row edits during a normal reconnect flush", async () => {
    const rowId = "00000000-0000-4000-8000-000000000058";
    const makeCorrection = (id: string, operationId: string, patch: Record<string, unknown>) => ({
      ...transactionMutation(rowId),
      id,
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation(rowId).payload,
        operation_id: operationId,
        expected_revision: 1,
        audit_reason: "Saved correction",
        patch,
      },
    });
    mockQueueByUser.set(USER_ID, [
      makeCorrection("first-normal", "00000000-0000-4000-8000-000000000059", { amount: 25 }),
      makeCorrection("second-normal", "00000000-0000-4000-8000-000000000060", { notes: "Note" }),
    ]);
    mockRpc.mockImplementation(async (_name: string, args: Record<string, any>) => ({
      data: { status: "applied", revision: Number(args.p_expected_revision) + 1 },
      error: null,
    }));

    const result = await flushSMEQueue(USER_ID);

    expect(result).toMatchObject({ okCount: 2, failCount: 0 });
    expect(mockRpc.mock.calls.map(([, args]) => args.p_expected_revision)).toEqual([1, 2]);
    expect(mockQueueByUser.get(USER_ID)).toEqual([]);
  });

  it("uses the original applied revision after an acknowledgement replay", async () => {
    const rowId = "00000000-0000-4000-8000-000000000061";
    const first = {
      ...transactionMutation(rowId),
      id: "replayed-correction",
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation(rowId).payload,
        operation_id: "00000000-0000-4000-8000-000000000062",
        expected_revision: 1,
        audit_reason: "First change",
        patch: { amount: 25 },
      },
    };
    const second = {
      ...transactionMutation(rowId),
      id: "later-correction",
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation(rowId).payload,
        operation_id: "00000000-0000-4000-8000-000000000063",
        expected_revision: 2,
        audit_reason: "Later change",
        patch: { notes: "Follow-up" },
      },
    };
    mockQueueByUser.set(USER_ID, [first, second]);
    mockRpc.mockImplementation(async (_name: string, args: Record<string, any>) => args.p_mutation_id === first.payload.operation_id
      ? { data: { status: "applied", revision: 3, applied_revision: 2, transaction: null }, error: null }
      : { data: { status: "conflict", revision: 3, transaction: null }, error: null });

    const result = await trySyncSMEMutation(USER_ID, second);

    expect(result.ok).toBe(false);
    expect(mockRpc.mock.calls.map(([, args]) => args.p_expected_revision)).toEqual([1, 2]);
    expect(mockQueueByUser.get(USER_ID)?.find((item) => item.id === second.id)).toMatchObject({ terminalOutcome: "conflict" });
  });

  it("upgrades a queued legacy create without an ID to a persisted stable UUID", async () => {
    const mutation = transactionMutation("00000000-0000-4000-8000-000000000055");
    const { id: _rowId, ...legacyPayload } = mutation.payload;
    const legacyMutation = { ...mutation, payload: legacyPayload };
    mockQueueByUser.set(USER_ID, [legacyMutation]);

    const result = await flushSMEQueue(USER_ID);

    expect(result).toEqual({ okCount: 1, failCount: 0 });
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    const savedPayload = mockRpc.mock.calls[0][1].p_transaction;
    expect(savedPayload.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(mockQueueByUser.get(USER_ID)).toEqual([]);
  });

  it("parks legacy full-row corrections rather than replaying a stale snapshot", async () => {
    const legacy = {
      ...transactionMutation("00000000-0000-4000-8000-000000000056"),
      id: "legacy-correction",
      kind: "sme_update_transaction" as const,
      payload: {
        ...transactionMutation("00000000-0000-4000-8000-000000000056").payload,
        operation_id: "00000000-0000-4000-8000-000000000057",
        expected_revision: 1,
        audit_reason: "Older edit",
      },
    };
    mockQueueByUser.set(USER_ID, [legacy]);

    const result = await trySyncSMEMutation(USER_ID, legacy);

    expect(result.ok).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockQueueByUser.get(USER_ID)?.[0]).toMatchObject({
      terminalOutcome: "conflict",
      lastError: expect.stringContaining("cannot be safely replayed"),
    });
  });

  it("does not report an auth lookup failure as a successful zero-result", async () => {
    const mutation = transactionMutation("00000000-0000-4000-8000-000000000061");
    mockQueueByUser.set(USER_ID, [mutation]);
    mockSessionError = { message: "session lookup failed" };

    const result = await flushSMEQueue(USER_ID);

    expect(result).toMatchObject({
      okCount: 0,
      failCount: 1,
      error: "session lookup failed",
    });
    expect(result.cancelled).toBeUndefined();
    expect(mockQueueByUser.get(USER_ID)).toHaveLength(1);
  });

  it("invalidates queued work across sign-out and sign-in to the same account", async () => {
    const first = transactionMutation("00000000-0000-4000-8000-000000000071");
    const second = transactionMutation(
      "00000000-0000-4000-8000-000000000072",
      "2026-11-28T00:00:01.000Z",
    );
    mockQueueByUser.set(USER_ID, [first, second]);
    const pendingUpsert = deferred<{ data: { status: string; revision: number }; error: null }>();
    mockRpc.mockReturnValue(pendingUpsert.promise);

    const firstFlush = flushSMEQueue(USER_ID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const waitingFlush = flushSMEQueue(USER_ID);
    mockAuthStateCallback?.("SIGNED_OUT", null);
    mockActiveUserId = null;
    mockAuthStateCallback?.("SIGNED_IN", { user: { id: USER_ID } });
    mockActiveUserId = USER_ID;
    pendingUpsert.resolve({ data: { status: "applied", revision: 1 }, error: null });

    const [firstResult, waitingResult] = await Promise.all([
      firstFlush,
      waitingFlush,
    ]);
    expect(firstResult.cancelled).toBe(true);
    expect(waitingResult.cancelled).toBe(true);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockQueueByUser.get(USER_ID)?.map((item) => item.id)).toEqual([
      second.id,
    ]);
  });

  it("does not cancel valid work for a repeated same-user session event", async () => {
    const first = transactionMutation("00000000-0000-4000-8000-000000000081");
    const second = transactionMutation(
      "00000000-0000-4000-8000-000000000082",
      "2026-11-28T00:00:01.000Z",
    );
    mockAuthStateCallback?.("INITIAL_SESSION", { user: { id: USER_ID } });
    mockQueueByUser.set(USER_ID, [first, second]);
    const pendingUpsert = deferred<{ data: { status: string; revision: number }; error: null }>();
    mockRpc.mockReturnValue(pendingUpsert.promise);

    const flush = flushSMEQueue(USER_ID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    mockAuthStateCallback?.("SIGNED_IN", { user: { id: USER_ID } });
    pendingUpsert.resolve({ data: { status: "applied", revision: 1 }, error: null });

    await expect(flush).resolves.toMatchObject({ okCount: 2, failCount: 0 });
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockQueueByUser.get(USER_ID)).toEqual([]);
  });

  it("retains a queued create when its ID is owned by another account", async () => {
    const mutation = transactionMutation("00000000-0000-4000-8000-000000000091");
    mockQueueByUser.set(USER_ID, [mutation]);
    mockRpc.mockResolvedValue({ data: null, error: { message: "SME transaction ID already exists under a different owner." } });

    const result = await flushSMEQueue(USER_ID);

    expect(result).toMatchObject({ failCount: 1 });
    expect(result.error).toBeUndefined();
    expect(mockQueueByUser.get(USER_ID)?.[0]).toMatchObject({
      id: mutation.id,
      lastError: "SME transaction ID already exists under a different owner.",
    });
  });

  it("flushes only requested batch IDs when an unrelated older mutation fails", async () => {
    const unrelated = transactionMutation("00000000-0000-4000-8000-0000000000a1");
    const target = transactionMutation(
      "00000000-0000-4000-8000-0000000000a2",
      "2026-11-28T00:00:01.000Z",
    );
    mockQueueByUser.set(USER_ID, [unrelated, target]);
    mockRpc.mockImplementation((_name: string, args: Record<string, any>) =>
      Promise.resolve(
        args.p_transaction?.id === target.payload.id
          ? { data: { status: "applied", revision: 1 }, error: null }
          : { data: null, error: { message: "unrelated offline" } },
      ),
    );

    const result = await flushSMEQueueUntilMutationIdsCleared(
      USER_ID,
      [target.id],
      { slice: 1, maxRounds: 2 },
    );

    expect(result).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc.mock.calls[0][1].p_transaction.id).toBe(target.payload.id);
    expect(mockQueueByUser.get(USER_ID)?.map((item) => item.id)).toEqual([
      unrelated.id,
    ]);
  });

  it("keeps unavailable-session errors from annotating an unrelated batch row", async () => {
    const unrelated = transactionMutation("00000000-0000-4000-8000-0000000000b1");
    const target = transactionMutation(
      "00000000-0000-4000-8000-0000000000b2",
      "2026-11-28T00:00:01.000Z",
    );
    mockQueueByUser.set(USER_ID, [unrelated, target]);
    mockSessionError = { message: "session lookup failed" };

    const result = await flushSMEQueueUntilMutationIdsCleared(
      USER_ID,
      [target.id],
      { slice: 1, maxRounds: 1 },
    );

    expect(result).toEqual({ ok: false, error: "session lookup failed" });
    expect(mockQueueByUser.get(USER_ID)?.map((item) => item.lastError)).toEqual([
      undefined,
      undefined,
    ]);
  });
});
