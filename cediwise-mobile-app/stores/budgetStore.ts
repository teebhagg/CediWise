import { DeviceEventEmitter } from "react-native";
import { create } from "zustand";
import type { BudgetQueue, BudgetState, DraftBudgetTransaction } from "../types/budget";
import {
  BUDGET_CHANGED_EVENT,
  loadBudgetBatchDrafts,
  loadBudgetQueue,
  loadBudgetState,
  saveBudgetBatchDrafts,
  saveBudgetState,
} from "../utils/budgetStorage";
import { uuidv4 } from "../utils/uuid";
import type { BudgetHydrationStatus } from "../utils/budgetHydrateSession";

export type BudgetStoreState = {
  userId: string | null;
  state: BudgetState | null;
  queue: BudgetQueue | null;
  isLoading: boolean;
  loadError: boolean;
  remoteLoadError: string | null;
  isSyncing: boolean;
  lastSyncRunEndedAt: number | null;
  retryIn: number | null;
  hydrationStatus: { userId: string | null; status: BudgetHydrationStatus; error: string | null };
  draftBatchTransactions: DraftBudgetTransaction[];
  draftBatchReady: boolean;
  draftBatchError: string | null;
  lastUsedBucket: "needs" | "wants" | "savings" | null;
  lastUsedCategoryId: string | null;
};

export type BudgetInitOptions = {
  /** When true, reload from disk even if this user is already hydrated. */
  force?: boolean;
};

export type BudgetStoreActions = {
  initForUser: (
    userId: string | null,
    options?: BudgetInitOptions,
  ) => Promise<void>;
  reload: () => Promise<void>;
  persistState: (next: BudgetState) => Promise<void>;
  persistTransactionState: (next: BudgetState, base: BudgetState, expectedUserId: string) => Promise<void>;
  refreshQueue: (expectedUserId?: string) => Promise<void>;
  persistStateDurably: (next: BudgetState, expectedUserId: string) => Promise<void>;
  setLoading: (loading: boolean) => void;
  setSyncing: (syncing: boolean) => void;
  setLastSyncRunEndedAt: (at: number | null) => void;
  setRetryIn: (seconds: number | null) => void;
  setHydrationStatus: (userId: string, status: BudgetHydrationStatus, error?: string | null) => void;
  clearSyncRunResult: () => void;
  addToDraftBatch: (
    draft: Omit<DraftBudgetTransaction, "tempId">,
    expectedUserId?: string,
  ) => Promise<void>;
  updateDraftBatchItem: (
    tempId: string,
    draft: Omit<DraftBudgetTransaction, "tempId">,
    expectedUserId?: string,
  ) => Promise<void>;
  removeFromDraftBatch: (tempId: string, expectedUserId?: string) => Promise<void>;
  completeBatchDraft: (tempId: string, expectedUserId: string) => Promise<void>;
  beginBatchHandoff: (expectedUserId: string) => Promise<() => void>;
  clearDraftBatch: (expectedUserId?: string) => Promise<void>;
  setLastUsedBucket: (bucket: "needs" | "wants" | "savings") => void;
  setLastUsedCategory: (categoryId: string) => void;
  getDraftBatchTransactions: () => DraftBudgetTransaction[];
  resetLastUsed: () => void;
};

export type BudgetStore = BudgetStoreState & BudgetStoreActions;

const draftWriteTails = new Map<string, Promise<unknown>>();
const budgetStateWriteTails = new Map<string, Promise<unknown>>();
const draftRevisionByUser = new Map<string, number>();
const budgetStateRevisionByUser = new Map<string, number>();
const activeBatchHandoffs = new Set<string>();

function getDraftRevision(userId: string): number {
  return draftRevisionByUser.get(userId) ?? 0;
}

function advanceDraftRevision(userId: string): void {
  draftRevisionByUser.set(userId, getDraftRevision(userId) + 1);
}

function getBudgetStateRevision(userId: string): number {
  return budgetStateRevisionByUser.get(userId) ?? 0;
}

function advanceBudgetStateRevision(userId: string): void {
  budgetStateRevisionByUser.set(userId, getBudgetStateRevision(userId) + 1);
}

function withDraftWrite<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = draftWriteTails.get(userId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(action);
  draftWriteTails.set(userId, run);
  void run.finally(() => {
    if (draftWriteTails.get(userId) === run) draftWriteTails.delete(userId);
  }).catch(() => undefined);
  return run;
}

function withBudgetStateWrite<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = budgetStateWriteTails.get(userId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(action);
  budgetStateWriteTails.set(userId, run);
  void run.finally(() => {
    if (budgetStateWriteTails.get(userId) === run) budgetStateWriteTails.delete(userId);
  }).catch(() => undefined);
  return run;
}

