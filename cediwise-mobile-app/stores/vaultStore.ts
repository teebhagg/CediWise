import AsyncStorage from "@react-native-async-storage/async-storage";
import { isAutoApplySafeRules } from "@/utils/budgetEngine";
import { create } from "zustand";

import type { BudgetMutation, BudgetState, VaultDeposit, VaultSummary } from "@/types/budget";
import {
  enqueueMutation,
  loadBudgetQueue,
  removeQueuedMutationsByIds,
} from "@/utils/budgetStorage";
import { flushBudgetQueueUntilMutationIdsCleared } from "@/utils/budgetSync";
import {
  calculateRolloverAmount,
  computeVaultTotal,
  isCycleEnded,
  roundMoneyExact,
  sortDepositsVaultLedgerOrder,
} from "@/utils/vaultCalculator";
import { readBudgetCycleTotals, readBudgetRolloverIncomeRevision } from "@/utils/budgetAggregateApi";
import { getMonthlyDisposableIncome } from "@/utils/incomeCalculations";
import { prorateMonthlyIncomeForCycle } from "@/utils/budgetCycleRollover";
import { log } from "@/utils/logger";
import { supabase } from "@/utils/supabase";
import { getActiveTaxConfig } from "@/utils/taxSync";
import { uuidv4 } from "@/utils/uuid";

import { useBudgetStore } from "./budgetStore";
import { useRecurringExpensesStore } from "./recurringExpensesStore";

const CACHE_PREFIX = "@cediwise_vault_deposits:";

function cacheKey(userId: string): string {
  return `${CACHE_PREFIX}${userId}`;
}

function queueMutationId(): string {
  return uuidv4();
}

function rowToDeposit(r: Record<string, unknown>): VaultDeposit {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    source: r.source as VaultDeposit["source"],
    amount: Number(r.amount),
    sourceCycleId: (r.source_cycle_id as string | null) ?? null,
    note: (r.note as string | null) ?? null,
    depositedAt: String(r.deposited_at),
    createdAt: String(r.created_at),
  };
}

function depositToInsertPayload(
  d: VaultDeposit,
  snapshot?: { revision: string; incomeRevision: string; disposableIncome: number },
): Record<string, unknown> {
  return {
    id: d.id,
    user_id: d.userId,
    source: d.source,
    amount: d.amount,
    source_cycle_id: d.sourceCycleId ?? null,
    note: d.note ?? null,
    deposited_at: d.depositedAt,
    created_at: d.createdAt,
    ...(snapshot ? {
      expected_history_revision: snapshot.revision,
      expected_income_revision: snapshot.incomeRevision,
      disposable_income: snapshot.disposableIncome,
    } : {}),
  };
}

/** Merge server rows with optimistic vault rows still waiting in the budget mutation queue. */
async function mergeRemoteDepositsWithPendingQueue(
  userId: string,
  remote: VaultDeposit[],
): Promise<VaultDeposit[]> {
  const queue = await loadBudgetQueue(userId);
  const byId = new Map(remote.map((d) => [d.id, { ...d }]));

  // The queue is exposed newest-first; replay updates in their FIFO execution order.
  for (const it of [...queue.items].reverse()) {
    if (it.kind === "update_vault_deposit") {
      const p = it.payload as {
        id: string;
        amount: number;
        note?: string | null;
        user_id: string;
      };
      const cur = byId.get(p.id);
      if (cur && cur.userId === p.user_id) {
        byId.set(p.id, {
          ...cur,
          amount: p.amount,
          note: p.note ?? cur.note,
        });
      }
    }
  }

  const remoteIds = new Set(remote.map((d) => d.id));
  for (const it of queue.items) {
    if (it.kind !== "insert_vault_deposit") continue;
    const d = rowToDeposit(it.payload as Record<string, unknown>);
    if (d.userId !== userId) continue;
    if (!remoteIds.has(d.id)) {
      byId.set(d.id, d);
    }
  }

  return sortDepositsVaultLedgerOrder([...byId.values()]);
}

async function saveCache(userId: string, deposits: VaultDeposit[]): Promise<void> {
  try {
    await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(deposits));
  } catch {
    // ignore
  }
}

export type VaultStoreState = {
  userId: string | null;
  deposits: VaultDeposit[];
  summary: VaultSummary | null;
  isLoading: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  logoutEpoch: number;
};

