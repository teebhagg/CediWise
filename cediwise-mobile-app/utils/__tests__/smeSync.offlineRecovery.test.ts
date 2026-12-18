const mockPersistentStorage = new Map<string, string>();
const mockRemoteTransactions = new Map<string, Record<string, unknown>>();
const mockMutationReceipts = new Map<string, Record<string, unknown>>();
const mockDeletedTransactionIds = new Set<string>();
let mockActiveUserId: string | null = "00000000-0000-4000-8000-000000000001";
let mockOnline = false;
let mockFailNextQueueWrite = false;
let mockFailQueueWriteAfterRemoteSuccess = false;

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockPersistentStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      if (mockFailNextQueueWrite && key.startsWith("@cediwise_sme_queue:")) {
        mockFailNextQueueWrite = false;
        throw new Error("injected local queue write failure");
      }
      mockPersistentStorage.set(key, value);
    },
    multiRemove: async (keys: string[]) => {
      keys.forEach((key) => mockPersistentStorage.delete(key));
    },
  },
}));

jest.mock("react-native", () => ({
  DeviceEventEmitter: { emit: jest.fn() },
}));

jest.mock("../supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: mockActiveUserId ? { user: { id: mockActiveUserId } } : null },
        error: null,
      }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (!mockOnline) return { data: null, error: { message: "offline" } };
      if (name !== "sme_apply_transaction_mutation") {
        return { data: null, error: { message: `unexpected RPC ${name}` } };
      }
      if (args.p_user_id !== mockActiveUserId) {
        return { data: null, error: { message: "SME transaction owner mismatch" } };
      }
      const operationKey = `${String(args.p_user_id)}:${String(args.p_mutation_id)}`;
      const existingReceipt = mockMutationReceipts.get(operationKey);
      if (existingReceipt) return { data: existingReceipt, error: null };
      const transactionId = String(args.p_transaction_id);
      const action = String(args.p_action);
      if (action === "created") {
        if (mockDeletedTransactionIds.has(transactionId)) {
          return { data: { status: "already_deleted" }, error: null };
        }
        if (mockRemoteTransactions.has(transactionId)) {
          return { data: null, error: { message: "duplicate transaction ID" } };
        }
        const row = { ...(args.p_transaction as Record<string, unknown>), revision: 1 };
        mockRemoteTransactions.set(transactionId, row);
        const receipt = { status: "applied", revision: 1, transaction: row };
        mockMutationReceipts.set(operationKey, receipt);
        if (mockFailQueueWriteAfterRemoteSuccess) {
          mockFailQueueWriteAfterRemoteSuccess = false;
          mockFailNextQueueWrite = true;
        }
        return { data: receipt, error: null };
      }
      const row = mockRemoteTransactions.get(transactionId);
      if (!row) return { data: { status: "not_found" }, error: null };
      if (Number(args.p_expected_revision) !== Number(row.revision)) {
        return { data: { status: "conflict", revision: row.revision, transaction: row }, error: null };
      }
      if (action === "deleted") {
        mockRemoteTransactions.delete(transactionId);
        mockDeletedTransactionIds.add(transactionId);
        const receipt = { status: "deleted", revision: row.revision, transaction: row };
        mockMutationReceipts.set(operationKey, receipt);
        return { data: receipt, error: null };
      }
      const next = { ...(args.p_transaction as Record<string, unknown>), revision: Number(row.revision) + 1 };
      mockRemoteTransactions.set(transactionId, next);
      const receipt = { status: "applied", revision: next.revision, transaction: next };
      mockMutationReceipts.set(operationKey, receipt);
      return { data: receipt, error: null };
    },
    from: (table: string) => ({
      upsert: (
        row: Record<string, unknown>,
        options: { ignoreDuplicates?: boolean },
      ) => ({
        select: () => ({
          maybeSingle: async () => {
            if (!mockOnline) return { error: { message: "offline" } };
            if (table === "sme_transactions") {
              const rowId = String(row.id);
              const existed = mockRemoteTransactions.has(rowId);
              if (!options.ignoreDuplicates || !existed) {
                mockRemoteTransactions.set(rowId, { ...row });
              }
              if (mockFailQueueWriteAfterRemoteSuccess) {
                mockFailQueueWriteAfterRemoteSuccess = false;
                mockFailNextQueueWrite = true;
              }
              return {
                data: existed && options.ignoreDuplicates ? null : { id: row.id },
                error: null,
              };
            }
            return { data: row.id ? { id: row.id } : null, error: null };
          },
        }),
      }),
      select: () => {
        const filters: Record<string, string> = {};
        const builder = {
          eq: (key: string, value: string) => {
            filters[key] = value;
            return builder;
          },
          maybeSingle: async () => {
            const row = [...mockRemoteTransactions.values()].find((candidate) =>
              Object.entries(filters).every(([key, value]) => candidate[key] === value),
            );
            return { data: row ? { id: row.id } : null, error: null };
          },
        };
        return builder;
      },
    }),
  },
}));