function preserveCommittedBatchTransactions(next: BudgetState, current: BudgetState | null, drafts: DraftBudgetTransaction[]): BudgetState {
  if (!current || current.userId !== next.userId || drafts.length === 0) return next;
  const draftIds = new Set(drafts.map((draft) => draft.tempId));
  const nextIds = new Set(next.transactions.map((transaction) => transaction.id));
  const retained = current.transactions.filter((transaction) => draftIds.has(transaction.id) && !nextIds.has(transaction.id));
  if (retained.length === 0) return next;
  return { ...next, transactions: [...next.transactions, ...retained] };
}

function applyTransactionDelta(latest: BudgetState | null, base: BudgetState, next: BudgetState): BudgetState {
  if (!latest || latest.userId !== base.userId || next.userId !== base.userId) return next;
  const baseById = new Map(base.transactions.map((transaction) => [transaction.id, transaction]));
  const nextById = new Map(next.transactions.map((transaction) => [transaction.id, transaction]));
  const changedIds = new Set<string>();
  for (const id of new Set([...baseById.keys(), ...nextById.keys()])) {
    const before = baseById.get(id);
    const after = nextById.get(id);
    if (before === undefined || after === undefined || JSON.stringify(before) !== JSON.stringify(after)) {
      changedIds.add(id);
    }
  }

  const merged = new Map(latest.transactions.map((transaction) => [transaction.id, transaction]));
  for (const id of changedIds) {
    const before = baseById.get(id);
    const current = merged.get(id);
    const transaction = nextById.get(id);
    if (
      (before === undefined && current !== undefined && JSON.stringify(current) !== JSON.stringify(transaction)) ||
      (before !== undefined && current !== undefined && JSON.stringify(current) !== JSON.stringify(before)) ||
      (before !== undefined && current === undefined && transaction !== undefined)
    ) {
      throw new Error("This expense changed while the update was being saved. Reload it and try again.");
    }
    if (transaction) merged.set(id, transaction);
    else merged.delete(id);
  }
  const orderedIds = [
    ...next.transactions.map((transaction) => transaction.id),
    ...latest.transactions.map((transaction) => transaction.id),
  ];
  const seen = new Set<string>();
  const transactions = orderedIds.flatMap((id) => {
    const transaction = merged.get(id);
    if (!transaction || seen.has(id)) return [];
    seen.add(id);
    return [transaction];
  });
  return { ...latest, transactions };
}

const initialState: BudgetStoreState = {
  userId: null,
  state: null,
  queue: null,
  isLoading: true,
  loadError: false,
  remoteLoadError: null,
  isSyncing: false,
  lastSyncRunEndedAt: null,
  retryIn: null,
  hydrationStatus: { userId: null, status: "idle", error: null },
  draftBatchTransactions: [],
  draftBatchReady: false,
  draftBatchError: null,
  lastUsedBucket: null,
  lastUsedCategoryId: null,
};

