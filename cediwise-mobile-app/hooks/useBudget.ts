import * as Haptics from "expo-haptics";
import {
  BUDGET_AGGREGATE_MUTATION_KINDS,
  hasBudgetAggregateMutation,
  hasPendingBudgetAggregateMutation,
} from "../utils/budgetAggregateMutations";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";

import {
  NO_CYCLE_AGGREGATES,
  useBudgetAggregateStore,
} from "../stores/budgetAggregateStore";
import { useBudgetStore } from "../stores/budgetStore";
import { clearIncomePaymentsLocal } from "@/stores/incomePaymentsStore";
import { useVaultStore } from "../stores/vaultStore";
import { usePersonalizationStore } from "../stores/personalizationStore";
import { useProfileVitalsStore } from "../stores/profileVitalsStore";
import { useRecurringExpensesStore } from "../stores/recurringExpensesStore";

import type {
  BudgetBucket,
  BudgetCategory,
  BudgetCycle,
  BudgetHistoryCoverage,
  BudgetEngineMode,
  BudgetEnforcement,
  BudgetMutation,
  BudgetQueue,
  BudgetState,
  BudgetTransaction,
  IncomeSource,
  IncomeSourceType,
} from "../types/budget";
import type { BudgetCycleAggregate } from "../utils/budgetAggregateApi";
import {
  readBudgetCycleTotals,
  readBudgetRolloverIncomeRevision,
} from "../utils/budgetAggregateApi";
import { readBudgetHistoryRevision } from "../utils/budgetHistoryApi";
import {
  markBudgetAggregatePending,
  type BudgetAggregateState,
  isBudgetAggregateDisplayable,
} from "../utils/budgetAggregateState";
import { computeLocalCycleTotals } from "../utils/budgetLocalTotals";
import { logActivity } from "../utils/activityLog";
import {
  findPrimaryIncomeSource,
  isPrimaryIncomeCandidate,
} from "../utils/incomeSourceHelpers";
import {
  isAutoApplySafeRules,
  normalizeBudgetEngineMode,
} from "../utils/budgetEngine";
import {
  buildSetupBudgetCategories,
  type BudgetSeedMode,
} from "../utils/buildSetupBudgetCategories";
import {
  DEFAULT_BUDGET_ENFORCEMENT,
  normalizeBudgetEnforcement,
} from "../utils/budgetPlanConstants";
import { hydrateBudgetStateWithRetry, hydrateBudgetStateFromRemote, type HydrateResult } from "../utils/budgetHydrate";
import { retryOnStateRevisionChange, selectMutationBase } from "../utils/budgetMutationBase";
import { resolveBudgetTransactionForMutation } from "../utils/budgetMutationRecovery";
import { getCategoriesToSync, recalculateBudgetFromAllocations } from "../utils/budgetRecalc";
import {
  clearBudgetLocal,
  commitBudgetMutations,
  createEmptyBudgetState,
  enqueueMutation,
  loadBudgetQueue,
  loadBudgetState,
} from "../utils/budgetStorage";
import {
  flushBudgetQueue,
  flushBudgetQueueUntilMutationIdsCleared,
  SYNC_WAIT_TIMEOUT_ERROR,
  trySyncMutation,
  trySyncMutationWithin,
} from "../utils/budgetSync";
import {
  getMonthlyDisposableIncome,
  getMonthlyNetIncome,
} from "../utils/incomeCalculations";
import {
  filterEffectiveRecurringExpenses,
  recurringTotalsByBucket,
  toMonthlyEquivalentAmount,
} from "../utils/recurringHelpers";
import {
  clearProfileVitalsCache,
  writePersonalizationStatusCache,
} from "../utils/profileVitals";
import { addMonths, computeNextCycleFromPrevious } from "../utils/nextCycle";
import type { TaxConfig } from "../utils/taxSync";
import { useTaxConfig } from "./useTaxConfig";
import { uuidv4 } from "../utils/uuid";
import { selectActiveBudgetCycle } from "../utils/budgetCycleSelector";
import { calculateRolloverAmount, roundMoneyExact } from "../utils/vaultCalculator";
import { prorateMonthlyIncomeForCycle } from "../utils/budgetCycleRollover";
import { log } from "../utils/logger";
import { cyclePay, cyclePayPayload, fundBuckets, planningIncomeSources, type VariableMonth } from "../utils/cycleIncome";
import { variablePayTarget, type ProfilePay } from "../utils/profilePay";
import { useVariableMonths } from "./useVariableIncome";

function makeQueueId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const BUDGET_INCOME_MUTATION_KINDS = new Set(["upsert_income_source", "delete_income_source"]);


function hasPendingBudgetIncomeMutation(): boolean {
  return (useBudgetStore.getState().queue?.items ?? []).some((item) => BUDGET_INCOME_MUTATION_KINDS.has(item.kind));
}


/** A new month follows how the person is paid now. Without that, it follows the month before. */
function nextCyclePay(userId: string, previous: BudgetCycle) {
  const profile = useProfileVitalsStore.getState();
  const pay = profile.userId === userId ? profile.vitals?.pay : undefined;
  return cyclePay(pay ? variablePayTarget(pay) : previous.incomeTarget);
}