const USER_ID = "00000000-0000-4000-8000-000000000001";
const TRANSACTION_ID = "00000000-0000-4000-8000-000000000011";

function transactionMutation(id: string) {
  return {
    id,
    userId: USER_ID,
    createdAt: "2026-11-28T00:00:00.000Z",
    kind: "sme_insert_transaction" as const,
    payload: {
      id: TRANSACTION_ID,
      user_id: USER_ID,
      type: "income",
      amount: 125,
      description: "Offline sale",
      category: "Sales",
      transaction_date: "2026-11-28",
      vat_applicable: true,
      vat_amount: 0,
    },
  };
}

describe("SME sync offline recovery workflow", () => {
  beforeEach(() => {
    mockPersistentStorage.clear();
    mockRemoteTransactions.clear();
    mockMutationReceipts.clear();
    mockDeletedTransactionIds.clear();
    mockActiveUserId = USER_ID;
    mockOnline = false;
    mockFailNextQueueWrite = false;
    mockFailQueueWriteAfterRemoteSuccess = false;
  });

  it("restores an offline mutation after restart and syncs it when connectivity returns", async () => {
    const storage = await import("../smeStorage");
    const sync = await import("../smeSync");
    const mutation = transactionMutation("queue-offline-1");
    await storage.enqueueSMEMutation(USER_ID, mutation);

    const offline = await sync.flushSMEQueue(USER_ID);
    expect(offline).toEqual({ okCount: 0, failCount: 1 });
    expect((await storage.loadSMEQueue(USER_ID)).items[0]).toMatchObject({
      id: mutation.id,
      lastError: "offline",
      retryCount: 1,
    });

    jest.resetModules();
    mockOnline = true;
    const recoveredStorage = await import("../smeStorage");
    const recoveredSync = await import("../smeSync");
    const restored = await recoveredStorage.loadSMEQueue(USER_ID);
    expect(restored.items.map((item) => item.id)).toEqual([mutation.id]);

    const result = await recoveredSync.flushSMEQueue(USER_ID);
    expect(result).toEqual({ okCount: 1, failCount: 0 });
    expect(mockRemoteTransactions.size).toBe(1);
    expect(mockRemoteTransactions.get(TRANSACTION_ID)).toMatchObject({
      user_id: USER_ID,
      amount: 125,
    });
    expect(await recoveredStorage.loadSMEQueue(USER_ID)).toMatchObject({ items: [] });
  });

  it("replays a stable transaction ID if the server saved it before local acknowledgement failed", async () => {
    const storage = await import("../smeStorage");
    const sync = await import("../smeSync");
    const mutation = transactionMutation("queue-ack-1");
    await storage.enqueueSMEMutation(USER_ID, mutation);
    mockOnline = true;
    mockFailQueueWriteAfterRemoteSuccess = true;

    await expect(sync.flushSMEQueue(USER_ID)).resolves.toMatchObject({
      okCount: 0,
      failCount: 1,
    });
    expect(mockRemoteTransactions.size).toBe(1);
    expect((await storage.loadSMEQueue(USER_ID)).items.map((item) => item.id)).toEqual([
      mutation.id,
    ]);
    mockRemoteTransactions.set(TRANSACTION_ID, {
      ...mockRemoteTransactions.get(TRANSACTION_ID),
      amount: 150,
    });

    jest.resetModules();
    const recoveredStorage = await import("../smeStorage");
    const recoveredSync = await import("../smeSync");
    const result = await recoveredSync.flushSMEQueue(USER_ID);

    expect(result).toEqual({ okCount: 1, failCount: 0 });
    expect(mockRemoteTransactions.size).toBe(1);
    expect(mockRemoteTransactions.get(TRANSACTION_ID)?.amount).toBe(150);
    expect(await recoveredStorage.loadSMEQueue(USER_ID)).toMatchObject({ items: [] });
  });
});