export const useBudgetStore = create<BudgetStore>((set, get) => ({
  ...initialState,

  initForUser: async (userId: string | null, options?: BudgetInitOptions) => {
    const force = options?.force ?? false;
    if (!userId) {
      set({
        userId: null,
        state: null,
        queue: null,
        isLoading: false,
        loadError: false,
        remoteLoadError: null,
        isSyncing: false,
        lastSyncRunEndedAt: null,
        retryIn: null,
        draftBatchTransactions: [],
        draftBatchReady: false,
        draftBatchError: null,
        lastUsedBucket: null,
        lastUsedCategoryId: null,
      });
      return;
    }

    const { userId: currentId, state, isLoading } = get();
    if (!force && userId === currentId && isLoading) {
      return;
    }
    if (!force && userId === currentId && state !== null && !isLoading) {
      return;
    }

    if (currentId !== null && currentId !== userId) {
      set({
        state: null,
        queue: null,
        isSyncing: false,
        lastSyncRunEndedAt: null,
        retryIn: null,
        draftBatchTransactions: [],
        draftBatchReady: false,
        draftBatchError: null,
        lastUsedBucket: null,
        lastUsedCategoryId: null,
      });
    }

    const keepLoadedDrafts = currentId === userId && get().draftBatchReady;
    set({
      userId,
      isLoading: true,
      loadError: false,
      remoteLoadError: null,
      draftBatchReady: keepLoadedDrafts,
      draftBatchError: keepLoadedDrafts ? get().draftBatchError : null,
    });
    const startUserId = userId;
    const startDraftRevision = getDraftRevision(startUserId);
    const startStateRevision = getBudgetStateRevision(startUserId);
    try {
      const draftLoad = loadBudgetBatchDrafts(startUserId).then(
        (drafts) => ({ drafts, error: null as string | null }),
        () => ({
          drafts: get().userId === startUserId
            ? get().draftBatchTransactions
            : [] as DraftBudgetTransaction[],
          error: "Saved expense drafts couldn't be restored. Retry loading before saving new expenses.",
        }),
      );
      const [state, queue, draftResult] = await Promise.all([
        loadBudgetState(startUserId),
        loadBudgetQueue(startUserId),
        draftLoad,
      ]);
      if (get().userId !== startUserId) return;
      const draftWasWrittenDuringLoad = getDraftRevision(startUserId) !== startDraftRevision;
      const budgetStateWasWrittenDuringLoad =
        getBudgetStateRevision(startUserId) !== startStateRevision;
      set({
        state: budgetStateWasWrittenDuringLoad ? get().state : state,
        queue,
        isLoading: false,
        loadError: false,
        remoteLoadError: null,
        draftBatchTransactions: draftWasWrittenDuringLoad
          ? get().draftBatchTransactions
          : draftResult.drafts,
        draftBatchReady: draftWasWrittenDuringLoad
          ? get().draftBatchReady || keepLoadedDrafts
          : draftResult.error === null,
        draftBatchError: draftWasWrittenDuringLoad
          ? get().draftBatchError
          : draftResult.error,
      });
    } catch {
      if (get().userId !== startUserId) return;
      set({ isLoading: false, loadError: true });
    }
  },

  reload: async () => {
    const { userId, state: existingState } = get();
    if (!userId) {
      set({
        state: null,
        queue: null,
        isLoading: false,
        loadError: false,
        isSyncing: false,
        lastSyncRunEndedAt: null,
        retryIn: null,
        draftBatchTransactions: [],
        draftBatchReady: false,
        draftBatchError: null,
        lastUsedBucket: null,
        lastUsedCategoryId: null,
      });
      return;
    }
    const startUserId = userId;
    const startDraftRevision = getDraftRevision(startUserId);
    const startStateRevision = getBudgetStateRevision(startUserId);
    const isInitialLoad = !existingState;
    if (isInitialLoad) {
      set({ isLoading: true });
    }
    try {
      const draftLoad = loadBudgetBatchDrafts(startUserId).then(
        (items) => ({ items, error: null as string | null }),
        () => ({
          items: get().userId === startUserId
            ? get().draftBatchTransactions
            : [] as DraftBudgetTransaction[],
          error: "Saved expense drafts couldn't be restored. Retry loading before saving new expenses.",
        }),
      );
      const [state, queue, draftResult] = await Promise.all([
        loadBudgetState(startUserId),
        loadBudgetQueue(startUserId),
        draftLoad,
      ]);
      if (get().userId !== startUserId) return;
      const draftWasWrittenDuringLoad = getDraftRevision(startUserId) !== startDraftRevision;
      const budgetStateWasWrittenDuringLoad =
        getBudgetStateRevision(startUserId) !== startStateRevision;
      set({
        state: budgetStateWasWrittenDuringLoad ? get().state : state,
        queue,
        isLoading: false,
        loadError: false,
        draftBatchTransactions: draftWasWrittenDuringLoad
          ? get().draftBatchTransactions
          : draftResult.items,
        draftBatchReady: draftWasWrittenDuringLoad
          ? get().draftBatchReady
          : draftResult.error === null,
        draftBatchError: draftWasWrittenDuringLoad
          ? get().draftBatchError
          : draftResult.error,
      });
    } catch {
      if (get().userId !== startUserId) return;
      set({ isLoading: false, loadError: true });
    }
  },

  persistState: async (next: BudgetState) => {
    await withBudgetStateWrite(next.userId, async () => {
      const current = get();
      const durableNext = preserveCommittedBatchTransactions(
        next,
        current.userId === next.userId ? current.state : null,
        current.userId === next.userId ? current.draftBatchTransactions : [],
      );
      advanceBudgetStateRevision(next.userId);
      const requestRevision = getBudgetStateRevision(next.userId);
      const persisted = await saveBudgetState(durableNext, { skipEmit: true });
      if (get().userId === next.userId && getBudgetStateRevision(next.userId) === requestRevision) {
        set({ state: persisted });
      }
    });
  },

  persistTransactionState: async (next, base, expectedUserId) => {
    if (
      next.userId !== expectedUserId ||
      base.userId !== expectedUserId ||
      get().userId !== expectedUserId
    ) {
      throw new Error("Account changed before the expense could be saved.");
    }
    await withBudgetStateWrite(expectedUserId, async () => {
      if (get().userId !== expectedUserId) {
        throw new Error("Account changed before the expense could be saved.");
      }
      const current = get();
      const durableNext = applyTransactionDelta(current.state, base, next);
      advanceBudgetStateRevision(expectedUserId);
      await saveBudgetState(durableNext, { skipEmit: true });
      if (get().userId === expectedUserId) set({ state: durableNext });
    });
  },

  persistStateDurably: async (next, expectedUserId) => {
    if (next.userId !== expectedUserId || get().userId !== expectedUserId) {
      throw new Error("Account changed before the expense could be saved.");
    }
    await withBudgetStateWrite(expectedUserId, async () => {
      if (get().userId !== expectedUserId) {
        throw new Error("Account changed before the expense could be saved.");
      }
      const current = get();
      const durableNext = preserveCommittedBatchTransactions(next, current.state, current.draftBatchTransactions);
      advanceBudgetStateRevision(expectedUserId);
      await saveBudgetState(durableNext, { skipEmit: true });
      if (get().userId === expectedUserId) set({ state: durableNext });
    });
  },

  refreshQueue: async (expectedUserId) => {
    const { userId } = get();
    if (!userId || (expectedUserId && expectedUserId !== userId)) return;
    const queue = await loadBudgetQueue(userId);
    if (get().userId === userId) set({ queue });
  },

  setLoading: (loading) => set({ isLoading: loading }),
  setSyncing: (syncing) => set({ isSyncing: syncing }),
  setLastSyncRunEndedAt: (at) => set({ lastSyncRunEndedAt: at }),
  setRetryIn: (seconds) => set({ retryIn: seconds }),
  setHydrationStatus: (userId, status, error = null) => {
    if (get().userId !== userId) return;
    set({ hydrationStatus: { userId, status, error } });
  },
  clearSyncRunResult: () => set({ lastSyncRunEndedAt: null }),

  addToDraftBatch: async (draft, expectedUserId) => {
    const userId = expectedUserId ?? get().userId;
    if (!userId) throw new Error("Sign in before saving expense drafts.");
    const newItem: DraftBudgetTransaction = {
      ...draft,
      tempId: uuidv4(),
    };
    await withDraftWrite(userId, async () => {
      const current = get();
      if (current.userId !== userId) throw new Error("Account changed while saving expense drafts.");
      if (!current.draftBatchReady) {
        throw new Error(current.draftBatchError ?? "Expense drafts are still loading.");
      }
      if (activeBatchHandoffs.has(userId)) {
        throw new Error("Expense batch is being saved. Wait for it to finish before editing drafts.");
      }
      const next = [...current.draftBatchTransactions, newItem];
      await saveBudgetBatchDrafts(userId, next);
      advanceDraftRevision(userId);
      if (get().userId === userId) set({ draftBatchTransactions: next, draftBatchError: null });
    });
  },

  updateDraftBatchItem: async (tempId, draft, expectedUserId) => {
    const userId = expectedUserId ?? get().userId;
    if (!userId) throw new Error("Sign in before saving expense drafts.");
    await withDraftWrite(userId, async () => {
      const current = get();
      if (current.userId !== userId) throw new Error("Account changed while saving expense drafts.");
      if (!current.draftBatchReady) {
        throw new Error(current.draftBatchError ?? "Expense drafts are still loading.");
      }
      if (activeBatchHandoffs.has(userId)) {
        throw new Error("Expense batch is being saved. Wait for it to finish before editing drafts.");
      }
      const next = current.draftBatchTransactions.map((item) =>
        item.tempId === tempId ? { ...item, ...draft, cycleId: item.cycleId ?? draft.cycleId } : item,
      );
      const savedTransaction = current.state?.transactions.find((item) => item.id === tempId);
      if (savedTransaction) throw new Error("This expense is already saved on this device. Retry sync instead of editing it.");
      await saveBudgetBatchDrafts(userId, next);
      advanceDraftRevision(userId);
      if (get().userId === userId) set({ draftBatchTransactions: next, draftBatchError: null });
    });
  },

  removeFromDraftBatch: async (tempId, expectedUserId) => {
    const userId = expectedUserId ?? get().userId;
    if (!userId) throw new Error("Sign in before saving expense drafts.");
    await withDraftWrite(userId, async () => {
      const current = get();
      if (current.userId !== userId) throw new Error("Account changed while saving expense drafts.");
      if (!current.draftBatchReady) {
        throw new Error(current.draftBatchError ?? "Expense drafts are still loading.");
      }
      if (activeBatchHandoffs.has(userId)) {
        throw new Error("Expense batch is being saved. Wait for it to finish before editing drafts.");
      }
      if (current.state?.transactions.some((item) => item.id === tempId)) {
        throw new Error("This expense is already saved on this device. Retry sync instead of removing it.");
      }
      const next = current.draftBatchTransactions.filter((item) => item.tempId !== tempId);
      await saveBudgetBatchDrafts(userId, next);
      advanceDraftRevision(userId);
      if (get().userId === userId) set({ draftBatchTransactions: next, draftBatchError: null });
    });
  },

  completeBatchDraft: async (tempId, expectedUserId) => {
    await (budgetStateWriteTails.get(expectedUserId) ?? Promise.resolve()).catch(() => undefined);
    await withDraftWrite(expectedUserId, async () => {
      const current = get();
      if (current.userId !== expectedUserId) {
        throw new Error("Account changed while completing expense recovery.");
      }
      if (!activeBatchHandoffs.has(expectedUserId)) {
        throw new Error("Expense recovery is not active.");
      }
      if (!current.draftBatchReady) {
        throw new Error(current.draftBatchError ?? "Expense drafts are still loading.");
      }
      const isSaved =
        current.state?.transactions.some((item) => item.id === tempId) ||
        (await loadBudgetQueue(expectedUserId)).items.some((item) => item.payload.id === tempId) ||
        (await loadBudgetState(expectedUserId)).transactions.some((item) => item.id === tempId);
      if (!isSaved) {
        throw new Error("The expense is not safely saved on this device yet.");
      }
      const next = current.draftBatchTransactions.filter((item) => item.tempId !== tempId);
      await saveBudgetBatchDrafts(expectedUserId, next);
      advanceDraftRevision(expectedUserId);
      if (get().userId === expectedUserId) {
        set({ draftBatchTransactions: next, draftBatchError: null });
      }
    });
  },

  beginBatchHandoff: async (expectedUserId) => {
    if (get().userId !== expectedUserId) {
      throw new Error("Account changed before expense recovery started.");
    }
    if (activeBatchHandoffs.has(expectedUserId)) {
      throw new Error("Expense batch is already being saved.");
    }
    activeBatchHandoffs.add(expectedUserId);
    await (draftWriteTails.get(expectedUserId) ?? Promise.resolve()).catch(() => undefined);
    if (get().userId !== expectedUserId) {
      activeBatchHandoffs.delete(expectedUserId);
      throw new Error("Account changed before expense recovery started.");
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      activeBatchHandoffs.delete(expectedUserId);
    };
  },

  clearDraftBatch: async (expectedUserId) => {
    const userId = expectedUserId ?? get().userId;
    if (!userId) {
      set({ draftBatchTransactions: [], lastUsedBucket: null, lastUsedCategoryId: null });
      return;
    }
    await withDraftWrite(userId, async () => {
      const current = get();
      if (current.userId !== userId) throw new Error("Account changed while clearing expense drafts.");
      if (!current.draftBatchReady) {
        throw new Error(current.draftBatchError ?? "Expense drafts are still loading.");
      }
      if (activeBatchHandoffs.has(userId)) {
        throw new Error("Expense batch is being saved. Wait for it to finish before discarding drafts.");
      }
      if (!current.state) throw new Error("Budget data is unavailable; expense drafts were kept.");
      const committedIds = new Set(current.state.transactions.map((item) => item.id));
      const next = current.draftBatchTransactions.filter((item) => committedIds.has(item.tempId));
      await saveBudgetBatchDrafts(userId, next);
      advanceDraftRevision(userId);
      if (get().userId === userId) {
        set({
          draftBatchTransactions: next,
          draftBatchError: null,
          lastUsedBucket: null,
          lastUsedCategoryId: null,
        });
      }
    });
  },

  setLastUsedBucket: (bucket) => {
    set({ lastUsedBucket: bucket });
  },

  setLastUsedCategory: (categoryId) => {
    set({ lastUsedCategoryId: categoryId });
  },

  getDraftBatchTransactions: () => {
    return get().draftBatchTransactions;
  },

  resetLastUsed: () => {
    set({ lastUsedBucket: null, lastUsedCategoryId: null });
  },
}));

// Single listener for BUDGET_CHANGED_EVENT; reloads store when external code (vitals, budget-templates) emits.
DeviceEventEmitter.addListener(
  BUDGET_CHANGED_EVENT,
  (payload?: { userId?: string }) => {
    const { userId, reload } = useBudgetStore.getState();
    if (payload?.userId && payload.userId === userId) {
      void reload();
    }
  }
);