function toISODate(d: Date) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function lastDayOfMonth(year: number, monthIndex0: number) {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

function paydayDateForMonth(base: Date, paydayDay: number) {
  const year = base.getFullYear();
  const month = base.getMonth();
  const day = Math.min(Math.max(1, paydayDay), lastDayOfMonth(year, month));
  return new Date(year, month, day, 12, 0, 0, 0);
}

/** A save is queued before the sync attempt, so the UI stops waiting after this long. */
// Short window: a fast server answer (success or conflict) still reaches the sheet;
// a slow or offline write is already durable in the queue and shows as pending.
const SAVE_SYNC_WAIT_MS = 1_500;

export function computePaydayCycle(today: Date, paydayDay: number) {
  const thisMonthPayday = paydayDateForMonth(today, paydayDay);
  const start =
    today.getTime() >= thisMonthPayday.getTime()
      ? thisMonthPayday
      : paydayDateForMonth(
          new Date(today.getFullYear(), today.getMonth() - 1, 15),
          paydayDay,
        );
  const nextPayday = paydayDateForMonth(
    new Date(start.getFullYear(), start.getMonth() + 1, 15),
    paydayDay,
  );
  const end = new Date(nextPayday);
  end.setDate(end.getDate() - 1);
  return { start, end };
}

function categoryToPayload(cat: BudgetCategory): Record<string, unknown> {
  return {
    id: cat.id,
    user_id: cat.userId,
    cycle_id: cat.cycleId,
    bucket: cat.bucket,
    name: cat.name,
    icon: cat.icon ?? null,
    limit_amount: cat.limitAmount,
    is_custom: cat.isCustom ?? false,
    parent_id: cat.parentId ?? null,
    sort_order: cat.sortOrder ?? 0,
    suggested_limit: cat.suggestedLimit ?? null,
    is_archived: cat.isArchived ?? false,
    manual_override: cat.manualOverride ?? false,
  };
}

export type UseBudgetReturn = {
  state: BudgetState | null;
  queue: BudgetQueue | null;
  historyHydration: { status: "idle" | "loading" | "partial" | "complete" | "error" | "unavailable"; error: string | null };
  historyCoverage: BudgetHistoryCoverage | null;
  cycleAggregates: Record<string, BudgetAggregateState<BudgetCycleAggregate>>;
  isLoading: boolean;
  /** True from sync run start until the last item in the current pass is attempted (UI updates only on this boundary). */
  isSyncing: boolean;
  /** Set when a sync run has just ended; consumer can show a toast then call clearSyncRunResult(). */
  lastSyncRunEndedAt: number | null;
  clearSyncRunResult: () => void;
  retryIn: number | null;
  pendingCount: number;
  cycle: { startDate: string; endDate: string } | null;
  activeCycle: BudgetCycle | null;
  totals: {
    monthlyNetIncome: number;
    disposableIncome: number;
    totalRecurringMonthly: number;
    recurringByBucket: Record<BudgetBucket, number>;
    needsLimit: number;
    wantsLimit: number;
    savingsLimit: number;
    spentTotal: number | null;
    unspentThisMonth: number | null;
    spentByBucket: Record<BudgetBucket, number | null>;
    /** This month's sums when pay varies. Null on fixed pay. */
    variableMonth: VariableMonth | null;
  } | null;
  setupBudget: (params: {
    paydayDay: number;
    needsPct?: number;
    wantsPct?: number;
    savingsPct?: number;
    interests?: string[];
    /** @deprecated Prefer `seedMode`. When true, uses full default category list. */
    seedCategories?: boolean;
    seedMode?: BudgetSeedMode;
    /** Fixed amounts from vitals (e.g. Rent, ECG) for obligation-first allocation */
    fixedAmountsByCategory?: Record<string, number>;
    /** AI or vitals categories with explicit limits (merged into seeded lists) */
    customCategories?: {
      name: string;
      bucket: BudgetBucket;
      limitAmount: number;
    }[];
    lifeStage?: "student" | "young_professional" | "family" | "retiree" | null;
    skipPlanValidation?: boolean;
  }) => Promise<{ mutationIds: string[]; syncError?: string } | undefined>;
  computeNewCyclePreview: () => {
    rollover: { needs: number; wants: number; savings: number };
    savingsCategories: { id: string; name: string }[];
    nextCycleStart: string;
    nextCycleEnd: string;
    durationDays: number;
    durationUnit: "days" | "months";
    durationMonths?: number;
    paydayDay: number;
  } | null;
  createNewCycleFromPreview: (
    preview: {
      rollover: { needs: number; wants: number; savings: number };
      savingsCategories: { id: string; name: string }[];
      nextCycleStart: string;
      nextCycleEnd: string;
      durationDays: number;
      durationUnit?: "days" | "months";
      durationMonths?: number;
      paydayDay: number;
    },
    allocations: Record<string, number>,
    overrides?: {
      durationDays?: number;
      durationMonths?: number;
      paydayDay?: number;
    },
  ) => Promise<{ newCycleId: string } | null>;
  createNewCycleImmediate: () => Promise<{ newCycleId: string } | null>;
  addIncomeSource: (params: {
    name: string;
    type: IncomeSourceType;
    amount: number;
    applyDeductions: boolean;
  }) => Promise<{ mutationIds: string[]; syncError?: string } | undefined>;
  updateIncomeSource: (
    incomeSourceId: string,
    patch: {
      name: string;
      type: IncomeSourceType;
      amount: number;
      applyDeductions: boolean;
    },
  ) => Promise<{ mutationIds: string[]; syncError?: string } | undefined>;
  addTransaction: (params: {
    bucket: BudgetBucket;
    categoryId?: string | null;
    amount: number;
    note?: string;
    occurredAt?: Date;
    /** When set, marks this transaction as a payment toward a specific debt */
    debtId?: string | null;
  }) => Promise<{ wouldExceedNeeds?: boolean }>;
  /** Saves every expense or none. Reusing an ID replaces that expense instead of adding another. */
  addTransactions: (rows: {
    id: string;
    bucket: BudgetBucket;
    categoryId: string | null;
    amount: number;
    note?: string;
    occurredAt: Date;
  }[]) => Promise<void>;
  updateTransaction: (
    id: string,
    updates: {
      bucket: BudgetBucket;
      categoryId?: string | null;
      amount: number;
      note?: string;
      occurredAt?: string;
      expectedVersion?: number;
      /** The row the user is editing, so an offline edit can queue without a lookup. */
      seenRow?: BudgetTransaction;
    },
  ) => Promise<{ saved: true; syncError?: undefined } | { syncError: string; retryable?: boolean } | void>;
  deleteTransaction: (id: string, expectedVersion?: number, seenRow?: BudgetTransaction) => Promise<{ syncError?: string } | undefined | void>;
  deleteIncomeSource: (
    incomeSourceId: string,
  ) => Promise<{ syncError?: string } | void>;
  addCategory: (params: {
    /** Stable ID, so a retry cannot create a second category. */
    id?: string;
    name: string;
    bucket: BudgetBucket;
    limitAmount?: number;
    icon?: import("@/constants/categoryIcons").CategoryIconName;
  }) => Promise<void>;
  deleteCategory: (categoryId: string) => Promise<void>;
  /** Remove multiple categories in a single state update (avoids race when deleting many). */
  deleteCategories: (categoryIds: string[]) => Promise<void>;
  updateCategoryLimit: (
    categoryId: string,
    nextLimitAmount: number,
    icon?: import("../constants/categoryIcons").CategoryIconName,
  ) => Promise<void>;
  updateCycleDay: (nextPaydayDay: number) => Promise<void>;
  updateCycleAllocation: (
    cycleId: string,
    allocation: { needsPct: number; wantsPct: number; savingsPct: number },
    options?: { reallocationReason?: string },
  ) => Promise<BudgetState | void>;
  updateVariableMonth: (cycleId: string, change: { incomeTarget?: number; carriedInConfirmed?: number }) => Promise<void>;
  updateBudgetEngineMode: (mode: BudgetEngineMode) => Promise<void>;
  updateBudgetEnforcement: (mode: BudgetEnforcement) => Promise<void>;
  applyTemplate: (
    cycleId: string,
    allocation: { needsPct: number; wantsPct: number; savingsPct: number },
  ) => Promise<void>;
  insertDebt: (params: {
    name: string;
    totalAmount: number;
    remainingAmount: number;
    monthlyPayment: number;
  }) => Promise<void>;
  resetBudget: () => Promise<void>;
  /** Delete all budget data on server then clear local; optionally clear profile (payday, interests). */
  deleteAllBudgetData: (removeProfile: boolean) => Promise<void>;
  syncNow: () => Promise<void>;
  hydrateFromRemote: (options?: { force?: boolean }) => Promise<HydrateResult | undefined>;
  recalculateBudget: (overrideState?: BudgetState) => Promise<string[]>;
  retryMutation: (id: string) => Promise<void>;
  clearLocal: () => Promise<void>;
  reload: () => Promise<void>;
  submitBatchTransactions: () => Promise<{
    success: boolean;
    count: number;
    mutationIds: string[];
  }>;
  syncBatch: (mutationIds: string[]) => Promise<boolean>;
};

export function useBudget(userId?: string | null): UseBudgetReturn {
  const store = useBudgetStore();
  const { state, queue, isLoading, isSyncing, lastSyncRunEndedAt, retryIn, hydrationStatus } =
    store;
  const retryIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const retryAttemptRef = useRef(0);
  const syncNowRef = useRef<(() => Promise<void>) | null>(null);
  // Loaded once by `useBudgetAggregateSync`; every instance only reads it.
  const cycleAggregates = useBudgetAggregateStore((store) =>
    store.userId === (userId ?? null) ? store.cycleAggregates : NO_CYCLE_AGGREGATES,
  );

  const clearSyncRunResult = useCallback(() => {
    useBudgetStore.getState().clearSyncRunResult();
  }, []);

  const cancelScheduledRetry = useCallback(() => {
    if (retryIntervalRef.current) {
      clearInterval(retryIntervalRef.current);
      retryIntervalRef.current = null;
    }
    useBudgetStore.getState().setRetryIn(null);
  }, []);

  useEffect(() => {
    return () => {
      if (retryIntervalRef.current) {
        clearInterval(retryIntervalRef.current);
        retryIntervalRef.current = null;
      }
    };
  }, []);

  const reload = useCallback(async () => {
    await useBudgetStore.getState().reload();
  }, []);

  const hydrateFromRemote = useCallback(
    async (options?: { force?: boolean }) => {
      if (!userId || useBudgetStore.getState().userId !== userId) return undefined;
      const res = await hydrateBudgetStateWithRetry(() => hydrateBudgetStateFromRemote(userId, {
        onStatus: (status, error) => {
          useBudgetStore.getState().setHydrationStatus(userId, status, error);
        },
      }));
      if (res.ok && res.hydrated) {
        // Ensure we re-read (and update derived totals/cycle) after hydration.
        await reload();
      }
      return res;
    },
    [reload, userId],
  );

  useEffect(() => {
    void useBudgetStore.getState().initForUser(userId ?? null).catch((error) => {
      log.error("[budget] local store initialization failed", error);
    });
  }, [userId]);

  const pendingCount = queue?.items.length ?? 0;

  const taxConfig = useTaxConfig();

  const recurringSnapshot = useRecurringExpensesStore(
    (s) => s.recurringExpenses,
  );

  const budgetRecalcOptions = useCallback(
    (tc: TaxConfig | null | undefined) => ({
      recurringExpenses: useRecurringExpensesStore.getState().recurringExpenses,
      taxConfig: tc ?? undefined,
    }),
    [],
  );

  const activeCycle: BudgetCycle | null = useMemo(() => {
    if (!state) return null;
    return selectActiveBudgetCycle(state.cycles);
  }, [state]);

  const aggregateMutationItems = useMemo(
    () => (queue?.items ?? []).filter((item) => [
      ...BUDGET_AGGREGATE_MUTATION_KINDS,
    ].includes(item.kind)),
    [queue?.items],
  );
  const cycle = useMemo(() => {
    if (!state?.prefs?.paydayDay) return null;
    const { start, end } = computePaydayCycle(
      new Date(),
      state.prefs.paydayDay,
    );
    return { startDate: toISODate(start), endDate: toISODate(end) };
  }, [state?.prefs?.paydayDay]);

  const { months: variableMonths } = useVariableMonths(state);

  const totals = useMemo(() => {
    if (!state || !activeCycle) return null;

    // When pay varies, plan around the monthly budget but spend from what has come in.
    const variableMonth = variableMonths.find((month) => month.id === activeCycle.id) ?? null;
    const planSources = planningIncomeSources(state.incomeSources, activeCycle);
    const monthlyNetIncome = getMonthlyNetIncome(
      planSources,
      taxConfig ?? undefined,
    );
    const { disposableIncome: planned, totalRecurringMonthly } =
      getMonthlyDisposableIncome(
        planSources,
        recurringSnapshot,
        taxConfig ?? undefined,
      );
    const disposableIncome = variableMonth ? variableMonth.cycleIncome : planned;
    const recurringByBucket = recurringTotalsByBucket(
      recurringSnapshot,
      new Date(),
    );

    // Bucket limits are shares of full net income when positive.
    const limitsBase = disposableIncome > 0 ? disposableIncome : 0;
    const funded = variableMonth
      ? fundBuckets(variableMonth.cycleIncome, variableMonth.planIncome, activeCycle)
      : null;
    const needsLimit = funded ? funded.needs : limitsBase * activeCycle.needsPct;
    const wantsLimit = funded ? funded.wants : limitsBase * activeCycle.wantsPct;
    const savingsLimit = funded ? funded.savings : limitsBase * activeCycle.savingsPct;

    const aggregate = cycleAggregates[activeCycle.id];
    const exactAggregate = !aggregateMutationItems.length && !hasPendingBudgetAggregateMutation() &&
      state.historyCoverage?.revision != null &&
      isBudgetAggregateDisplayable(aggregate, state.historyCoverage.revision) ? aggregate.value : null;
    // The on-device ledger is the source when its history window is complete;
    // the server aggregate is only a fallback (it is unavailable offline).
    const localTotals = computeLocalCycleTotals(state.transactions, activeCycle, state.historyCoverage);
    const cycleSpend = localTotals ?? exactAggregate ?? null;
    const spentByBucket: Record<BudgetBucket, number | null> = cycleSpend
      ? cycleSpend.buckets
      : { needs: null, wants: null, savings: null };
    const spentTotal = cycleSpend ? cycleSpend.total : null;
    // With varying pay this includes money kept for later months.
    const spendable = variableMonth ? variableMonth.available : disposableIncome;
    const unspentThisMonth = cycleSpend ? Math.max(0, spendable - cycleSpend.total) : null;

    return {
      monthlyNetIncome,
      disposableIncome,
      totalRecurringMonthly,
      recurringByBucket,
      needsLimit,
      wantsLimit,
      savingsLimit,
      spentTotal,
      unspentThisMonth,
      spentByBucket,
      variableMonth,
    };
  }, [state, activeCycle, taxConfig, recurringSnapshot, cycleAggregates, aggregateMutationItems.length, variableMonths]);

  const budgetEngineMode = useMemo(
    () => normalizeBudgetEngineMode(state?.prefs?.budgetEngineMode ?? null),
    [state?.prefs?.budgetEngineMode],
  );

  const persistState = useCallback(async (next: BudgetState) => {
    await useBudgetStore.getState().persistState(next);
  }, []);

  const refreshQueue = useCallback(async () => {
    await useBudgetStore.getState().refreshQueue();
  }, []);

  const enqueueAndTry = useCallback(
    async (mutation: Omit<BudgetMutation, "retryCount">) => {
      if (!userId) return;
      const queued = await enqueueMutation(userId, mutation);
      // Optimistic: the write is durable in the queue; the attempt runs behind the screen.
      void refreshQueue().catch(() => undefined);
      void trySyncMutation(userId, queued)
        .catch(() => undefined)
        .finally(() => { void refreshQueue().catch(() => undefined); });
      return { ok: true as const, pending: true as const };
    },
    [refreshQueue, userId],
  );

  const commitAndTry = useCallback(
    async (mutation: Omit<BudgetMutation, "retryCount">, optimisticState: BudgetState) => {
      if (!userId) return;
      const [queued] = await commitBudgetMutations(userId, [mutation], optimisticState);
      // Optimistic: the write is durable in the queue. The attempt runs behind the screen;
      // conflicts and terminal failures reach the UI through the queue and its events.
      void refreshQueue().catch(() => undefined);
      void trySyncMutation(userId, queued)
        .catch(() => undefined)
        .finally(() => { void refreshQueue().catch(() => undefined); });
      return { ok: true as const, pending: true as const };
    },
    [refreshQueue, userId],
  );

  /** Optimistic: writes are already queued; sync them in order behind the screen. */
  const syncQueuedInBackground = useCallback(
    (userId: string, mutations: readonly BudgetMutation[]) => {
      void (async () => {
        for (const mutation of mutations) {
          try { await trySyncMutation(userId, mutation); } catch { /* Durable queue retains failed writes. */ }
        }
        await refreshQueue().catch(() => undefined);
      })();
    },
    [refreshQueue],
  );

  const setupBudget = useCallback(
    async ({
      paydayDay,
      needsPct = 0.5,
      wantsPct = 0.3,
      savingsPct = 0.2,
      interests,
      seedCategories: shouldSeedCategories = true,
      seedMode: seedModeParam,
      fixedAmountsByCategory,
      customCategories,
      lifeStage,
      skipPlanValidation,
      pay,
    }: {
      paydayDay: number;
      needsPct?: number;
      wantsPct?: number;
      savingsPct?: number;
      interests?: string[];
      seedCategories?: boolean;
      seedMode?: BudgetSeedMode;
      fixedAmountsByCategory?: Record<string, number>;
      customCategories?: {
        name: string;
        bucket: BudgetBucket;
        limitAmount: number;
      }[];
      lifeStage?:
        | "student"
        | "young_professional"
        | "family"
        | "retiree"
        | null;
      skipPlanValidation?: boolean;
      /** How the person is paid. Sent before the month, because the server copies it onto new months. */
      pay?: ProfilePay;
    }) => {
      if (!userId) return;
      const latestState = await loadBudgetState(userId);
      const current =
        latestState ??
        useBudgetStore.getState().state ??
        createEmptyBudgetState(userId);
      const now = new Date();
      const { start, end } = computePaydayCycle(now, paydayDay);

      const startDateStr = toISODate(start);
      const endDateStr = toISODate(end);
      const existingCycle = current.cycles.find(
        (c) => c.startDate === startDateStr && c.endDate === endDateStr,
      );

      const cycleId = existingCycle ? existingCycle.id : uuidv4();
      const createdAt = existingCycle
        ? existingCycle.createdAt
        : new Date().toISOString();

      const cycle: BudgetCycle = {
        id: cycleId,
        userId,
        startDate: startDateStr,
        endDate: endDateStr,
        paydayDay,
        needsPct,
        wantsPct,
        savingsPct,
        rolloverFromPrevious: existingCycle?.rolloverFromPrevious ?? {
          needs: 0,
          wants: 0,
          savings: 0,
        },
        reallocationApplied: existingCycle?.reallocationApplied ?? false,
        ...(existingCycle
          ? cyclePay(existingCycle.incomeTarget && (variablePayTarget(pay) ?? existingCycle.incomeTarget), existingCycle.carriedInConfirmed)
          : cyclePay(variablePayTarget(pay))),
        createdAt,
        updatedAt: new Date().toISOString(),
      };

      const seedMode: BudgetSeedMode =
        seedModeParam ??
        (shouldSeedCategories === false ? "none" : "full");

      const recurringSnap =
        useRecurringExpensesStore.getState().recurringExpenses;
      const planSources = planningIncomeSources(current.incomeSources, cycle);
      const { disposableIncome } = getMonthlyDisposableIncome(
        planSources,
        recurringSnap,
        taxConfig ?? undefined,
      );

      const mergedFixed: Record<string, number> = {
        ...(fixedAmountsByCategory ?? {}),
      };
      for (const exp of filterEffectiveRecurringExpenses(
        recurringSnap,
        new Date(),
      )) {
        if (!exp.autoAllocate) continue;
        const monthly = toMonthlyEquivalentAmount(exp.amount, exp.frequency);
        if (monthly <= 0) continue;
        const key = exp.name.trim();
        if (!key) continue;
        mergedFixed[key] = (mergedFixed[key] ?? 0) + monthly;
      }

      const generatedCategories =
        seedMode === "none"
          ? []
          : buildSetupBudgetCategories({
              userId,
              cycleId,
              createdAt,
              needsPct,
              wantsPct,
              savingsPct,
              seedMode,
              interests: interests ?? current.prefs?.interests,
              fixedAmountsByCategory,
              customCategories,
              lifeStage,
              disposableIncome,
              mergedFixed,
              state: { ...current, incomeSources: planSources },
              skipValidation: skipPlanValidation,
              taxConfig: taxConfig ?? undefined,
            });
      const categoryPool = new Map<string, BudgetCategory[]>();
      for (const existing of current.categories.filter((category) => category.cycleId === cycleId)) {
        const key = `${existing.bucket}:${existing.name.trim().toLowerCase()}`;
        categoryPool.set(key, [...(categoryPool.get(key) ?? []), existing]);
      }
      const categories = generatedCategories.map((category) => {
        const key = `${category.bucket}:${category.name.trim().toLowerCase()}`;
        const existing = categoryPool.get(key)?.shift();
        return existing
          ? { ...category, id: existing.id, createdAt: existing.createdAt, icon: existing.icon ?? category.icon }
          : category;
      });
      const retainedCategoryIds = new Set(categories.map((category) => category.id));
      const archivedCategories = current.categories
        .filter((category) => category.cycleId === cycleId && !retainedCategoryIds.has(category.id))
        .map((category) => ({ ...category, isArchived: true, updatedAt: createdAt }));
      const cycleCategories = [...categories, ...archivedCategories];

      const next: BudgetState = {
        ...current,
        prefs: {
          ...current.prefs,
          paydayDay,
          ...(Array.isArray(interests) ? { interests } : {}),
          ...(lifeStage != null ? { lifeStage } : {}),
          budgetEngineMode: normalizeBudgetEngineMode(
            current.prefs?.budgetEngineMode ?? null,
          ),
          budgetEnforcement: normalizeBudgetEnforcement(
            current.prefs?.budgetEnforcement ?? DEFAULT_BUDGET_ENFORCEMENT,
          ),
        },
        cycles: [cycle, ...current.cycles.filter((c) => c.id !== cycleId)],
        categories: [...cycleCategories, ...current.categories.filter((c) => c.cycleId !== cycleId)],
      };
      const intents: Omit<BudgetMutation, "retryCount">[] = [
        {
          id: makeQueueId(), userId, createdAt, kind: "upsert_profile",
          payload: {
            id: userId,
            payday_day: paydayDay,
            enable_auto_reallocation: isAutoApplySafeRules(current.prefs?.budgetEngineMode ?? null),
            ...(Array.isArray(interests) ? { interests } : {}),
            ...(pay ?? {}),
            local_prefs: {
              ...(next.prefs.lifeStage !== current.prefs.lifeStage ? { lifeStage: next.prefs.lifeStage ?? null } : {}),
              ...(next.prefs.budgetEngineMode !== current.prefs.budgetEngineMode ? { budgetEngineMode: next.prefs.budgetEngineMode } : {}),
              ...(next.prefs.budgetEnforcement !== current.prefs.budgetEnforcement ? { budgetEnforcement: next.prefs.budgetEnforcement } : {}),
            },
          },
        },
        {
          id: makeQueueId(), userId, createdAt, kind: "upsert_cycle",
          payload: {
            id: cycle.id, user_id: userId, start_date: cycle.startDate, end_date: cycle.endDate,
            payday_day: paydayDay, needs_pct: needsPct, wants_pct: wantsPct, savings_pct: savingsPct,
            rollover_from_previous: cycle.rolloverFromPrevious,
            created_at: cycle.createdAt, updated_at: cycle.updatedAt,
            ...cyclePayPayload(cycle),
          },
        },
        ...cycleCategories.map((cat) => ({
          id: makeQueueId(), userId, createdAt: cat.createdAt, kind: "upsert_category" as const,
          payload: { ...categoryToPayload(cat), intent_uuid: uuidv4() },
        })),
      ];
      const queued = await commitBudgetMutations(userId, intents, next);
      await refreshQueue();
      let syncError: string | undefined;
      for (const mutation of queued) {
        try {
          const result = await trySyncMutation(userId, mutation);
          if (!result.ok) syncError ??= result.error;
        } catch (error) {
          syncError ??= error instanceof Error ? error.message : "Budget setup is saved locally and queued for sync.";
        }
      }
      await refreshQueue();
      return { mutationIds: queued.map((mutation) => mutation.id), syncError };
    },
    [refreshQueue, taxConfig, userId],
  );

  /**
   * Compute new cycle preview (rollover + destinations + cycle options) WITHOUT creating.
   * Use this to show the modal before creation. Returns null only when no prev cycle or no income.
   */
  const computeNewCyclePreview = useCallback((): {
    rollover: { needs: number; wants: number; savings: number };
    savingsCategories: { id: string; name: string }[];
    nextCycleStart: string;
    nextCycleEnd: string;
    durationDays: number;
    durationUnit: "days" | "months";
    durationMonths?: number;
    paydayDay: number;
  } | null => {
    if (!userId) return null;
    const current =
      useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
    const prevCycle = activeCycle ?? current.cycles[0];
    if (!prevCycle) return null;
    // Money left from varying pay stays in the budget, so there is nothing to share out.
    if (prevCycle.incomeMode === "variable") return null;

    const monthlyNetIncome = getMonthlyNetIncome(
      current.incomeSources,
      taxConfig ?? undefined,
    );
    if (monthlyNetIncome <= 0) return null;

    const recurringSnap =
      useRecurringExpensesStore.getState().recurringExpenses;
    const { disposableIncome } = getMonthlyDisposableIncome(
      current.incomeSources,
      recurringSnap,
      taxConfig ?? undefined,
    );
    const cycleDisposableIncome = prorateMonthlyIncomeForCycle(
      disposableIncome,
      prevCycle.startDate,
      prevCycle.endDate,
    );

    const previousCycleAggregate = cycleAggregates[prevCycle.id];
      if (aggregateMutationItems.length > 0 || hasPendingBudgetAggregateMutation() || hasPendingBudgetIncomeMutation() || !current.historyCoverage?.revision ||
        previousCycleAggregate?.revision !== current.historyCoverage.revision ||
        (previousCycleAggregate.status !== "exact" && previousCycleAggregate.status !== "empty") ||
        !previousCycleAggregate.value) return null;
    const totalSpent = previousCycleAggregate.value.total;
    const exactTotalSpent = previousCycleAggregate.value.exactTotal ?? String(totalSpent);
    const rolloverAmount = calculateRolloverAmount(cycleDisposableIncome, exactTotalSpent);
    if (rolloverAmount <= 0) return null;

    const rollover = {
      needs: 0,
      wants: 0,
      savings: rolloverAmount,
    };
    const totalRollover = rollover.savings;

    const prevCategories = current.categories.filter(
      (c) => c.cycleId === prevCycle.id && !c.isArchived,
    );
    const savingsCats = prevCategories.filter((c) => c.bucket === "savings");
    const savingsCategories =
      totalRollover > 0 && savingsCats.length > 0
        ? savingsCats.map((c) => ({ id: uuidv4(), name: c.name }))
        : [];

    const durationDays =
      Math.round(
        (new Date(prevCycle.endDate).getTime() -
          new Date(prevCycle.startDate).getTime()) /
          86400000,
      ) + 1;
    const useMonths = durationDays > 14;
    const { start, end } = computeNextCycleFromPrevious(
      prevCycle.startDate,
      prevCycle.endDate,
      useMonths,
    );
    const actualDurationDays =
      Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    const durationMonths = useMonths
      ? Math.max(1, Math.round(durationDays / 30.44))
      : undefined;

    return {
      rollover,
      savingsCategories,
      nextCycleStart: toISODate(start),
      nextCycleEnd: toISODate(end),
      durationDays: actualDurationDays,
      durationUnit: useMonths ? ("months" as const) : ("days" as const),
      durationMonths: useMonths ? durationMonths : undefined,
      paydayDay: prevCycle.paydayDay,
    };
  }, [activeCycle, aggregateMutationItems.length, cycleAggregates, state, taxConfig, userId]);

  /**
   * Create cycle + categories with rollover baked into savings limits.
   * Call this after user confirms in the modal.
   * overrides.durationDays and overrides.paydayDay let the user edit before creating.
   */
  const createNewCycleFromPreview = useCallback(
    async (
      preview: {
        rollover: { needs: number; wants: number; savings: number };
        savingsCategories: { id: string; name: string }[];
        nextCycleStart: string;
        nextCycleEnd: string;
        durationDays: number;
        durationUnit?: "days" | "months";
        durationMonths?: number;
        paydayDay: number;
      },
      allocations: Record<string, number>,
      overrides?: {
        durationDays?: number;
        durationMonths?: number;
        paydayDay?: number;
      },
    ): Promise<{ newCycleId: string } | null> => {
      if (!userId) return null;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const prevCycle = activeCycle ?? current.cycles[0];
      if (!prevCycle) return null;

      const revision = current.historyCoverage?.revision;
      const previousCycleAggregate = cycleAggregates[prevCycle.id];
      if (aggregateMutationItems.length > 0 || hasPendingBudgetAggregateMutation() || hasPendingBudgetIncomeMutation() || !revision ||
          previousCycleAggregate?.revision !== revision ||
          (previousCycleAggregate.status !== "exact" && previousCycleAggregate.status !== "empty") ||
          !previousCycleAggregate.value) {
        throw new Error("Exact spending totals are unavailable. Refresh the budget before creating the next cycle.");
      }
      let totalSpent = previousCycleAggregate.value.total;
      let exactTotalSpent = previousCycleAggregate.value.exactTotal ?? String(totalSpent);
      const expectedIncomeRevision = await readBudgetRolloverIncomeRevision();
      try {
        const fresh = await readBudgetCycleTotals([prevCycle.id], revision);
        const durableQueue = await loadBudgetQueue(userId);
        const latest = useBudgetStore.getState();
        if (hasPendingBudgetAggregateMutation() || latest.userId !== userId ||
            hasBudgetAggregateMutation(durableQueue.items) || durableQueue.items.some((item) => BUDGET_INCOME_MUTATION_KINDS.has(item.kind)) ||
            latest.state?.historyCoverage?.revision !== revision) {
          throw new Error("Budget spending changed while verifying the rollover.");
        }
        totalSpent = fresh.cycles[0].total;
        exactTotalSpent = fresh.cycles[0].exactTotal ?? String(totalSpent);
      } catch {
        void hydrateFromRemote({ force: true }).catch(() => undefined);
        throw new Error("Spending could not be verified. Refresh the budget and review the rollover again.");
      }

      const monthlyNetIncome = getMonthlyNetIncome(
        current.incomeSources,
        taxConfig ?? undefined,
      );
      if (monthlyNetIncome <= 0) return null;

      const recurringSnap = useRecurringExpensesStore.getState().recurringExpenses;
      const { disposableIncome } = getMonthlyDisposableIncome(
        current.incomeSources,
        recurringSnap,
        taxConfig ?? undefined,
      );
      const cycleDisposableIncome = prorateMonthlyIncomeForCycle(
        disposableIncome,
        prevCycle.startDate,
        prevCycle.endDate,
      );
      const normalizedDisposableIncome = roundMoneyExact(cycleDisposableIncome);
      const rollover = {
        needs: 0,
        wants: 0,
        savings: calculateRolloverAmount(cycleDisposableIncome, exactTotalSpent),
      };
      if (Math.abs(rollover.savings - preview.rollover.savings) > 0.01) {
        throw new Error("Spending changed after this preview. Review the updated rollover before continuing.");
      }
      const savingsIdByName = new Map<string, string>();
      preview.savingsCategories.forEach((s) =>
        savingsIdByName.set(s.name, s.id),
      );

      const paydayDay = overrides?.paydayDay ?? preview.paydayDay;
      const start = new Date(preview.nextCycleStart);
      let end: Date;
      const useMonths =
        overrides?.durationMonths != null ||
        (preview.durationUnit === "months" &&
          (preview.durationMonths ?? 0) >= 1);
      const monthsVal =
        overrides?.durationMonths ?? preview.durationMonths ?? 1;
      if (useMonths) {
        const periodEnd = addMonths(start, Math.max(1, monthsVal));
        end = new Date(periodEnd);
        end.setDate(end.getDate() - 1);
      } else {
        const durationDays = overrides?.durationDays ?? preview.durationDays;
        end = new Date(start);
        end.setDate(end.getDate() + Math.max(1, durationDays) - 1);
      }

      const baseTime = Date.now();
      const cycleId = uuidv4();
      const cycleCreatedAt = new Date(baseTime - 1).toISOString();
      const cycle: BudgetCycle = {
        id: cycleId,
        userId,
        startDate: toISODate(start),
        endDate: toISODate(end),
        paydayDay,
        needsPct: prevCycle.needsPct,
        wantsPct: prevCycle.wantsPct,
        savingsPct: prevCycle.savingsPct,
        rolloverFromPrevious: rollover,
        reallocationApplied: false,
        ...nextCyclePay(userId, prevCycle),
        createdAt: cycleCreatedAt,
        updatedAt: cycleCreatedAt,
      };

      const prevCategories = current.categories.filter(
        (c) => c.cycleId === prevCycle.id && !c.isArchived,
      );
      const catCreatedAt = new Date(baseTime).toISOString();
      const categories: BudgetCategory[] = prevCategories.map((cat, idx) => {
        const newId =
          cat.bucket === "savings"
            ? (savingsIdByName.get(cat.name) ?? uuidv4())
            : uuidv4();
        const add = cat.bucket === "savings" ? (allocations[newId] ?? 0) : 0;
        return {
          ...cat,
          id: newId,
          cycleId,
          limitAmount: cat.limitAmount + add,
          createdAt: new Date(baseTime + idx + 1).toISOString(),
          updatedAt: catCreatedAt,
        };
      });

      const next: BudgetState = {
        ...current,
        cycles: [cycle, ...current.cycles],
        categories: [
          ...categories,
          ...current.categories.filter((c) => c.cycleId !== cycleId),
        ],
      };
      const cyclePayload = {
        id: cycle.id,
        user_id: userId,
        start_date: cycle.startDate,
        end_date: cycle.endDate,
        payday_day: paydayDay,
        needs_pct: cycle.needsPct,
        wants_pct: cycle.wantsPct,
        savings_pct: cycle.savingsPct,
        rollover_from_previous: rollover,
      };
      const queued = await commitBudgetMutations(userId, [
        {
          id: makeQueueId(), userId, createdAt: cycle.createdAt, kind: "upsert_cycle",
          payload: { ...cyclePayload, ...cyclePayPayload(cycle), created_at: cycle.createdAt, updated_at: cycle.updatedAt },
        },
        ...categories.map((cat) => ({
          id: makeQueueId(), userId, createdAt: cat.createdAt, kind: "upsert_category" as const,
          payload: { ...categoryToPayload(cat), intent_uuid: uuidv4() },
        })),
      ], next);
      await refreshQueue();
      for (const mutation of queued) {
        const result = await trySyncMutation(userId, mutation);
        if (!result.ok) throw new Error(result.error ?? "Failed to sync budget cycle or categories");
      }
      await refreshQueue();

      if (rollover.savings > 0) {
        const rolloverRevision = await readBudgetHistoryRevision();
        const verifiedTotals = await readBudgetCycleTotals([prevCycle.id], rolloverRevision);
        const verifiedAmount = calculateRolloverAmount(cycleDisposableIncome, verifiedTotals.cycles[0].exactTotal ?? String(verifiedTotals.cycles[0].total));
        if (Math.abs(verifiedAmount - rollover.savings) > 0.001) {
          throw new Error("Budget spending changed while saving the rollover. Review the updated amount before continuing.");
        }
        await useVaultStore.getState().addCycleRolloverDeposit({
          userId,
          sourceCycleId: prevCycle.id,
          amount: verifiedAmount,
          note: `Cycle ${prevCycle.startDate} – ${prevCycle.endDate}`,
          expectedHistoryRevision: rolloverRevision,
          expectedIncomeRevision,
          disposableIncome: normalizedDisposableIncome,
        });
        if (Platform.OS !== "web") {
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          ).catch(() => undefined);
        }
      }

      return { newCycleId: cycleId };
    },
    [activeCycle, aggregateMutationItems.length, cycleAggregates, hydrateFromRemote, persistState, state, taxConfig, userId, refreshQueue],
  );

  /**
   * Create new cycle immediately (no rollover modal). For no-rollover or no-savings-cats case.
   */
  const createNewCycleImmediate = useCallback(async () => {
    if (!userId) return null;
    const current =
      useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
    const prevCycle = activeCycle ?? current.cycles[0];
    if (!prevCycle) return null;

    const revision = current.historyCoverage?.revision;
    const previousCycleAggregate = cycleAggregates[prevCycle.id];
    if (aggregateMutationItems.length > 0 || hasPendingBudgetAggregateMutation() || hasPendingBudgetIncomeMutation() || !revision ||
        previousCycleAggregate?.revision !== revision ||
        (previousCycleAggregate.status !== "exact" && previousCycleAggregate.status !== "empty") ||
        !previousCycleAggregate.value) {
      throw new Error("Exact spending totals are unavailable. Refresh the budget before creating the next cycle.");
    }
    let totalSpent = previousCycleAggregate.value.total;
    let exactTotalSpent = previousCycleAggregate.value.exactTotal ?? String(totalSpent);
    const expectedIncomeRevision = await readBudgetRolloverIncomeRevision();
    try {
      const fresh = await readBudgetCycleTotals([prevCycle.id], revision);
      const durableQueue = await loadBudgetQueue(userId);
      const latest = useBudgetStore.getState();
      if (hasPendingBudgetAggregateMutation() || latest.userId !== userId ||
          hasBudgetAggregateMutation(durableQueue.items) || durableQueue.items.some((item) => BUDGET_INCOME_MUTATION_KINDS.has(item.kind)) ||
          latest.state?.historyCoverage?.revision !== revision) {
        throw new Error("Budget spending changed while verifying the rollover.");
      }
      totalSpent = fresh.cycles[0].total;
      exactTotalSpent = fresh.cycles[0].exactTotal ?? String(totalSpent);
    } catch {
      void hydrateFromRemote({ force: true }).catch(() => undefined);
      throw new Error("Spending could not be verified. Refresh the budget before creating the next cycle.");
    }

    const prevCategories = current.categories.filter(
      (c) => c.cycleId === prevCycle.id && !c.isArchived,
    );

    const baseTime = Date.now();
    const cycleId = uuidv4();
    const cycleCreatedAt = new Date(baseTime - 1).toISOString();
    const recurringSnap =
      useRecurringExpensesStore.getState().recurringExpenses;
    const { disposableIncome } = getMonthlyDisposableIncome(
      current.incomeSources,
      recurringSnap,
      taxConfig ?? undefined,
    );
    const cycleDisposableIncome = prorateMonthlyIncomeForCycle(
      disposableIncome,
      prevCycle.startDate,
      prevCycle.endDate,
    );
    const normalizedDisposableIncome = roundMoneyExact(cycleDisposableIncome);
    const rollover = {
      needs: 0,
      wants: 0,
      savings: prevCycle.incomeMode === "variable" ? 0 : calculateRolloverAmount(cycleDisposableIncome, exactTotalSpent),
    };

    const paydayDay = prevCycle.paydayDay;
    const durationDays =
      Math.round(
        (new Date(prevCycle.endDate).getTime() -
          new Date(prevCycle.startDate).getTime()) /
          86400000,
      ) + 1;
    const useMonths = durationDays > 14;
    const { start, end } = computeNextCycleFromPrevious(
      prevCycle.startDate,
      prevCycle.endDate,
      useMonths,
    );

    const cycle: BudgetCycle = {
      id: cycleId,
      userId,
      startDate: toISODate(start),
      endDate: toISODate(end),
      paydayDay,
      needsPct: prevCycle.needsPct,
      wantsPct: prevCycle.wantsPct,
      savingsPct: prevCycle.savingsPct,
      rolloverFromPrevious: rollover,
      reallocationApplied: false,
      ...nextCyclePay(userId, prevCycle),
      createdAt: cycleCreatedAt,
      updatedAt: cycleCreatedAt,
    };

    const catCreatedAt = new Date(baseTime).toISOString();
    const categories: BudgetCategory[] = prevCategories.map((cat, idx) => ({
      ...cat,
      id: uuidv4(),
      cycleId,
      createdAt: new Date(baseTime + idx + 1).toISOString(),
      updatedAt: catCreatedAt,
    }));

    const next: BudgetState = {
      ...current,
      cycles: [cycle, ...current.cycles],
      categories: [
        ...categories,
        ...current.categories.filter((c) => c.cycleId !== cycleId),
      ],
    };
    const cyclePayload = {
      id: cycle.id,
      user_id: userId,
      start_date: cycle.startDate,
      end_date: cycle.endDate,
      payday_day: paydayDay,
      needs_pct: cycle.needsPct,
      wants_pct: cycle.wantsPct,
      savings_pct: cycle.savingsPct,
      rollover_from_previous: rollover,
    };
    const queued = await commitBudgetMutations(userId, [
      {
        id: makeQueueId(), userId, createdAt: cycle.createdAt, kind: "upsert_cycle",
        payload: { ...cyclePayload, ...cyclePayPayload(cycle), created_at: cycle.createdAt, updated_at: cycle.updatedAt },
      },
      ...categories.map((cat) => ({
        id: makeQueueId(), userId, createdAt: cat.createdAt, kind: "upsert_category" as const,
        payload: { ...categoryToPayload(cat), intent_uuid: uuidv4() },
      })),
    ], next);
    await refreshQueue();
    for (const mutation of queued) {
      const result = await trySyncMutation(userId, mutation);
      if (!result.ok) throw new Error(result.error ?? "Failed to sync budget cycle or categories");
    }
    await refreshQueue();

    if (rollover.savings > 0) {
      const rolloverRevision = await readBudgetHistoryRevision();
      const verifiedTotals = await readBudgetCycleTotals([prevCycle.id], rolloverRevision);
      const verifiedAmount = calculateRolloverAmount(cycleDisposableIncome, verifiedTotals.cycles[0].exactTotal ?? String(verifiedTotals.cycles[0].total));
      if (Math.abs(verifiedAmount - rollover.savings) > 0.001) {
        throw new Error("Budget spending changed while saving the rollover. Review the updated amount before continuing.");
      }
      await useVaultStore.getState().addCycleRolloverDeposit({
        userId,
        sourceCycleId: prevCycle.id,
        amount: verifiedAmount,
        note: `Cycle ${prevCycle.startDate} – ${prevCycle.endDate}`,
        expectedHistoryRevision: rolloverRevision,
        expectedIncomeRevision,
        disposableIncome: normalizedDisposableIncome,
      });
      if (Platform.OS !== "web") {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => undefined);
      }
    }

    return { newCycleId: cycleId };
  }, [activeCycle, aggregateMutationItems.length, cycleAggregates, hydrateFromRemote, persistState, state, taxConfig, userId, refreshQueue]);

  const addIncomeSource = useCallback(
    async ({
      name,
      type,
      amount,
      applyDeductions,
    }: {
      name: string;
      type: IncomeSourceType;
      amount: number;
      applyDeductions: boolean;
    }) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const now = new Date().toISOString();
      const existingPrimary = findPrimaryIncomeSource(current.incomeSources);
      const reusingPrimary =
        !!existingPrimary && isPrimaryIncomeCandidate(name, type);
      const resolvedType: IncomeSourceType = reusingPrimary ? "primary" : type;
      const source: IncomeSource = {
        id: reusingPrimary ? existingPrimary!.id : uuidv4(),
        userId,
        name:
          name.trim() ||
          (reusingPrimary ? existingPrimary!.name : "Income"),
        type: resolvedType,
        amount: Math.max(0, amount),
        applyDeductions:
          resolvedType === "primary" ? applyDeductions : false,
        createdAt: reusingPrimary
          ? existingPrimary!.createdAt
          : now,
        updatedAt: now,
      };

      const nextIncomeSources = reusingPrimary
        ? current.incomeSources.map((s) =>
            s.id === existingPrimary!.id ? source : s,
          )
        : [source, ...current.incomeSources];
      const tempState: BudgetState = {
        ...current,
        incomeSources: nextIncomeSources,
      };
      const recalculated = recalculateBudgetFromAllocations(
        tempState,
        budgetRecalcOptions(taxConfig),
      );
      const nextCategories = recalculated.categories;
      const activeCycleId = activeCycle?.id ?? current.cycles[0]?.id;

      const next: BudgetState = {
        ...current,
        incomeSources: nextIncomeSources,
        categories: nextCategories,
      };
      const writes: Omit<BudgetMutation, "retryCount">[] = [{
        id: makeQueueId(), userId, createdAt: now, kind: "upsert_income_source",
        payload: {
          id: source.id, user_id: userId, name: source.name, type: source.type,
          amount: source.amount, apply_deductions: source.applyDeductions,
          created_at: source.createdAt, updated_at: source.updatedAt,
        },
      }];
      const categoriesToSync = getCategoriesToSync(current, next);
      if (activeCycleId && activeCycle) {
        writes.push(...categoriesToSync.map((category) => ({
          id: makeQueueId(), userId, createdAt: now, kind: "upsert_category" as const,
          payload: { ...categoryToPayload(category), intent_uuid: uuidv4() },
        })));
      }
      const queued = await commitBudgetMutations(userId, writes, next);
      await refreshQueue();
      syncQueuedInBackground(userId, queued);
      return { mutationIds: queued.map((mutation) => mutation.id) };
    },
    [
      activeCycle,
      budgetRecalcOptions,
      refreshQueue,
      state,
      syncQueuedInBackground,
      taxConfig,
      userId,
    ],
  );

  const updateIncomeSource = useCallback(
    async (
      incomeSourceId: string,
      patch: {
        name: string;
        type: IncomeSourceType;
        amount: number;
        applyDeductions: boolean;
      },
    ) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const now = new Date().toISOString();

      const updatedIncome = current.incomeSources.map((s) => {
        if (s.id !== incomeSourceId) return s;
        return {
          ...s,
          name: patch.name.trim() || s.name,
          type: patch.type,
          amount: Math.max(0, patch.amount),
          applyDeductions:
            patch.type === "primary" ? patch.applyDeductions : false,
          updatedAt: now,
        };
      });

      const tempState: BudgetState = {
        ...current,
        incomeSources: updatedIncome,
      };
      const recalculated = recalculateBudgetFromAllocations(
        tempState,
        budgetRecalcOptions(taxConfig),
      );
      const nextCategories = recalculated.categories;
      const activeCycleId = activeCycle?.id ?? current.cycles[0]?.id;

      const next: BudgetState = {
        ...current,
        incomeSources: updatedIncome,
        categories: nextCategories,
      };
      const src = updatedIncome.find((s) => s.id === incomeSourceId);
      if (!src) return;
      const writes: Omit<BudgetMutation, "retryCount">[] = [{
        id: makeQueueId(), userId, createdAt: now, kind: "upsert_income_source",
        payload: {
          id: src.id, user_id: userId, name: src.name, type: src.type,
          amount: src.amount, apply_deductions: src.applyDeductions,
          created_at: src.createdAt, updated_at: src.updatedAt,
        },
      }];
      const categoriesToSync = getCategoriesToSync(current, next);
      if (activeCycleId && activeCycle) {
        writes.push(...categoriesToSync.map((category) => ({
          id: makeQueueId(), userId, createdAt: now, kind: "upsert_category" as const,
          payload: { ...categoryToPayload(category), intent_uuid: uuidv4() },
        })));
      }
      const queued = await commitBudgetMutations(userId, writes, next);
      await refreshQueue();
      syncQueuedInBackground(userId, queued);
      return {
        mutationIds: queued.map((mutation) => mutation.id),
      };
    },
    [
      activeCycle,
      budgetRecalcOptions,
      refreshQueue,
      state,
      taxConfig,
      trySyncMutation,
      userId,
      syncQueuedInBackground,
    ],
  );

  const deleteIncomeSource = useCallback(
    async (incomeSourceId: string) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const activeCycleId = activeCycle?.id ?? current.cycles[0]?.id;

      const nextIncome = current.incomeSources.filter(
        (s) => s.id !== incomeSourceId,
      );

      const tempState: BudgetState = {
        ...current,
        incomeSources: nextIncome,
      };
      const recalculated = recalculateBudgetFromAllocations(
        tempState,
        budgetRecalcOptions(taxConfig),
      );
      const nextCategories = recalculated.categories;

      const next: BudgetState = {
        ...current,
        incomeSources: nextIncome,
        categories: nextCategories,
      };
      const now = new Date().toISOString();
      const writes: Omit<BudgetMutation, "retryCount">[] = [{
        id: makeQueueId(), userId, createdAt: now, kind: "delete_income_source",
        payload: { id: incomeSourceId, user_id: userId },
      }];
      const categoriesToSync = getCategoriesToSync(current, next);
      if (activeCycleId && activeCycle) {
        writes.push(...categoriesToSync.map((category) => ({
          id: makeQueueId(), userId, createdAt: now, kind: "upsert_category" as const,
          payload: { ...categoryToPayload(category), intent_uuid: uuidv4() },
        })));
      }
      const queued = await commitBudgetMutations(userId, writes, next);
      await refreshQueue();
      syncQueuedInBackground(userId, queued);
    },
    [
      activeCycle,
      budgetRecalcOptions,
      refreshQueue,
      state,
      taxConfig,
      trySyncMutation,
      userId,
      syncQueuedInBackground,
      syncQueuedInBackground,
    ],
  );

  const addTransaction = useCallback(
    async ({
      bucket,
      categoryId,
      amount,
      note,
      occurredAt,
      debtId,
      id,
      cycleId: requestedCycleId,
    }: {
      bucket: BudgetBucket;
      categoryId?: string | null;
      amount: number;
      note?: string;
      occurredAt?: Date;
      debtId?: string | null;
      /** Stable ID for a saved draft, so a retry cannot create a second expense. */
      id?: string;
      /** Cycle the draft was written in; defaults to the active one. */
      cycleId?: string;
    }) => {
      if (!userId) return { mutationId: null };
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const cycleId = requestedCycleId ?? activeCycle?.id ?? current.cycles[0]?.id;
      if (!cycleId) {
        return { mutationId: null };
      }
      const now = new Date().toISOString();
      const tx: BudgetTransaction = {
        id: id ?? uuidv4(),
        userId,
        cycleId,
        bucket,
        categoryId: categoryId ?? null,
        amount: Math.max(0, amount),
        note: note?.trim() ? note.trim() : undefined,
        occurredAt: (occurredAt ?? new Date()).toISOString(),
        source: "manual",
        debtId: debtId ?? null,
        createdAt: now,
      };

      const wouldExceedNeeds = (() => {
        if (bucket !== "needs" || !categoryId) return false;
        const category = current.categories.find((c) => c.id === categoryId);
        if (!category) return false;
        if (category.limitAmount <= 0) return false;
        const aggregate = cycleAggregates[cycleId];
        if (aggregateMutationItems.length > 0 || hasPendingBudgetAggregateMutation() || !current.historyCoverage?.revision ||
            aggregate?.revision !== current.historyCoverage.revision ||
            (aggregate.status !== "exact" && aggregate.status !== "empty") || !aggregate.value) return false;
        const spent = aggregate.value.categories.find((item) =>
          item.bucket === "needs" && item.categoryId === categoryId,
        )?.amount ?? 0;
        return spent + tx.amount > category.limitAmount;
      })();

      const mutationId = makeQueueId();
      const optimisticState: BudgetState = {
        ...current,
        transactions: [tx, ...current.transactions.filter((item) => item.id !== tx.id)],
      };

      await commitAndTry({
        id: mutationId,
        userId,
        createdAt: now,
        kind: "insert_transaction",
        payload: {
          intent_uuid: id ?? uuidv4(),
          id: tx.id,
          user_id: userId,
          cycle_id: tx.cycleId,
          bucket: tx.bucket,
          category_id: tx.categoryId,
          amount: tx.amount,
          note: tx.note ?? null,
          occurred_at: tx.occurredAt,
          source: tx.source,
          debt_id: tx.debtId ?? null,
        },
      }, optimisticState);

      // Audit logging is a network write that never affects the saved expense; do not hold the save open for it.
      void logActivity({
        userId,
        cycleId,
        actionType: "transaction_added",
        entityType: "transaction",
        entityId: tx.id,
        intendedAmount: tx.amount,
        metadata: { bucket, categoryId: categoryId ?? null },
      });

      if (wouldExceedNeeds) {
        try {
          await Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
          );
        } catch {
          // ignore
        }
      }

      return { wouldExceedNeeds, mutationId };
    },
    [activeCycle?.id, aggregateMutationItems.length, cycleAggregates, commitAndTry, state, userId],
  );

  const updateTransactionOnce = useCallback(
    async (
      id: string,
      updates: {
        bucket: BudgetBucket;
        categoryId?: string | null;
        amount: number;
        note?: string;
        occurredAt?: string;
        /** Version of the row the user was looking at. */
        expectedVersion?: number;
        /** The row the user was editing (from the list), used when the ledger is not local. */
        seenRow?: BudgetTransaction;
      },
    ) => {
      if (!userId) return { syncError: "Sign in again to save your change." };
      const current = selectMutationBase(
        useBudgetStore.getState().state,
        await loadBudgetState(userId),
      );
      const existing = await resolveBudgetTransactionForMutation(userId, id, current.transactions, updates.seenRow);

      const now = new Date().toISOString();
      const updated: BudgetTransaction = {
        ...existing,
        bucket: updates.bucket,
        categoryId: updates.categoryId ?? null,
        amount: Math.max(0, updates.amount),
        note: updates.note?.trim() ? updates.note.trim() : undefined,
        occurredAt: updates.occurredAt ?? existing.occurredAt,
      };
      const expectedVersion = updates.expectedVersion ?? existing.version;
      if (expectedVersion !== undefined) updated.version = expectedVersion + 1;
      const optimisticState: BudgetState = {
        ...current,
        transactions: [updated, ...current.transactions.filter((item) => item.id !== updated.id)],
      };

      await commitAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "update_transaction",
        payload: {
          intent_uuid: uuidv4(),
          id: updated.id,
          user_id: userId,
          cycle_id: updated.cycleId,
          bucket: updated.bucket,
          category_id: updated.categoryId,
          amount: updated.amount,
          // Only for totals on this phone while the edit waits. budgetSync never sends it.
          previous_amount: existing.amount,
          note: updated.note ?? null,
          occurred_at: updated.occurredAt,
          source: updated.source,
          debt_id: updated.debtId ?? null,
          created_at: updated.createdAt,
          ...(expectedVersion !== undefined ? { expected_version: expectedVersion } : {}),
        },
      }, optimisticState);
      return { saved: true as const };
    },
    [commitAndTry, state, userId],
  );

  // A stale base makes the commit guard refuse before anything is queued, so a
  // retry re-reads the persisted state.
  const updateTransaction = useCallback(
    (...args: Parameters<typeof updateTransactionOnce>) =>
      retryOnStateRevisionChange(
        () => updateTransactionOnce(...args),
        3,
        () => useBudgetStore.getState().reload(),
      ),
    [updateTransactionOnce],
  );

  const deleteTransactionOnce = useCallback(
    async (id: string, seenVersion?: number, seenRow?: BudgetTransaction) => {
      if (!userId) return;
      const current = selectMutationBase(
        useBudgetStore.getState().state,
        await loadBudgetState(userId),
      );
      const existing = await resolveBudgetTransactionForMutation(userId, id, current.transactions, seenRow);
      const optimisticState: BudgetState = {
        ...current,
        transactions: current.transactions.filter((item) => item.id !== existing.id),
      };

      const now = new Date().toISOString();
      // Version the user saw; the server refuses to delete a newer one.
      const expectedVersion = seenVersion ?? existing.version;
      await commitAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "delete_transaction",
        payload: {
          id, user_id: userId, intent_uuid: uuidv4(),
          // Keep a local-only copy so a failed, not-yet-applied delete can be
          // canceled without losing the expense. budgetSync never sends this
          // field to the server.
          local_transaction_snapshot: existing,
          ...(expectedVersion !== undefined ? { expected_version: expectedVersion } : {}),
        },
      }, optimisticState);
      return undefined;
    },
    [commitAndTry, state, userId],
  );

  const deleteTransaction = useCallback(
    (...args: Parameters<typeof deleteTransactionOnce>) =>
      retryOnStateRevisionChange(
        () => deleteTransactionOnce(...args),
        3,
        () => useBudgetStore.getState().reload(),
      ),
    [deleteTransactionOnce],
  );

  const addTransactions = useCallback<UseBudgetReturn["addTransactions"]>(
    (rows) => retryOnStateRevisionChange(
      async () => {
        const current = userId ? useBudgetStore.getState().state : null;
        const cycleId = activeCycle?.id ?? current?.cycles[0]?.id;
        if (!userId || !current || !cycleId) throw new Error("Set up a budget before adding expenses.");
        const now = new Date().toISOString();
        const transactions = rows.map((row): BudgetTransaction => ({
          id: row.id,
          userId,
          cycleId,
          bucket: row.bucket,
          categoryId: row.categoryId,
          amount: row.amount,
          note: row.note,
          occurredAt: row.occurredAt.toISOString(),
          source: "manual",
          debtId: null,
          createdAt: now,
        }));
        const ids = new Set(transactions.map((tx) => tx.id));
        const queued = await commitBudgetMutations(userId, transactions.map((tx) => ({
          id: makeQueueId(),
          userId,
          createdAt: now,
          kind: "insert_transaction" as const,
          payload: {
            intent_uuid: tx.id,
            id: tx.id,
            user_id: userId,
            cycle_id: cycleId,
            bucket: tx.bucket,
            category_id: tx.categoryId,
            amount: tx.amount,
            note: tx.note ?? null,
            occurred_at: tx.occurredAt,
            source: tx.source,
            debt_id: null,
          },
        })), {
          ...current,
          transactions: [...transactions, ...current.transactions.filter((tx) => !ids.has(tx.id))],
        });
        void refreshQueue().catch(() => undefined);
        syncQueuedInBackground(userId, queued);
      },
      3,
      () => useBudgetStore.getState().reload(),
    ),
    [activeCycle?.id, refreshQueue, syncQueuedInBackground, userId],
  );

  const addCategory = useCallback(
    async ({
      id,
      name,
      bucket,
      limitAmount = 0,
      icon,
    }: {
      id?: string;
      name: string;
      bucket: BudgetBucket;
      limitAmount?: number;
      icon?: import("../constants/categoryIcons").CategoryIconName;
    }) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const activeCycleId = activeCycle?.id ?? current.cycles[0]?.id;
      if (!activeCycleId) return;

      const cycleCats = current.categories.filter(
        (c) => c.cycleId === activeCycleId && c.bucket === bucket && !c.isArchived,
      );
      const nextSortOrder =
        cycleCats.length > 0
          ? Math.max(...cycleCats.map((c) => c.sortOrder)) + 1
          : 0;

      const now = new Date().toISOString();
      const normalizedName = name.trim() || "Custom";
      const isEmergencyCategory =
        bucket === "needs" && normalizedName.toLowerCase() === "emergency";
      const limit = isEmergencyCategory ? 0 : Math.max(0, limitAmount);
      const userSetLimit = !isEmergencyCategory && limit > 0;
      const newCat: BudgetCategory = {
        id: id ?? uuidv4(),
        userId,
        cycleId: activeCycleId,
        bucket,
        name: normalizedName,
        icon: icon ?? null,
        limitAmount: limit,
        isCustom: true,
        parentId: null,
        sortOrder: nextSortOrder,
        suggestedLimit: null,
        isArchived: false,
        manualOverride: userSetLimit,
        createdAt: now,
        updatedAt: now,
      };
      const optimisticState: BudgetState = {
        ...current,
        categories: [newCat, ...current.categories.filter((item) => item.id !== newCat.id)],
      };

      await commitAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "upsert_category",
        payload: { ...categoryToPayload(newCat), intent_uuid: uuidv4() },
      }, optimisticState);

      await logActivity({
        userId,
        cycleId: activeCycleId,
        actionType: "category_added",
        entityType: "category",
        entityId: newCat.id,
        intendedAmount: limit,
        metadata: { name: newCat.name, bucket },
      });
    },
    [activeCycle?.id, commitAndTry, state, userId],
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      if (!userId) return;
      const current = useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const optimisticState: BudgetState = {
        ...current,
        categories: current.categories.filter((item) => item.id !== categoryId),
        transactions: current.transactions.map((transaction) => transaction.categoryId === categoryId
          ? { ...transaction, categoryId: null }
          : transaction),
      };
      await commitAndTry({
        id: makeQueueId(),
        userId,
        createdAt: new Date().toISOString(),
        kind: "delete_category",
        payload: { id: categoryId, user_id: userId, intent_uuid: uuidv4() },
      }, optimisticState);
    },
    [commitAndTry, state, userId],
  );

  const deleteCategories = useCallback(
    async (categoryIds: string[]) => {
      if (!userId || categoryIds.length === 0) return;
      const now = new Date().toISOString();
      const queued = await commitBudgetMutations(userId, categoryIds.map((id) => ({
          id: makeQueueId(),
          userId,
          createdAt: now,
          kind: "delete_category",
          payload: { id, user_id: userId, intent_uuid: uuidv4() },
        })));
      await refreshQueue();
      syncQueuedInBackground(userId, queued);
    },
    [refreshQueue, state, syncQueuedInBackground, userId],
  );

  const updateCategoryLimit = useCallback(
    async (
      categoryId: string,
      nextLimitAmount: number,
      icon?: import("../constants/categoryIcons").CategoryIconName,
    ) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const now = new Date().toISOString();
      const category = current.categories.find((c) => c.id === categoryId);
      const isEmergencyCategory =
        category?.bucket === "needs" &&
        category?.name.trim().toLowerCase() === "emergency";
      const limit = isEmergencyCategory ? 0 : Math.max(0, nextLimitAmount);
      const nextCategories = current.categories.map((c) =>
        c.id === categoryId
          ? {
              ...c,
              limitAmount: limit,
              manualOverride: true,
              ...(icon !== undefined && { icon }),
              updatedAt: now,
            }
          : c,
      );
      const updated = nextCategories.find((c) => c.id === categoryId);
      if (!updated) return;
      const optimisticState: BudgetState = { ...current, categories: nextCategories };
      await commitAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "upsert_category",
        payload: { ...categoryToPayload(updated), intent_uuid: uuidv4() },
      }, optimisticState);
      await logActivity({
        userId,
        cycleId: updated.cycleId,
        actionType: "category_limit_updated",
        entityType: "category",
        entityId: categoryId,
        intendedAmount: limit,
        metadata: { name: updated.name, bucket: updated.bucket },
      });
    },
    [commitAndTry, state, userId],
  );

  const updateCycleDay = useCallback(
    async (nextPaydayDay: number) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const currentCycle = activeCycle ?? current.cycles[0];
      if (!currentCycle) return;

      // Varying-pay months start on a day every month has.
      const lastDay = currentCycle.incomeMode === "variable" ? 28 : 31;
      const day = Math.max(1, Math.min(lastDay, Math.floor(nextPaydayDay)));
      const { start, end } = computePaydayCycle(new Date(), day);
      const now = new Date().toISOString();

      const updatedCycle: BudgetCycle = {
        ...currentCycle,
        paydayDay: day,
        startDate: toISODate(start),
        endDate: toISODate(end),
        updatedAt: now,
      };

      const next: BudgetState = {
        ...current,
        prefs: { ...current.prefs, paydayDay: day },
        cycles: [
          updatedCycle,
          ...current.cycles.filter((c) => c.id !== currentCycle.id),
        ],
      };

      await persistState(next);

      // Persist to Supabase (offline-first)
      await enqueueAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "upsert_profile",
        payload: {
          id: userId,
          payday_day: day,
          enable_auto_reallocation: isAutoApplySafeRules(
            current.prefs?.budgetEngineMode ?? null,
          ),
          ...(Array.isArray(current.prefs.interests)
            ? { interests: current.prefs.interests }
            : {}),
        },
      });

      await enqueueAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "upsert_cycle",
        payload: {
          id: updatedCycle.id,
          user_id: userId,
          start_date: updatedCycle.startDate,
          end_date: updatedCycle.endDate,
          payday_day: day,
          needs_pct: updatedCycle.needsPct,
          wants_pct: updatedCycle.wantsPct,
          savings_pct: updatedCycle.savingsPct,
          ...cyclePayPayload(updatedCycle),
        },
      });
    },
    [activeCycle, enqueueAndTry, persistState, state, userId],
  );

  const updateCycleAllocation = useCallback(
    async (
      cycleId: string,
      allocation: { needsPct: number; wantsPct: number; savingsPct: number },
      options?: { reallocationReason?: string },
    ): Promise<BudgetState | void> => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const cycle = current.cycles.find((c) => c.id === cycleId);
      if (!cycle) return;
      const now = new Date().toISOString();
      const isReallocation = !!options?.reallocationReason;
      const updatedCycle: BudgetCycle = {
        ...cycle,
        needsPct: allocation.needsPct,
        wantsPct: allocation.wantsPct,
        savingsPct: allocation.savingsPct,
        reallocationApplied: isReallocation ? true : cycle.reallocationApplied,
        reallocationReason: isReallocation
          ? (options.reallocationReason ?? null)
          : cycle.reallocationReason,
        updatedAt: now,
      };
      const next: BudgetState = {
        ...current,
        cycles: [
          updatedCycle,
          ...current.cycles.filter((c) => c.id !== cycleId),
        ],
      };
      await persistState(next);
      await enqueueAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: isReallocation ? "apply_reallocation" : "upsert_cycle",
        payload: isReallocation
          ? {
              cycle_id: cycleId,
              needs_pct: updatedCycle.needsPct,
              wants_pct: updatedCycle.wantsPct,
              savings_pct: updatedCycle.savingsPct,
              reallocation_reason: options!.reallocationReason,
            }
          : {
              id: updatedCycle.id,
              user_id: userId,
              start_date: updatedCycle.startDate,
              end_date: updatedCycle.endDate,
              payday_day: updatedCycle.paydayDay,
              needs_pct: updatedCycle.needsPct,
              wants_pct: updatedCycle.wantsPct,
              savings_pct: updatedCycle.savingsPct,
              ...cyclePayPayload(updatedCycle),
            },
      });
      return next;
    },
    [enqueueAndTry, persistState, state, userId],
  );

  /** Changes one varying-pay month: its budget, or what was left from the month before. */
  const updateVariableMonth = useCallback(
    async (cycleId: string, change: { incomeTarget?: number; carriedInConfirmed?: number }) => {
      if (!userId) return;
      // A sync can finish while the sheet is open, so build the change on the latest budget.
      await retryOnStateRevisionChange(async () => {
        const current = useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
        const cycle = current.cycles.find((c) => c.id === cycleId);
        if (cycle?.incomeMode !== "variable") return;
        const now = new Date().toISOString();
        const updated: BudgetCycle = { ...cycle, ...change, updatedAt: now };
        await commitAndTry({
          id: makeQueueId(), userId, createdAt: now, kind: "upsert_cycle",
          payload: {
            id: updated.id, user_id: userId, start_date: updated.startDate, end_date: updated.endDate,
            payday_day: updated.paydayDay, needs_pct: updated.needsPct, wants_pct: updated.wantsPct,
            savings_pct: updated.savingsPct, ...cyclePayPayload(updated),
          },
        }, { ...current, cycles: current.cycles.map((c) => (c.id === cycleId ? updated : c)) });
      }, 3, () => useBudgetStore.getState().reload());
    },
    [commitAndTry, userId],
  );

  const updateBudgetEngineMode = useCallback(
    async (mode: BudgetEngineMode) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const normalized = normalizeBudgetEngineMode(mode);
      const now = new Date().toISOString();
      const next: BudgetState = {
        ...current,
        prefs: {
          ...current.prefs,
          budgetEngineMode: normalized,
        },
      };
      await commitAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "upsert_profile",
        payload: {
          id: userId,
          enable_auto_reallocation: isAutoApplySafeRules(normalized),
          local_prefs: { budgetEngineMode: normalized },
          budget_engine_mode: normalized,
          ...(current.prefs.paydayDay
            ? { payday_day: current.prefs.paydayDay }
            : {}),
          ...(Array.isArray(current.prefs.interests)
            ? { interests: current.prefs.interests }
            : {}),
        },
      }, next);
    },
    [commitAndTry, userId],
  );

  const updateBudgetEnforcement = useCallback(
    async (mode: BudgetEnforcement) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const normalized = normalizeBudgetEnforcement(mode);
      const next: BudgetState = {
        ...current,
        prefs: {
          ...current.prefs,
          budgetEnforcement: normalized,
        },
      };
      await commitAndTry({
        id: makeQueueId(),
        userId,
        createdAt: new Date().toISOString(),
        kind: "upsert_profile",
        payload: { id: userId, local_prefs: { budgetEnforcement: normalized } },
      }, next);
    },
    [commitAndTry, userId],
  );

  const insertDebt = useCallback(
    async (params: {
      name: string;
      totalAmount: number;
      remainingAmount: number;
      monthlyPayment: number;
    }) => {
      if (!userId) return;
      const now = new Date().toISOString();
      const id = uuidv4();
      const startDate = new Date().toISOString().slice(0, 10);
      await enqueueAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "insert_debt",
        payload: {
          id,
          user_id: userId,
          name: params.name,
          total_amount: params.totalAmount,
          remaining_amount: params.remainingAmount,
          monthly_payment: params.monthlyPayment,
          start_date: startDate,
          is_active: true,
        },
      });
    },
    [enqueueAndTry, userId],
  );

  const resetBudget = useCallback(async () => {
    if (!userId) return;

    // Clear local immediately
    const empty = await clearBudgetLocal(userId);
    await clearIncomePaymentsLocal(userId);
    if (useBudgetStore.getState().userId === userId) {
      useBudgetStore.setState({ state: empty });
    }
    await refreshQueue();

    // Queue remote reset so it can retry offline
    await enqueueAndTry({
      id: makeQueueId(),
      userId,
      createdAt: new Date().toISOString(),
      kind: "reset_budget",
      payload: { user_id: userId, intent_uuid: uuidv4() },
    });
  }, [enqueueAndTry, refreshQueue, userId]);

  const deleteAllBudgetData = useCallback(
    async (removeProfile: boolean) => {
      if (!userId) return;
      // Local-first: clear local state now, queue remote reset for eventual sync.
      const empty = await clearBudgetLocal(userId);
      await clearIncomePaymentsLocal(userId);
      if (useBudgetStore.getState().userId === userId) {
        useBudgetStore.setState({ state: empty });
      }
      await refreshQueue();

      await enqueueAndTry({
        id: makeQueueId(),
        userId,
        createdAt: new Date().toISOString(),
        kind: "reset_budget",
        payload: {
          user_id: userId,
          intent_uuid: uuidv4(),
          remove_profile: removeProfile,
        },
      });

      if (removeProfile) {
        await clearProfileVitalsCache(userId);
        await writePersonalizationStatusCache(userId, false);
        void usePersonalizationStore.getState().refresh().catch((error) => {
          log.error("[budget] personalization refresh after profile change failed", error);
        });
        void useProfileVitalsStore.getState().refresh({ force: true }).catch((error) => {
          log.error("[budget] profile refresh after profile change failed", error);
        });
      }
    },
    [enqueueAndTry, refreshQueue, userId],
  );

  const syncNow = useCallback(async () => {
    if (!userId) return;
    cancelScheduledRetry();

    const { setSyncing, setLastSyncRunEndedAt, setRetryIn } =
      useBudgetStore.getState();
    setSyncing(true); // start tag: UI shows "Syncing…" for the whole run
    let firstFailCount = 0;
    try {
      const first = await flushBudgetQueue(userId);
      firstFailCount = first.failCount;
    } catch (error) {
      firstFailCount = 1;
      log.error("[budget] sync run failed", error);
    } finally {
      try {
        await refreshQueue(); // queue state updates only at end (no per-item UI churn)
      } catch (error) {
        firstFailCount = Math.max(firstFailCount, 1);
        log.error("[budget] queue refresh after sync failed", error);
      }
      setLastSyncRunEndedAt(Date.now()); // end tag: UI can show toast / final state
      setSyncing(false);
    }

    // Keep retrying while writes are pending: 10 s, 20 s, 40 s, then every 60 s.
    // Reconnect and refresh also run a sync, so a retry never waits on a timer alone.
    if (firstFailCount > 0) {
      retryAttemptRef.current += 1;
      let remaining = Math.min(60, 10 * 2 ** (retryAttemptRef.current - 1));
      setRetryIn(remaining);
      retryIntervalRef.current = setInterval(() => {
        remaining -= 1;
        setRetryIn(remaining);
        if (remaining <= 0) {
          if (retryIntervalRef.current) {
            clearInterval(retryIntervalRef.current);
            retryIntervalRef.current = null;
          }
          setRetryIn(null);
          void syncNowRef.current?.();
        }
      }, 1000);
    } else {
      retryAttemptRef.current = 0;
    }
  }, [cancelScheduledRetry, refreshQueue, userId]);
  useEffect(() => {
    syncNowRef.current = syncNow;
  }, [syncNow]);

  const recalculateBudget = useCallback(
    async (overrideState?: BudgetState) => {
      if (!userId) return [];
      const current = overrideState ?? (await loadBudgetState(userId)) ?? state;
      const next = recalculateBudgetFromAllocations(
        current,
        budgetRecalcOptions(taxConfig),
      );
      const activeCycleId = activeCycle?.id ?? current.cycles[0]?.id;
      const now = new Date().toISOString();
      const cycleCats = next.categories.filter(
        (c) => c.cycleId === activeCycleId && !c.isArchived,
      );
      const writes: Omit<BudgetMutation, "retryCount">[] = [];
      for (const cat of cycleCats) {
        const prev = current.categories.find((x) => x.id === cat.id);
        if (prev && prev.limitAmount === cat.limitAmount) continue;
        writes.push({
          id: makeQueueId(),
          userId,
          createdAt: now,
          kind: "upsert_category",
          payload: { ...categoryToPayload(cat), intent_uuid: uuidv4() },
        });
      }
      if (writes.length === 0) {
        await persistState(next);
        return [];
      }
      const queued = await commitBudgetMutations(userId, writes, next);
      await refreshQueue();
      for (const mutation of queued) {
        try { await trySyncMutation(userId, mutation); } catch { /* Durable queue retains failed writes. */ }
      }
      await refreshQueue();
      return queued.map((mutation) => mutation.id);
    },
    [
      activeCycle?.id,
      budgetRecalcOptions,
      commitBudgetMutations,
      persistState,
      refreshQueue,
      state,
      taxConfig,
      trySyncMutation,
      userId,
    ],
  );

  const applyTemplate = useCallback(
    async (
      cycleId: string,
      allocation: { needsPct: number; wantsPct: number; savingsPct: number },
    ) => {
      if (!userId) return;
      const current =
        useBudgetStore.getState().state ?? createEmptyBudgetState(userId);
      const cycle = current.cycles.find((c) => c.id === cycleId);
      if (!cycle) return;
      const now = new Date().toISOString();
      const updatedCycle: BudgetCycle = {
        ...cycle,
        needsPct: allocation.needsPct,
        wantsPct: allocation.wantsPct,
        savingsPct: allocation.savingsPct,
        updatedAt: now,
      };
      const next: BudgetState = {
        ...current,
        cycles: [
          updatedCycle,
          ...current.cycles.filter((c) => c.id !== cycleId),
        ],
      };
      await persistState(next);
      await recalculateBudget();
      await enqueueAndTry({
        id: makeQueueId(),
        userId,
        createdAt: now,
        kind: "apply_template",
        payload: {
          cycle_id: cycleId,
          needs_pct: updatedCycle.needsPct,
          wants_pct: updatedCycle.wantsPct,
          savings_pct: updatedCycle.savingsPct,
        },
      });
    },
    [enqueueAndTry, persistState, recalculateBudget, state, userId],
  );

  const retryMutation = useCallback(
    async (id: string) => {
      if (!userId) return;
      const q = await loadBudgetQueue(userId);
      const item = q.items.find((i) => i.id === id);
      if (!item) return;
      await trySyncMutation(userId, item);
      await refreshQueue();
    },
    [refreshQueue, userId],
  );

  const clearLocal = useCallback(async () => {
    if (!userId) return;
    await clearBudgetLocal(userId);
    await reload();
  }, [reload, userId]);

  const submitBatchTransactions = useCallback(async (): Promise<{
    success: boolean;
    count: number;
    mutationIds: string[];
  }> => {
    if (!userId) return { success: false, count: 0, mutationIds: [] };
    if (useBudgetStore.getState().getDraftBatchTransactions().length === 0)
      return { success: true, count: 0, mutationIds: [] };

    let successCount = 0;
    const mutationIds: string[] = [];

    const { beginBatchHandoff, completeBatchDraft } = useBudgetStore.getState();
    let release: () => void;
    try {
      release = await beginBatchHandoff(userId);
    } catch {
      return { success: false, count: 0, mutationIds };
    }

    // Read the drafts only after the handoff: an in-progress edit or removal must
    // finish first, so a stale or removed draft cannot be posted.
    const drafts = useBudgetStore.getState().getDraftBatchTransactions();
    if (drafts.length === 0) {
      release();
      return { success: true, count: 0, mutationIds: [] };
    }

    try {
      for (const draft of drafts) {
        try {
          // An earlier attempt may have saved this draft without removing it.
          const queued = (await loadBudgetQueue(userId)).items.find(
            (item) => item.payload.id === draft.tempId,
          );
          const saved = queued ||
            useBudgetStore.getState().state?.transactions.some((item) => item.id === draft.tempId);
          let mutationId = queued?.id ?? null;
          if (!saved) {
            ({ mutationId } = await addTransaction({
              id: draft.tempId,
              cycleId: draft.cycleId,
              bucket: draft.bucket,
              categoryId: draft.categoryId,
              amount: draft.amount,
              note: draft.note ?? undefined,
              occurredAt: draft.occurredAt ? new Date(draft.occurredAt) : new Date(),
            }));
            if (!mutationId) continue;
          }
          await completeBatchDraft(draft.tempId, userId);
          successCount++;
          if (mutationId) mutationIds.push(mutationId);
        } catch {
          // Keep the draft; saving again reuses its ID.
        }
      }
    } finally {
      release();
    }

    return {
      success: successCount === drafts.length,
      count: successCount,
      mutationIds,
    };
  }, [addTransaction, userId]);

  const syncBatch = useCallback(
    async (mutationIds: string[]) => {
      if (!userId || mutationIds.length === 0) return false;
      const { setSyncing } = useBudgetStore.getState();
      setSyncing(true);
      try {
        const result = await flushBudgetQueueUntilMutationIdsCleared(
          userId,
          mutationIds,
        );
        await refreshQueue();
        return result.ok;
      } catch {
        return false;
      } finally {
        setSyncing(false);
      }
    },
    [userId, refreshQueue],
  );

  return {
    state,
    queue,
    historyHydration: { status: hydrationStatus.status, error: hydrationStatus.error },
    historyCoverage: state?.historyCoverage ?? null,
    cycleAggregates: aggregateMutationItems.length > 0 || hasPendingBudgetAggregateMutation()
      ? Object.fromEntries(Object.entries(cycleAggregates).map(([cycleId, aggregate]) => [
          cycleId,
          markBudgetAggregatePending(aggregate),
        ]))
      : cycleAggregates,
    isLoading,
    isSyncing,
    lastSyncRunEndedAt,
    clearSyncRunResult,
    retryIn,
    pendingCount,
    cycle,
    activeCycle,
    totals,
    setupBudget,
    addIncomeSource,
    updateIncomeSource,
    deleteIncomeSource,
    addCategory,
    addTransaction,
    addTransactions,
    updateTransaction,
    deleteTransaction,
    deleteCategory,
    deleteCategories,
    updateCategoryLimit,
    updateCycleDay,
    updateCycleAllocation,
    updateVariableMonth,
    updateBudgetEngineMode,
    updateBudgetEnforcement,
    applyTemplate,
    insertDebt,
    resetBudget,
    deleteAllBudgetData,
    computeNewCyclePreview,
    createNewCycleFromPreview,
    createNewCycleImmediate,
    syncNow,
    syncBatch,
    hydrateFromRemote,
    recalculateBudget,
    retryMutation,
    clearLocal,
    reload,
    submitBatchTransactions,
  };
}
