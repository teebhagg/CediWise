import AsyncStorage from "@react-native-async-storage/async-storage";
import { useBudgetStore } from "../budgetStore";

describe("budgetStore batch transactions", () => {
  const userId = "expense-draft-test-user";

  beforeEach(async () => {
    jest.restoreAllMocks();
    await useBudgetStore.getState().initForUser(userId, { force: true });
    await useBudgetStore.getState().clearDraftBatch();
    useBudgetStore.getState().resetLastUsed();
  });

  it("should add a transaction to the draft batch", async () => {
    const draft = {
      amount: 100,
      bucket: "needs" as const,
      categoryId: "cat-1",
      note: "Test note",
      occurredAt: "2024-01-01",
    };

    await useBudgetStore.getState().addToDraftBatch(draft);

    const items = useBudgetStore.getState().getDraftBatchTransactions();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject(draft);
    expect(items[0].tempId).toBeDefined();
  });

  it("should update a transaction in the draft batch", async () => {
    await useBudgetStore.getState().addToDraftBatch({
      amount: 100,
      bucket: "needs",
      categoryId: "cat-1",
    });

    const items = useBudgetStore.getState().getDraftBatchTransactions();
    const tempId = items[0].tempId;

    await useBudgetStore.getState().updateDraftBatchItem(tempId, {
      amount: 200,
      bucket: "wants",
      categoryId: "cat-2",
    });

    const updatedItems = useBudgetStore.getState().getDraftBatchTransactions();
    expect(updatedItems[0].amount).toBe(200);
    expect(updatedItems[0].bucket).toBe("wants");
    expect(updatedItems[0].categoryId).toBe("cat-2");
  });

  it("should remove a transaction from the draft batch", async () => {
    await useBudgetStore.getState().addToDraftBatch({
      amount: 100,
      bucket: "needs",
      categoryId: "cat-1",
    });

    const items = useBudgetStore.getState().getDraftBatchTransactions();
    const tempId = items[0].tempId;

    await useBudgetStore.getState().removeFromDraftBatch(tempId);

    const updatedItems = useBudgetStore.getState().getDraftBatchTransactions();
    expect(updatedItems).toHaveLength(0);
  });

  it("should clear the entire draft batch", async () => {
    await useBudgetStore.getState().addToDraftBatch({ amount: 10, bucket: "needs" });
    await useBudgetStore.getState().addToDraftBatch({ amount: 20, bucket: "wants" });

    await useBudgetStore.getState().clearDraftBatch();

    expect(useBudgetStore.getState().getDraftBatchTransactions()).toHaveLength(0);
  });

  it("should track last used bucket and category", () => {
    useBudgetStore.getState().setLastUsedBucket("wants");
    useBudgetStore.getState().setLastUsedCategory("cat-123");

    expect(useBudgetStore.getState().lastUsedBucket).toBe("wants");
    expect(useBudgetStore.getState().lastUsedCategoryId).toBe("cat-123");

    useBudgetStore.getState().resetLastUsed();
    expect(useBudgetStore.getState().lastUsedBucket).toBeNull();
    expect(useBudgetStore.getState().lastUsedCategoryId).toBeNull();
  });

  it("restores drafts after the store is reinitialized", async () => {
    await useBudgetStore.getState().addToDraftBatch({
      amount: 42,
      bucket: "needs",
      note: "Restart recovery",
      cycleId: "cycle-a",
    });
    const original = useBudgetStore.getState().getDraftBatchTransactions()[0];

    await useBudgetStore.getState().initForUser(null);
    await useBudgetStore.getState().initForUser(userId, { force: true });

    expect(useBudgetStore.getState().getDraftBatchTransactions()).toEqual([original]);
  });

  it("keeps drafts isolated by account", async () => {
    await useBudgetStore.getState().addToDraftBatch({ amount: 42, bucket: "needs" });

    await useBudgetStore.getState().initForUser("another-expense-draft-user", { force: true });
    expect(useBudgetStore.getState().getDraftBatchTransactions()).toEqual([]);

    await useBudgetStore.getState().initForUser(userId, { force: true });
    expect(useBudgetStore.getState().getDraftBatchTransactions()).toHaveLength(1);
  });

  it("rejects a draft action tied to a different active account", async () => {
    await useBudgetStore.getState().initForUser("another-expense-draft-user", { force: true });

    await expect(
      useBudgetStore.getState().addToDraftBatch(
        { amount: 42, bucket: "needs" },
        userId,
      ),
    ).rejects.toThrow(/account changed/i);
    expect(useBudgetStore.getState().getDraftBatchTransactions()).toEqual([]);
  });

  it("does not publish a stale reload over a concurrent draft write", async () => {
    const key = `@cediwise_expense_batch_drafts:${userId}`;
    const originalGetItem = AsyncStorage.getItem.bind(AsyncStorage);
    let resolveDraftRead!: (value: string | null) => void;
    let signalDraftReadStarted!: () => void;
    const draftReadStarted = new Promise<void>((resolve) => {
      signalDraftReadStarted = resolve;
    });
    jest.spyOn(AsyncStorage, "getItem").mockImplementation((storageKey) => {
      if (storageKey === key) {
        signalDraftReadStarted();
        return new Promise((resolve) => {
          resolveDraftRead = resolve;
        });
      }
      return originalGetItem(storageKey);
    });

    const reload = useBudgetStore.getState().reload();
    await draftReadStarted;
    await useBudgetStore.getState().addToDraftBatch({ amount: 42, bucket: "needs" });
    resolveDraftRead("[]");
    await reload;

    expect(useBudgetStore.getState().getDraftBatchTransactions()).toHaveLength(1);
  });

  it("does not let a stale reload overwrite a durably committed ledger row", async () => {
    const key = `@cediwise_budget_state:${userId}`;
    const staleState = JSON.stringify(useBudgetStore.getState().state);
    let resolveStateRead!: (value: string | null) => void;
    let deferredFirstStateRead = false;
    let signalStateReadStarted!: () => void;
    const stateReadStarted = new Promise<void>((resolve) => {
      signalStateReadStarted = resolve;
    });
    jest.spyOn(AsyncStorage, "getItem").mockImplementation((storageKey) => {
      if (storageKey === key && !deferredFirstStateRead) {
        deferredFirstStateRead = true;
        signalStateReadStarted();
        return new Promise((resolve) => {
          resolveStateRead = resolve;
        });
      }
      return Promise.resolve(storageKey === key ? staleState : null);
    });

    const reload = useBudgetStore.getState().reload();
    await stateReadStarted;
    const current = useBudgetStore.getState().state!;
    const transaction = {
      id: "00000000-0000-4000-8000-000000000099",
      userId,
      cycleId: "cycle-a",
      bucket: "needs" as const,
      categoryId: null,
      amount: 42,
      occurredAt: "2026-11-29T00:00:00.000Z",
      source: "manual" as const,
      createdAt: "2026-11-29T00:00:00.000Z",
    };
    await useBudgetStore.getState().persistStateDurably({
      ...current,
      transactions: [transaction],
    }, userId);
    resolveStateRead(staleState);
    await reload;

    expect(useBudgetStore.getState().state?.transactions).toEqual([transaction]);
  });

  it("does not mark a draft saved when device persistence fails", async () => {
    jest.spyOn(AsyncStorage, "setItem").mockRejectedValueOnce(new Error("disk full"));

    await expect(
      useBudgetStore.getState().addToDraftBatch({ amount: 42, bucket: "needs" }),
    ).rejects.toThrow("disk full");
    expect(useBudgetStore.getState().getDraftBatchTransactions()).toEqual([]);
  });

  it("does not publish a committed transaction when its device write fails", async () => {
    const before = useBudgetStore.getState().state;
    const next = {
      ...before!,
      transactions: [
        ...before!.transactions,
        {
          id: "00000000-0000-4000-8000-000000000099",
          userId,
          cycleId: "cycle-a",
          bucket: "needs" as const,
          categoryId: null,
          amount: 42,
          occurredAt: "2026-11-29T00:00:00.000Z",
          source: "manual" as const,
          createdAt: "2026-11-29T00:00:00.000Z",
        },
      ],
    };
    jest.spyOn(AsyncStorage, "setItem").mockRejectedValueOnce(new Error("disk full"));

    await expect(useBudgetStore.getState().persistStateDurably(next, userId)).rejects.toThrow("disk full");
    expect(useBudgetStore.getState().state).toEqual(before);
  });

  it("rebases independent transaction writes against the latest ledger", async () => {
    const base = useBudgetStore.getState().state!;
    const makeTransaction = (id: string, amount: number) => ({
      id,
      userId,
      cycleId: "cycle-a",
      bucket: "needs" as const,
      categoryId: null,
      amount,
      occurredAt: "2026-11-29T00:00:00.000Z",
      source: "manual" as const,
      createdAt: "2026-11-29T00:00:00.000Z",
    });
    const first = makeTransaction("00000000-0000-4000-8000-000000000101", 31);
    const second = makeTransaction("00000000-0000-4000-8000-000000000102", 42);
    await useBudgetStore.getState().persistTransactionState({
      ...base,
      transactions: [first, ...base.transactions],
    }, base, userId);
    await useBudgetStore.getState().persistTransactionState({
      ...base,
      transactions: [second, ...base.transactions],
    }, base, userId);

    const prefsUpdate = { ...useBudgetStore.getState().state!.prefs, paydayDay: 25 };
    useBudgetStore.setState({
      state: {
        ...useBudgetStore.getState().state!,
        prefs: prefsUpdate,
      },
    });
    await useBudgetStore.getState().persistTransactionState({
      ...base,
      transactions: [
        makeTransaction("00000000-0000-4000-8000-000000000104", 53),
        ...base.transactions,
      ],
    }, base, userId);

    expect(useBudgetStore.getState().state?.transactions).toEqual(
      expect.arrayContaining([first, second]),
    );
    expect(useBudgetStore.getState().state?.prefs).toEqual(prefsUpdate);
  });

  it("rejects a stale edit to the same transaction", async () => {
    const base = useBudgetStore.getState().state!;
    const transaction = {
      id: "00000000-0000-4000-8000-000000000103",
      userId,
      cycleId: "cycle-a",
      bucket: "needs" as const,
      categoryId: null,
      amount: 31,
      occurredAt: "2026-11-29T00:00:00.000Z",
      source: "manual" as const,
      createdAt: "2026-11-29T00:00:00.000Z",
    };
    await useBudgetStore.getState().persistTransactionState({
      ...base,
      transactions: [transaction, ...base.transactions],
    }, base, userId);
    const competingBase = useBudgetStore.getState().state!;
    const staleBase = {
      ...competingBase,
      transactions: competingBase.transactions.map((item) =>
        item.id === transaction.id ? { ...item, amount: 31 } : item,
      ),
    };
    await useBudgetStore.getState().persistTransactionState({
      ...staleBase,
      transactions: staleBase.transactions.map((item) =>
        item.id === transaction.id ? { ...item, amount: 50 } : item,
      ),
    }, staleBase, userId);

    const conflictBase = {
      ...competingBase,
      transactions: competingBase.transactions.map((item) =>
        item.id === transaction.id ? { ...item, amount: 31 } : item,
      ),
    };
    await expect(useBudgetStore.getState().persistTransactionState({
      ...conflictBase,
      transactions: conflictBase.transactions.map((item) =>
        item.id === transaction.id ? { ...item, amount: 60 } : item,
      ),
    }, conflictBase, userId)).rejects.toThrow(/changed while the update was being saved/i);
  });

  it("keeps a locally committed draft out of edit and discard actions", async () => {
    await useBudgetStore.getState().addToDraftBatch({ amount: 42, bucket: "needs" });
    const [draft] = useBudgetStore.getState().getDraftBatchTransactions();
    const current = useBudgetStore.getState().state!;
    useBudgetStore.setState({
      state: {
        ...current,
        transactions: [
          {
            id: draft.tempId,
            userId,
            cycleId: "cycle-a",
            bucket: draft.bucket,
            categoryId: null,
            amount: draft.amount,
            occurredAt: "2026-11-29T00:00:00.000Z",
            source: "manual",
            createdAt: "2026-11-29T00:00:00.000Z",
          },
        ],
      },
    });

    await expect(useBudgetStore.getState().updateDraftBatchItem(draft.tempId, {
      amount: 99,
      bucket: "needs",
    })).rejects.toThrow(/already saved/i);
    await expect(useBudgetStore.getState().removeFromDraftBatch(draft.tempId)).rejects.toThrow(/already saved/i);
    await useBudgetStore.getState().clearDraftBatch();

    expect(useBudgetStore.getState().getDraftBatchTransactions()).toEqual([draft]);
  });

  it("blocks draft edits while the handoff is processing its snapshot", async () => {
    const release = await useBudgetStore.getState().beginBatchHandoff(userId);
    try {
      await expect(useBudgetStore.getState().addToDraftBatch({
        amount: 42,
        bucket: "needs",
      })).rejects.toThrow(/batch is being saved/i);
      await expect(useBudgetStore.getState().clearDraftBatch()).rejects.toThrow(/batch is being saved/i);
    } finally {
      release();
    }
  });
});
