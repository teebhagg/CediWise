/* eslint-disable import/first */
const mockPersistentStorage = new Map<string, string>();

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockPersistentStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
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

import {
  enqueueSMEMutation,
  countStoredSMEDraftsForSignOut,
  loadSMEQueue,
  loadSMEState,
  getSMEStateRevision,
  getSMEQueueRevision,
  removeSMEQueuedMutation,
  updateSMEState,
  updateSMEStateIfQueueEmpty,
  updateSMEQueuedMutation,
} from "../smeStorage";

describe("SME queue recovery", () => {
  beforeEach(() => mockPersistentStorage.clear());

  it("counts every stored SME draft entry for sign-out, including entries restore cannot decode", async () => {
    mockPersistentStorage.set("@cediwise_sme_state:account-a", JSON.stringify({
      version: 1,
      userId: "account-a",
      draftBatchTransactions: [null, { type: "unknown" }],
    }));

    await expect(countStoredSMEDraftsForSignOut("account-a")).resolves.toBe(2);
  });

  it("rejects unreadable or out-of-account SME state when calculating sign-out risk", async () => {
    mockPersistentStorage.set("@cediwise_sme_state:account-a", "not-json");
    await expect(countStoredSMEDraftsForSignOut("account-a")).rejects.toThrow(/verify saved SME drafts/i);

    mockPersistentStorage.set("@cediwise_sme_state:account-a", JSON.stringify({
      version: 1,
      userId: "account-b",
      draftBatchTransactions: [],
    }));
    await expect(countStoredSMEDraftsForSignOut("account-a")).rejects.toThrow(/verify saved SME drafts/i);
  });

  it("serializes targeted ledger state updates without replacing unrelated rows", async () => {
    const userId = "account-a";
    const firstRow = {
      id: "row-a",
      userId,
      type: "income" as const,
      amount: 10,
      description: "Saved row",
      category: "Sales",
      transactionDate: "2026-12-01",
      paymentMethod: "cash" as const,
      vatApplicable: false,
      vatAmount: 0,
      auditReason: null,
      revision: 2,
      notes: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const otherRow = { ...firstRow, id: "row-b", description: "Other row" };
    await updateSMEState(userId, (state) => ({ ...state, transactions: [firstRow, otherRow] }));

    await Promise.all([
      updateSMEState(userId, (state) => ({
        ...state,
        transactions: state.transactions.map((row) => row.id === firstRow.id ? { ...row, amount: 15 } : row),
      })),
      updateSMEState(userId, (state) => ({
        ...state,
        transactions: state.transactions.map((row) => row.id === otherRow.id ? { ...row, notes: "Preserved" } : row),
      })),
    ]);

    await expect(loadSMEState(userId)).resolves.toMatchObject({
      transactions: [
        expect.objectContaining({ id: "row-a", amount: 15 }),
        expect.objectContaining({ id: "row-b", description: "Other row", notes: "Preserved" }),
      ],
    });
  });

  it("rejects a remote snapshot when local state changed during its fetch", async () => {
    const userId = "account-a";
    const revisionBeforeFetch = getSMEStateRevision(userId);
    const queueRevisionBeforeFetch = getSMEQueueRevision(userId);
    await updateSMEState(userId, (state) => ({
      ...state,
      transactions: [{
        id: "local-row", userId, type: "income", amount: 25,
        description: "Unsynced sale", category: "Sales", transactionDate: "2026-12-01",
        paymentMethod: "cash", vatApplicable: false, vatAmount: 0,
        auditReason: null, revision: 1, notes: null,
        createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
      }],
    }));

    await expect(updateSMEStateIfQueueEmpty(
      userId,
      revisionBeforeFetch,
      queueRevisionBeforeFetch,
      () => true,
      (state) => ({ ...state, transactions: [] }),
    )).resolves.toBe(false);
    await expect(loadSMEState(userId)).resolves.toMatchObject({
      transactions: [expect.objectContaining({ id: "local-row", description: "Unsynced sale" })],
    });
  });

  it("rejects a remote snapshot when work was queued or the account changed", async () => {
    const userId = "account-a";
    const revision = getSMEStateRevision(userId);
    const queueRevisionBeforeFetch = getSMEQueueRevision(userId);
    await enqueueSMEMutation(userId, {
      id: "queued-create", userId, createdAt: "2026-12-01T00:00:00.000Z",
      kind: "sme_insert_transaction", payload: { id: "queued-row", user_id: userId },
    });

    await expect(updateSMEStateIfQueueEmpty(userId, revision, queueRevisionBeforeFetch, () => true, (state) => state)).resolves.toBe(false);
    await removeSMEQueuedMutation(userId, "queued-create");
    await expect(updateSMEStateIfQueueEmpty(userId, revision, queueRevisionBeforeFetch, () => true, (state) => state)).resolves.toBe(false);
    await expect(updateSMEStateIfQueueEmpty(userId, getSMEStateRevision(userId), getSMEQueueRevision(userId), () => false, (state) => state)).resolves.toBe(false);
  });

  it("restores pending mutations and retry metadata after the storage module reloads", async () => {
    const userA = "account-a";
    const userB = "account-b";
    const pending = {
      id: "mutation-a-1",
      userId: userA,
      createdAt: "2026-11-28T00:00:00.000Z",
      kind: "sme_insert_transaction" as const,
      payload: {
        id: "record-a-1",
        user_id: userA,
        type: "income",
        amount: 20,
      },
    };
    const otherAccount = {
      ...pending,
      id: "mutation-b-1",
      userId: userB,
      payload: { ...pending.payload, id: "record-b-1", user_id: userB },
    };

    await enqueueSMEMutation(userA, pending);
    await enqueueSMEMutation(userB, otherAccount);
    await updateSMEQueuedMutation(userA, pending.id, {
      retryCount: 2,
      lastAttemptAt: "2026-11-28T00:01:00.000Z",
      lastError: "offline",
    });

    jest.resetModules();
    const restoredStorage = await import("../smeStorage");
    const restoredA = await restoredStorage.loadSMEQueue(userA);
    const restoredB = await restoredStorage.loadSMEQueue(userB);

    expect(restoredA.items).toEqual([
      expect.objectContaining({
        id: pending.id,
        userId: userA,
        retryCount: 2,
        lastAttemptAt: "2026-11-28T00:01:00.000Z",
        lastError: "offline",
      }),
    ]);
    expect(restoredB.items.map((item) => item.id)).toEqual([otherAccount.id]);
    expect(restoredA.items[0].payload).toEqual(pending.payload);
  });

  it("does not load another account's queue under the wrong user key", async () => {
    await enqueueSMEMutation("account-a", {
      id: "mutation-a-2",
      userId: "account-a",
      createdAt: "2026-11-28T00:00:00.000Z",
      kind: "sme_insert_transaction",
      payload: { id: "record-a-2", user_id: "account-a" },
    });

    await expect(loadSMEQueue("account-b")).resolves.toMatchObject({
      userId: "account-b",
      items: [],
    });
  });

  it("preserves concurrent enqueues and acknowledgement updates for one account", async () => {
    const userId = "account-a";
    const first = {
      id: "mutation-a-first",
      userId,
      createdAt: "2026-11-28T00:00:00.000Z",
      kind: "sme_insert_transaction" as const,
      payload: { id: "record-a-first", user_id: userId },
    };
    const second = {
      ...first,
      id: "mutation-a-second",
      payload: { id: "record-a-second", user_id: userId },
    };

    await Promise.all([
      enqueueSMEMutation(userId, first),
      enqueueSMEMutation(userId, second),
    ]);
    expect((await loadSMEQueue(userId)).items.map((item) => item.id).sort()).toEqual([
      first.id,
      second.id,
    ]);

    await Promise.all([
      enqueueSMEMutation(userId, {
        ...first,
        id: "mutation-a-third",
        payload: { id: "record-a-third", user_id: userId },
      }),
      updateSMEQueuedMutation(userId, first.id, { retryCount: 1 }),
      removeSMEQueuedMutation(userId, second.id),
    ]);

    const remaining = await loadSMEQueue(userId);
    expect(remaining.items.map((item) => item.id).sort()).toEqual([
      first.id,
      "mutation-a-third",
    ]);
    expect(remaining.items.find((item) => item.id === first.id)?.retryCount).toBe(1);
  });

});