export type VaultStoreActions = {
  prepareForUser: (userId: string | null) => void;
  initForUser: (userId: string | null) => Promise<void>;
  refreshFromRemote: () => Promise<void>;
  addCycleRolloverDeposit: (params: {
    userId: string;
    sourceCycleId: string;
    amount: number;
    note?: string;
    expectedHistoryRevision: string;
    expectedIncomeRevision: string;
    disposableIncome: number;
  }) => Promise<void>;
  setInitialBalance: (amount: number) => Promise<void>;
  /** Moves the money kept for slow months to Savings. Safe to repeat, on this phone or another one. */
  moveKeptMoney: (sourceCycleId: string, amount: number) => Promise<VaultDeposit>;
  recompute: () => void;
  resetForLogout: () => void;
};

export type VaultStore = VaultStoreState & VaultStoreActions;

const initialState: VaultStoreState = {
  userId: null,
  deposits: [],
  summary: null,
  isLoading: false,
  lastSyncedAt: null,
  lastError: null,
  logoutEpoch: 0,
};

const AGGREGATE_MUTATION_KINDS = new Set<BudgetMutation["kind"]>([
  "insert_transaction", "update_transaction", "delete_transaction",
  "upsert_category", "delete_category", "archive_category", "update_category_limit",
  "upsert_income_source", "delete_income_source",
]);

function hasPendingAggregateMutations(items: readonly BudgetMutation[]): boolean {
  return items.some((item) => AGGREGATE_MUTATION_KINDS.has(item.kind));
}

async function readEndedCycleTotals(
  userId: string,
  budgetState: BudgetState,
  candidateCycleIds: string[],
): Promise<{ revision: string; incomeRevision: string; totalsByCycle: Map<string, string> } | null> {
  const revision = budgetState.historyCoverage?.revision;
  if (!revision || !/^\d+$/.test(revision) ||
      (budgetState.historyCoverage?.state !== "partial" && budgetState.historyCoverage?.state !== "complete")) return null;
  const store = useBudgetStore.getState();
  if ((store.userId != null && store.userId !== userId) || (store.draftBatchTransactions?.length ?? 0) > 0 ||
      hasPendingAggregateMutations(store.queue?.items ?? [])) return null;
  const before = await loadBudgetQueue(userId);
  if (hasPendingAggregateMutations(before.items)) return null;
  const incomeRevision = await readBudgetRolloverIncomeRevision();
  if (!candidateCycleIds.length) return { revision, incomeRevision, totalsByCycle: new Map() };
  const result = await readBudgetCycleTotals(candidateCycleIds, revision);
  const latest = useBudgetStore.getState();
  if (result.revision !== revision || result.cycles.length !== candidateCycleIds.length ||
      latest.state?.historyCoverage?.revision !== revision || (latest.draftBatchTransactions?.length ?? 0) > 0 ||
      hasPendingAggregateMutations(latest.queue?.items ?? [])) return null;
  const after = await loadBudgetQueue(userId);
  if (hasPendingAggregateMutations(after.items)) return null;
  return { revision, incomeRevision, totalsByCycle: new Map(result.cycles
    // With nothing logged, what was left over is unknown.
    .filter((cycle) => cycle.count > 0).map((cycle) => [cycle.cycleId, cycle.exactTotal ?? String(cycle.total)])) };
}

function mergeBackfillDeposits(
  existing: VaultDeposit[],
  budgetState: BudgetState,
  disposableIncome: number,
  userId: string,
  totalSpentByCycle: Map<string, string>,
): VaultDeposit[] {
  const sorted = [...budgetState.cycles].sort(
    (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime(),
  );
  const active = sorted[0];
  const now = new Date();
  const seenCycle = new Set(
    existing
      .filter((d) => d.source === "cycle_rollover" && d.sourceCycleId)
      .map((d) => d.sourceCycleId as string),
  );

  const additions: VaultDeposit[] = [];
  for (const c of budgetState.cycles) {
    if (active && c.id === active.id) continue;
    if (!isCycleEnded(c, now)) continue;
    if (seenCycle.has(c.id)) continue;
    const totalSpent = totalSpentByCycle.get(c.id);
    if (totalSpent === undefined) continue;
    const cycleDisposableIncome = prorateMonthlyIncomeForCycle(
      disposableIncome,
      c.startDate,
      c.endDate,
    );
    const amount = calculateRolloverAmount(cycleDisposableIncome, totalSpent);
    if (amount <= 0) continue;
    // Match `isCycleEnded`: local end-of-day for `endDate`, then ISO for storage.
    const depositedAt = new Date(`${c.endDate}T23:59:59`).toISOString();
    additions.push({
      id: uuidv4(),
      userId,
      source: "cycle_rollover",
      amount,
      sourceCycleId: c.id,
      note: `Cycle ${c.startDate} – ${c.endDate}`,
      depositedAt,
      createdAt: depositedAt,
    });
    seenCycle.add(c.id);
  }
  return additions;
}

export const useVaultStore = create<VaultStore>((set, get) => ({
  ...initialState,

  recompute: () => {
    const { deposits } = get();
    set({ summary: computeVaultTotal(deposits) });
  },

  resetForLogout: () => {
    set((s) => ({
      ...initialState,
      logoutEpoch: s.logoutEpoch + 1,
    }));
  },

  prepareForUser: (userId: string | null) => {
    if (!userId) {
      get().resetForLogout();
      return;
    }
    if (get().userId === userId) return;
    set((s) => ({
      ...initialState,
      userId,
      isLoading: true,
      logoutEpoch: s.logoutEpoch + 1,
    }));
  },

  initForUser: async (userId: string | null) => {
    if (!userId) {
      get().resetForLogout();
      return;
    }
    get().prepareForUser(userId);
    const epoch = get().logoutEpoch;
    const isCurrent = () => get().logoutEpoch === epoch && get().userId === userId;
    set({
      userId,
      isLoading: true,
      lastError: null,
    });

    let deposits: VaultDeposit[] = [];
    try {
      const raw = await AsyncStorage.getItem(cacheKey(userId));
      if (raw) {
        deposits = JSON.parse(raw) as VaultDeposit[];
      }
    } catch {
      deposits = [];
    }
    const hadCachedDeposits = deposits.length > 0;

    if (!isCurrent()) return;

    let remoteSynced = false;
    let remoteWasEmpty = false;
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from("vault_deposits")
          .select("*")
          .eq("user_id", userId)
          .order("deposited_at", { ascending: true });

        if (!isCurrent()) return;
        if (error) throw error;
        if (!Array.isArray(data)) throw new Error("Vault data unavailable");
        const remote = data.map((r) => rowToDeposit(r as Record<string, unknown>));
        remoteWasEmpty = remote.length === 0;
        deposits = await mergeRemoteDepositsWithPendingQueue(userId, remote);
        if (!isCurrent()) return;
        remoteSynced = true;
      } catch (e) {
        log.debug("vaultStore.fetch", String(e));
        if (!isCurrent()) return;
        set({ lastError: e instanceof Error ? e.message : "Vault refresh failed" });
      }
    }

    if (!isCurrent()) return;

    const budgetState = useBudgetStore.getState().state;
    if (budgetState?.cycles?.length && !(remoteWasEmpty && hadCachedDeposits) &&
        isAutoApplySafeRules(budgetState.prefs?.budgetEngineMode)) {
      try {
        const taxConfig = await getActiveTaxConfig();
        if (!isCurrent()) return;
        const recurring = useRecurringExpensesStore.getState().recurringExpenses;
        const { disposableIncome } = getMonthlyDisposableIncome(
          budgetState.incomeSources,
          recurring,
          taxConfig,
        );
        const activeCycleId = [...budgetState.cycles].sort(
          (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime(),
        )[0]?.id;
        const alreadyRecorded = new Set(deposits.filter((d) => d.source === "cycle_rollover" && d.sourceCycleId)
          .map((d) => d.sourceCycleId as string));
        const candidateCycleIds = budgetState.cycles.filter((cycle) => cycle.id !== activeCycleId &&
          // Money left from varying pay stays in the budget to cover slow months.
          cycle.incomeMode !== "variable" &&
          isCycleEnded(cycle, new Date()) && !alreadyRecorded.has(cycle.id)).map((cycle) => cycle.id);
        const exactTotals = await readEndedCycleTotals(userId, budgetState, candidateCycleIds);
        if (!isCurrent()) return;
        const backfill = exactTotals
          ? mergeBackfillDeposits(deposits, budgetState, disposableIncome, userId, exactTotals.totalsByCycle)
          : [];
        if (backfill.length && exactTotals) {
          const preBackfillDeposits = deposits;
          deposits = sortDepositsMerge(deposits, backfill);
          if (!isCurrent()) return;
          await saveCache(userId, deposits);
          const backfillMutationIds: string[] = [];
          for (const d of backfill) {
            if (!isCurrent()) return;
            const sourceCycle = budgetState.cycles.find((cycle) => cycle.id === d.sourceCycleId);
            if (!sourceCycle) continue;
            const cycleDisposableIncome = prorateMonthlyIncomeForCycle(
              disposableIncome,
              sourceCycle.startDate,
              sourceCycle.endDate,
            );
            const m = await enqueueMutation(userId, {
              id: queueMutationId(),
              userId,
              createdAt: d.createdAt,
              kind: "insert_vault_deposit",
              payload: depositToInsertPayload(d, {
                revision: exactTotals.revision,
                incomeRevision: exactTotals.incomeRevision,
                disposableIncome: cycleDisposableIncome,
              }),
            });
            if (!isCurrent()) return;
            backfillMutationIds.push(m.id);
          }
          const flushRes = await flushBudgetQueueUntilMutationIdsCleared(
            userId,
            backfillMutationIds,
          );
          if (!isCurrent()) return;
          if (!flushRes.ok && !flushRes.retryable) {
            const bfIds = new Set(backfill.map((d) => d.id));
            deposits = preBackfillDeposits.filter((d) => !bfIds.has(d.id));
            await removeQueuedMutationsByIds(userId, backfillMutationIds);
            if (!isCurrent()) return;
            await saveCache(userId, deposits);
            log.debug("vaultStore.backfillFlushFailed", flushRes.error);
          }
        }
      } catch (e) {
        log.debug("vaultStore.backfill", String(e));
      }
    }

    if (!isCurrent()) return;

    await saveCache(userId, deposits);
    if (!isCurrent()) return;
    set({
      deposits,
      summary: computeVaultTotal(deposits),
      isLoading: false,
      ...(remoteSynced ? { lastSyncedAt: new Date().toISOString(), lastError: null } : {}),
    });
  },

  refreshFromRemote: async () => {
    const { userId } = get();
    if (!userId) {
      get().recompute();
      return;
    }
    const epoch = get().logoutEpoch;
    const isCurrent = () => get().logoutEpoch === epoch && get().userId === userId;
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from("vault_deposits")
        .select("*")
        .eq("user_id", userId)
        .order("deposited_at", { ascending: true });
      if (!isCurrent()) return;
      if (error || !data) {
        set({ lastError: error?.message ?? "Vault data unavailable" });
        return;
      }
      const remote = data.map((r) => rowToDeposit(r as Record<string, unknown>));
      const deposits = await mergeRemoteDepositsWithPendingQueue(userId, remote);
      if (!isCurrent()) return;
      await saveCache(userId, deposits);
      if (!isCurrent()) return;
      set({
        deposits,
        summary: computeVaultTotal(deposits),
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
    } catch (error) {
      if (!isCurrent()) return;
      set({ lastError: error instanceof Error ? error.message : "Vault refresh failed" });
    }
  },

  addCycleRolloverDeposit: async ({ userId, sourceCycleId, amount, note, expectedHistoryRevision, expectedIncomeRevision, disposableIncome }) => {
    if (!userId || !sourceCycleId || amount <= 0 || !/^\d+$/.test(expectedHistoryRevision) ||
        !/^\d+$/.test(expectedIncomeRevision) || !Number.isFinite(disposableIncome) || disposableIncome <= 0) return;
    const { deposits, userId: uid } = get();
    if (uid !== userId) return;
    if (
      deposits.some(
        (d) => d.source === "cycle_rollover" && d.sourceCycleId === sourceCycleId,
      )
    ) {
      return;
    }
    const now = new Date().toISOString();
    const d: VaultDeposit = {
      id: uuidv4(),
      userId,
      source: "cycle_rollover",
      amount: roundMoneyExact(amount),
      sourceCycleId,
      note: note ?? null,
      depositedAt: now,
      createdAt: now,
    };
    const next = sortDepositsMerge(deposits, [d]);
    set({ deposits: next, summary: computeVaultTotal(next) });
    await saveCache(userId, next);
    const m = await enqueueMutation(userId, {
      id: queueMutationId(),
      userId,
      createdAt: now,
      kind: "insert_vault_deposit",
      payload: depositToInsertPayload(d, {
        revision: expectedHistoryRevision,
        incomeRevision: expectedIncomeRevision,
        disposableIncome,
      }),
    });
    const flushRes = await flushBudgetQueueUntilMutationIdsCleared(userId, [m.id]);
    if (!flushRes.ok && !flushRes.retryable) {
      const rolledBack = deposits.filter((x) => x.id !== d.id);
      set({ deposits: rolledBack, summary: computeVaultTotal(rolledBack) });
      await saveCache(userId, rolledBack);
      await removeQueuedMutationsByIds(userId, [m.id]);
      log.debug("vaultStore.addCycleRolloverDepositFlushFailed", flushRes.error);
    } else if (!flushRes.ok) {
      log.debug("vaultStore.addCycleRolloverDepositFlushPending", flushRes.error);
    }
    if (!flushRes.ok) throw new Error(flushRes.error ?? "Rollover deposit sync is pending.");
  },

  setInitialBalance: async (amount: number) => {
    const { userId, isLoading } = get();
    if (!userId || isLoading) return;
    const safe = Math.max(0, Math.round(amount * 100) / 100);
    const now = new Date().toISOString();
    const prevDeposits = get().deposits;
    let { deposits } = get();
    const existing = deposits.find((d) => d.source === "initial");
    const mutationIds: string[] = [];

    const mProfile = await enqueueMutation(userId, {
      id: queueMutationId(),
      userId,
      createdAt: now,
      kind: "upsert_profile",
      payload: { id: userId, initial_savings_balance: safe },
    });
    mutationIds.push(mProfile.id);

    if (existing) {
      const next = deposits.map((d) =>
        d.id === existing.id ? { ...d, amount: safe, depositedAt: now } : d,
      );
      set({ deposits: next, summary: computeVaultTotal(next) });
      await saveCache(userId, next);
      const mVault = await enqueueMutation(userId, {
        id: queueMutationId(),
        userId,
        createdAt: now,
        kind: "update_vault_deposit",
        payload: {
          id: existing.id,
          user_id: userId,
          amount: safe,
          note: existing.note,
        },
      });
      mutationIds.push(mVault.id);
    } else {
      const d: VaultDeposit = {
        id: uuidv4(),
        userId,
        source: "initial",
        amount: safe,
        sourceCycleId: null,
        note: "Starting balance",
        depositedAt: now,
        createdAt: now,
      };
      const next = sortDepositsMerge(deposits, [d]);
      set({ deposits: next, summary: computeVaultTotal(next) });
      await saveCache(userId, next);
      const mVault = await enqueueMutation(userId, {
        id: queueMutationId(),
        userId,
        createdAt: now,
        kind: "insert_vault_deposit",
        payload: depositToInsertPayload(d),
      });
      mutationIds.push(mVault.id);
    }

    const flushRes = await flushBudgetQueueUntilMutationIdsCleared(userId, mutationIds);
    if (!flushRes.ok) {
      set({ deposits: prevDeposits, summary: computeVaultTotal(prevDeposits) });
      await saveCache(userId, prevDeposits);
      await removeQueuedMutationsByIds(userId, mutationIds);
      throw new Error(flushRes.error);
    }
  },

  moveKeptMoney: async (sourceCycleId, amount) => {
    const { userId, logoutEpoch } = get();
    if (!userId || !supabase) throw new Error("Sign in to add money to Savings.");
    const { data, error } = await supabase.rpc("move_kept_money", { p_source_cycle_id: sourceCycleId, p_amount: amount });
    if (error) throw error;
    const deposit = rowToDeposit((data ?? {}) as Record<string, unknown>);
    if (deposit.userId !== userId || deposit.sourceCycleId !== sourceCycleId || !Number.isFinite(deposit.amount)) {
      throw new Error("Unexpected Savings response");
    }
    if (get().logoutEpoch === logoutEpoch && get().userId === userId) {
      const deposits = sortDepositsMerge(get().deposits.filter((d) => d.id !== deposit.id), [deposit]);
      set({ deposits, summary: computeVaultTotal(deposits) });
      await saveCache(userId, deposits);
    }
    return deposit;
  },
}));

function sortDepositsMerge(a: VaultDeposit[], b: VaultDeposit[]): VaultDeposit[] {
  return sortDepositsVaultLedgerOrder([...a, ...b]);
}
