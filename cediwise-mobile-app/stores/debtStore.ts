import type {
  Debt,
  DebtInterestRatePeriod,
  DebtLoanType,
  DebtPayment,
  BudgetMutation,
  DebtPrepaymentTreatment,
  DebtRepaymentFrequency,
  DebtTermUnit,
  BudgetTransaction,
} from "@/types/budget";
import { enqueueMutation, loadBudgetQueue } from "@/utils/budgetStorage";
import { trySyncMutation, trySyncMutationWithin } from "@/utils/budgetSync";

/** Longest a debt payment waits for the server before returning as saved on this device. */
const DEBT_PAYMENT_SYNC_WAIT_MS = 1_500;
import { useBudgetStore } from "@/stores/budgetStore";
import { log } from "@/utils/logger";
import { supabase } from "@/utils/supabase";
import { uuidv4 } from "@/utils/uuid";
import { fromPesewas, toPesewas } from "@/utils/debtPayoff";
import { createFreshness, keepIfSame } from "@/utils/storeFreshness";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

export type AddDebtParams = {
  /** Stable ID, so a retry cannot create a second debt. */
  id?: string;
  name: string;
  totalAmount: number;
  remainingAmount: number;
  monthlyPayment: number;
  interestRate?: number | null;
  loanType?: DebtLoanType;
  interestRatePeriod?: DebtInterestRatePeriod;
  quotedTotalRepayable?: number | null;
  termCount?: number | null;
  termUnit?: DebtTermUnit | null;
  repaymentFrequency?: DebtRepaymentFrequency;
  scheduledPaymentAmount?: number | null;
  nextPaymentDate?: string | null;
  prepaymentTreatment?: DebtPrepaymentTreatment;
  startDate?: string;
  targetPayoffDate?: string | null;
  categoryId?: string | null;
  sourceCycleId?: string | null;
};

export type UpdateDebtParams = {
  name?: string;
  totalAmount?: number;
  monthlyPayment?: number;
  interestRate?: number | null;
  loanType?: DebtLoanType;
  interestRatePeriod?: DebtInterestRatePeriod;
  quotedTotalRepayable?: number | null;
  termCount?: number | null;
  termUnit?: DebtTermUnit | null;
  repaymentFrequency?: DebtRepaymentFrequency;
  scheduledPaymentAmount?: number | null;
  nextPaymentDate?: string | null;
  prepaymentTreatment?: DebtPrepaymentTreatment;
  targetPayoffDate?: string | null;
  isActive?: boolean;
  categoryId?: string | null;
};

const DEBTS_CACHE_PREFIX = "@cediwise_cache_debts:";
const DEBT_PAYMENTS_CACHE_PREFIX = "@cediwise_cache_debt_payments:";
const DEBT_LEDGER_CACHE_PREFIX = "@cediwise_cache_debt_ledger:";
const debtCacheWriteTails = new Map<string, Promise<void>>();
const debtCacheWriteVersions = new Map<string, number>();

function debtsCacheKey(userId: string): string {
  return `${DEBTS_CACHE_PREFIX}${userId}`;
}

function debtPaymentsCacheKey(userId: string): string {
  return `${DEBT_PAYMENTS_CACHE_PREFIX}${userId}`;
}

function debtLedgerCacheKey(userId: string): string {
  return `${DEBT_LEDGER_CACHE_PREFIX}${userId}`;
}

function persistDebtSnapshot(userId: string, debts: Debt[], payments: DebtPayment[]): Promise<void> {
  const previous = debtCacheWriteTails.get(userId) ?? Promise.resolve();
  const snapshot = JSON.stringify({ debts: debts.map(toDebtRow), payments });
  const write = previous.catch(() => undefined).then(() => AsyncStorage.setItem(debtLedgerCacheKey(userId), snapshot));
  debtCacheWriteVersions.set(userId, (debtCacheWriteVersions.get(userId) ?? 0) + 1);
  debtCacheWriteTails.set(userId, write);
  void write.finally(() => {
    if (debtCacheWriteTails.get(userId) === write) debtCacheWriteTails.delete(userId);
  }).catch(() => undefined);
  return write;
}

function makeQueueId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toDebtRow(debt: Debt): Record<string, unknown> {
  return {
    id: debt.id,
    user_id: debt.userId,
    name: debt.name,
    total_amount: debt.totalAmount,
    remaining_amount: debt.remainingAmount,
    monthly_payment: debt.monthlyPayment,
    interest_rate: debt.interestRate,
    loan_type: debt.loanType ?? "unspecified",
    interest_rate_period: debt.interestRatePeriod ?? "unknown",
    quoted_total_repayable: debt.quotedTotalRepayable ?? null,
    term_count: debt.termCount ?? null,
    term_unit: debt.termUnit ?? null,
    repayment_frequency: debt.repaymentFrequency ?? "monthly",
    scheduled_payment_amount:
      debt.scheduledPaymentAmount ?? debt.monthlyPayment,
    next_payment_date: debt.nextPaymentDate ?? null,
    prepayment_treatment: debt.prepaymentTreatment ?? "unknown",
    start_date: debt.startDate,
    target_payoff_date: debt.targetPayoffDate,
    is_active: debt.isActive,
    category_id: debt.categoryId,
    source_cycle_id: debt.sourceCycleId ?? null,
    created_at: debt.createdAt,
    updated_at: debt.updatedAt,
  };
}

function debtFromRow(row: any): Debt {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    totalAmount: Number(row.total_amount),
    remainingAmount: Number(row.remaining_amount),
    monthlyPayment: Number(row.monthly_payment),
    interestRate: row.interest_rate != null ? Number(row.interest_rate) : null,
    loanType: row.loan_type ?? "unspecified",
    interestRatePeriod: row.interest_rate_period ?? "unknown",
    quotedTotalRepayable:
      row.quoted_total_repayable == null
        ? null
        : Number(row.quoted_total_repayable),
    termCount: row.term_count == null ? null : Number(row.term_count),
    termUnit: row.term_unit ?? null,
    repaymentFrequency: row.repayment_frequency ?? "monthly",
    scheduledPaymentAmount:
      row.scheduled_payment_amount == null
        ? Number(row.monthly_payment)
        : Number(row.scheduled_payment_amount),
    nextPaymentDate: row.next_payment_date ?? null,
    prepaymentTreatment: row.prepayment_treatment ?? "unknown",
    startDate: row.start_date,
    targetPayoffDate: row.target_payoff_date,
    isActive: row.is_active,
    categoryId: row.category_id,
    sourceCycleId: row.source_cycle_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function debtPaymentFromRow(row: any): DebtPayment {
  return {
    id: row.id,
    userId: row.user_id,
    debtId: row.debt_id,
    amount: Number(row.amount),
    remainingBefore: row.remaining_before == null ? null : Number(row.remaining_before),
    remainingAfter: row.remaining_after == null ? null : Number(row.remaining_after),
    interestRateAtPayment: row.interest_rate_at_payment == null ? null : Number(row.interest_rate_at_payment),
    budgetTransactionId: row.budget_transaction_id,
    cycleId: row.cycle_id,
    categoryId: row.category_id ?? null,
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
    source: row.source === "legacy" ? "legacy" : "app",
    isPending: false,
    voidedAt: row.voided_at ?? null,
    isVoidPending: false,
  };
}

export type DebtPaymentDetails = {
  cycleId: string;
  categoryId: string | null;
  occurredAt: string;
  interestRateAtPayment: number | null;
};

export type DebtStoreState = {
  userId: string | null;
  debts: Debt[];
  payments: DebtPayment[];
  paymentHistoryError: string | null;
  isLoading: boolean;
  error: string | null;
};

export type DebtStoreActions = {
  initForUser: (userId: string | null) => Promise<void>;
  loadDebts: () => Promise<void>;
  addDebt: (params: AddDebtParams) => Promise<void>;
  updateDebt: (id: string, params: UpdateDebtParams) => Promise<void>;
  deleteDebt: (id: string) => Promise<void>;
  /** With a `paymentId`, recording the same payment again returns the one already saved. */
  recordPayment: (id: string, amount: number, details: DebtPaymentDetails, paymentId?: string) => Promise<DebtPayment>;
  voidPayment: (paymentId: string) => Promise<DebtPayment>;
  settleTerminalPaymentMutation: (userId: string, mutation: BudgetMutation, error: string) => Promise<void>;
};

export type DebtStore = DebtStoreState & DebtStoreActions;

const freshness = createFreshness();
let debtOwnerGeneration = 0;
let debtMutationGeneration = 0;
const debtMutationLocks = new Set<string>();

async function withDebtMutationLock<T>(userId: string, debtId: string, operation: () => Promise<T>): Promise<T> {
  const key = `${userId}:${debtId}`;
  if (debtMutationLocks.has(key)) throw new Error("A debt payment is already being saved. Wait for it to finish.");
  debtMutationLocks.add(key);
  try {
    return await operation();
  } finally {
    debtMutationLocks.delete(key);
  }
}

async function readDebtSnapshotCache(userId: string): Promise<{ debts: string | null; payments: string | null }> {
  const combined = await AsyncStorage.getItem(debtLedgerCacheKey(userId));
  if (combined) {
    try {
      const parsed = JSON.parse(combined) as { debts?: unknown; payments?: unknown };
      if (Array.isArray(parsed.debts) && Array.isArray(parsed.payments)) {
        return { debts: JSON.stringify(parsed.debts), payments: JSON.stringify(parsed.payments) };
      }
    } catch {
      // Fall back to legacy cache keys.
    }
  }
  const debts = await AsyncStorage.getItem(debtsCacheKey(userId));
  const payments = await AsyncStorage.getItem(debtPaymentsCacheKey(userId));
  return { debts, payments };
}

function isCurrentDebtOwner(userId: string, generation: number): boolean {
  return debtOwnerGeneration === generation && useDebtStore.getState().userId === userId;
}

function assertCurrentDebtOwner(userId: string, generation: number): void {
  if (!isCurrentDebtOwner(userId, generation)) {
    throw new Error("Your account changed during this debt action. The saved change will sync when you return to that account.");
  }
}

export const useDebtStore = create<DebtStore>((set, get) => ({
  userId: null,
  debts: [],
  payments: [],
  paymentHistoryError: null,
  isLoading: true,
  error: null,

  initForUser: async (userId: string | null) => {
    const current = get();
    if (
      userId &&
      current.userId === userId &&
      (current.isLoading || freshness.isFresh(userId))
    ) {
      return;
    }
    freshness.clear();
    set({
      userId,
      debts: userId === current.userId ? current.debts : [],
      payments: userId === current.userId ? current.payments : [],
      paymentHistoryError: userId === current.userId ? current.paymentHistoryError : null,
      error: null,
      isLoading: true,
    });
    if (!userId) {
      set({ debts: [], payments: [], paymentHistoryError: null, isLoading: false });
      return;
    }
    await get().loadDebts();
  },

  loadDebts: async () => {
    const { userId } = get();
    if (!userId) {
      set({ debts: [], payments: [], paymentHistoryError: null, isLoading: false });
      return;
    }
    if (!supabase) {
      set({ error: "Supabase not configured", isLoading: false });
      return;
    }

    const startUserId = userId;
    const startGeneration = debtOwnerGeneration;
    const startMutationGeneration = debtMutationGeneration;
    const isCurrent = () => isCurrentDebtOwner(startUserId, startGeneration);
    set({ isLoading: true, error: null });
    try {
      const combinedCache = await AsyncStorage.getItem(debtLedgerCacheKey(startUserId));
      if (!isCurrent()) return;
      let cached: string | null = null;
      let cachedPayments: string | null = null;
      if (combinedCache) {
        try {
          const parsed = JSON.parse(combinedCache) as { debts?: unknown; payments?: unknown };
          if (Array.isArray(parsed.debts) && Array.isArray(parsed.payments)) {
            cached = JSON.stringify(parsed.debts);
            cachedPayments = JSON.stringify(parsed.payments);
          }
        } catch {
          // Fall back to the two legacy keys if the combined cache is malformed.
        }
      }
      if (cached == null) {
        cached = await AsyncStorage.getItem(debtsCacheKey(startUserId));
        if (!isCurrent()) return;
        cachedPayments = await AsyncStorage.getItem(debtPaymentsCacheKey(startUserId));
      }
      if (!isCurrent()) return;
      if (cached) {
        try {
          const rows = JSON.parse(cached) as any[];
          set({
            debts: keepIfSame(get().debts, rows.map(debtFromRow)),
            isLoading: false,
          });
        } catch {
          // ignore malformed cache
        }
      }
      if (cachedPayments) {
        try {
          set({ payments: JSON.parse(cachedPayments) as DebtPayment[] });
        } catch {
          // Ignore malformed payment cache and continue with remote history.
        }
      }

      const queueBeforeSnapshot = await loadBudgetQueue(startUserId);
      if (!isCurrent()) return;
      const firstDebtRead = await supabase
        .from("debts")
        .select("*")
        .eq("user_id", startUserId)
        .order("created_at", { ascending: false });
      if (!isCurrent()) return;
      if (firstDebtRead.error) {
        set({ paymentHistoryError: firstDebtRead.error.message, isLoading: false });
        return;
      }
      if (!isCurrent()) return;
      const firstPaymentRead = await supabase
        .from("debt_payments")
        .select("*")
        .eq("user_id", startUserId)
        .order("occurred_at", { ascending: false });
      if (!isCurrent()) return;
      if (firstPaymentRead.error) {
        set({ paymentHistoryError: firstPaymentRead.error.message, isLoading: false });
        return;
      }
      if (!isCurrent()) return;
      const secondDebtRead = await supabase
        .from("debts")
        .select("*")
        .eq("user_id", startUserId)
        .order("created_at", { ascending: false });
      if (!isCurrent()) return;
      if (secondDebtRead.error) {
        set({ paymentHistoryError: secondDebtRead.error.message, isLoading: false });
        return;
      }
      if (!isCurrent()) return;
      const secondPaymentRead = await supabase
        .from("debt_payments")
        .select("*")
        .eq("user_id", startUserId)
        .order("occurred_at", { ascending: false });
      if (!isCurrent()) return;
      if (secondPaymentRead.error) {
        set({ paymentHistoryError: secondPaymentRead.error.message, isLoading: false });
        return;
      }
      if (!isCurrent()) return;
      const debtSnapshot = (rows: any[] | null) => JSON.stringify((rows ?? [])
        .map((row) => [row.id, row.remaining_amount, row.is_active, row.updated_at])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0]))));
      const paymentSnapshot = (rows: any[] | null) => JSON.stringify((rows ?? [])
        .map((row) => [row.id, row.debt_id, row.amount, row.remaining_after, row.voided_at, row.created_at])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0]))));
      if (debtSnapshot(firstDebtRead.data) !== debtSnapshot(secondDebtRead.data) ||
          paymentSnapshot(firstPaymentRead.data) !== paymentSnapshot(secondPaymentRead.data)) {
        set({
          paymentHistoryError: "Debt data changed while refreshing. Refresh again to reconcile the balance and payment history.",
          isLoading: false,
        });
        return;
      }
      const loadedDebts: Debt[] = (secondDebtRead.data ?? []).map((row) => debtFromRow(row));
      const remotePayments = (secondPaymentRead.data ?? []).map((row) => debtPaymentFromRow(row));
        const queue = await loadBudgetQueue(startUserId);
        if (!isCurrent()) return;
        const debtQueueIds = (items: BudgetMutation[]) => items
          .filter((item) => item.kind === "record_debt_payment" || item.kind === "void_debt_payment")
          .map((item) => item.id)
          .sort();
        if (startMutationGeneration !== debtMutationGeneration ||
            JSON.stringify(debtQueueIds(queueBeforeSnapshot.items)) !== JSON.stringify(debtQueueIds(queue.items))) {
          set({
            paymentHistoryError: "Debt payments changed while refreshing. Refresh again to reconcile the balance and payment history.",
            isLoading: false,
          });
          return;
        }
        const remoteIds = new Set(remotePayments.map((payment) => payment.id));
        const cachePaymentsById = new Map(get().payments.map((payment) => [payment.id, payment]));
        const queuedMutations = queue.items.filter((mutation) => mutation.userId === startUserId);
        const queuedMutationsFifo = [...queuedMutations].reverse();
        const pendingBalanceChanges = new Map<string, number>();
        const runningBalances = new Map(loadedDebts.map((debt) => [debt.id, toPesewas(debt.remainingAmount) ?? 0]));
        const blockedDebtIds = new Set<string>();
        const projectedRecordIds = new Map<string, boolean>();
        const projectedVoidIds = new Map<string, boolean>();
        for (const mutation of queuedMutationsFifo) {
          if (mutation.kind === "record_debt_payment") {
            const clientId = mutation.payload.client_id;
            const debtId = mutation.payload.debt_id;
            const amount = mutation.payload.amount;
            const transactionId = mutation.payload.budget_transaction_id;
            const cycleId = mutation.payload.cycle_id;
            if (typeof clientId !== "string" || remoteIds.has(clientId) ||
                typeof debtId !== "string" || typeof amount !== "number" ||
                typeof transactionId !== "string" || typeof cycleId !== "string") continue;
            const amountPesewas = Math.round(amount * 100);
            if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) continue;
            const current = runningBalances.get(debtId) ?? 0;
            const canProject = !blockedDebtIds.has(debtId) && amountPesewas <= current;
            projectedRecordIds.set(clientId, canProject);
            if (!canProject) {
              blockedDebtIds.add(debtId);
              continue;
            }
            runningBalances.set(debtId, current - amountPesewas);
            pendingBalanceChanges.set(
              debtId,
              (pendingBalanceChanges.get(debtId) ?? 0) - amountPesewas,
            );
          } else if (mutation.kind === "void_debt_payment") {
            const paymentId = mutation.payload.payment_id;
            if (typeof paymentId !== "string") continue;
            const remotePayment = remotePayments.find((payment) => payment.id === paymentId);
            const cachedPayment = cachePaymentsById.get(paymentId);
            const payment = remotePayment ?? cachedPayment;
            if (!payment || payment.voidedAt) continue;
            const amountPesewas = Math.round(payment.amount * 100);
            if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) continue;
            const current = runningBalances.get(payment.debtId) ?? 0;
            const total = toPesewas(loadedDebts.find((debt) => debt.id === payment.debtId)?.totalAmount ?? 0) ?? 0;
            const canProject = !blockedDebtIds.has(payment.debtId) && current + amountPesewas <= total;
            projectedVoidIds.set(paymentId, canProject);
            if (!canProject) {
              blockedDebtIds.add(payment.debtId);
              continue;
            }
            runningBalances.set(payment.debtId, current + amountPesewas);
            pendingBalanceChanges.set(
              payment.debtId,
              (pendingBalanceChanges.get(payment.debtId) ?? 0) + amountPesewas,
            );
          }
        }
        const projectedDebts = loadedDebts.map((debt) => {
          const deltaPesewas = pendingBalanceChanges.get(debt.id);
          if (deltaPesewas === undefined) return debt;
          const remainingPesewas = Math.max(0, Math.round(debt.remainingAmount * 100) + deltaPesewas);
          const remainingAmount = remainingPesewas / 100;
          return { ...debt, remainingAmount, isActive: remainingAmount > 0 };
        });
        const pendingBalancesByDebt = new Map(loadedDebts.map((debt) => [debt.id, toPesewas(debt.remainingAmount) ?? 0]));
        const pendingPayments: DebtPayment[] = [];
        for (const mutation of queuedMutationsFifo) {
          if (mutation.kind !== "record_debt_payment") continue;
          const clientId = mutation.payload.client_id;
          const debtId = mutation.payload.debt_id;
          const amount = mutation.payload.amount;
          const transactionId = mutation.payload.budget_transaction_id;
          const cycleId = mutation.payload.cycle_id;
          if (typeof clientId !== "string" || remoteIds.has(clientId) || typeof debtId !== "string" ||
              typeof amount !== "number" || typeof transactionId !== "string" || typeof cycleId !== "string") continue;
          const amountPesewas = Math.round(amount * 100);
          if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) continue;
          const remainingBeforePesewas = pendingBalancesByDebt.get(debtId) ?? 0;
          const isBalanceProjected = projectedRecordIds.get(clientId) ?? false;
          const remainingAfterPesewas = isBalanceProjected ? Math.max(0, remainingBeforePesewas - amountPesewas) : remainingBeforePesewas;
          pendingBalancesByDebt.set(debtId, remainingAfterPesewas);
          const cachedPayment = cachePaymentsById.get(clientId);
          pendingPayments.push({
            ...(cachedPayment ?? {} as DebtPayment),
            id: clientId,
            userId: startUserId,
            debtId,
            amount: amountPesewas / 100,
            remainingBefore: remainingBeforePesewas / 100,
            remainingAfter: remainingAfterPesewas / 100,
            interestRateAtPayment: typeof mutation.payload.interest_rate_at_payment === "number"
              ? mutation.payload.interest_rate_at_payment
              : cachedPayment?.interestRateAtPayment ?? null,
            budgetTransactionId: transactionId,
            cycleId,
            categoryId: typeof mutation.payload.category_id === "string" ? mutation.payload.category_id : null,
            occurredAt: typeof mutation.payload.occurred_at === "string" ? mutation.payload.occurred_at : mutation.createdAt,
            createdAt: mutation.createdAt,
            source: "app",
            isPending: true,
            isBalanceProjected,
            isVoidPending: false,
            voidedAt: undefined,
          });
        }
        const queuedVoidByPaymentId = new Map(
          queuedMutations
            .filter((mutation) => mutation.kind === "void_debt_payment" && typeof mutation.payload.payment_id === "string")
            .map((mutation) => [mutation.payload.payment_id as string, mutation]),
        );
        const mergedRemotePayments = remotePayments.map((payment) => {
          const cachedPayment = cachePaymentsById.get(payment.id);
          const queuedVoid = queuedVoidByPaymentId.get(payment.id);
          if (!queuedVoid || payment.voidedAt) return payment;
          const isBalanceProjected = projectedVoidIds.get(payment.id) ?? false;
          return {
            ...(cachedPayment ?? payment),
            ...payment,
            voidedAt: cachedPayment?.voidedAt ?? queuedVoid.createdAt,
            isVoidPending: true,
            isBalanceProjected,
          };
        });
        const mergedPayments = [...pendingPayments, ...mergedRemotePayments].sort(
          (a, b) => b.occurredAt.localeCompare(a.occurredAt),
        );
        freshness.mark(startUserId);
        set({ debts: projectedDebts, payments: mergedPayments, paymentHistoryError: null });
        try {
          if (!isCurrent()) return;
          await persistDebtSnapshot(startUserId, projectedDebts, mergedPayments);
        } catch (error) {
          // Outbox acknowledgement waits for this durable ledger write. Keeping the
          // intent queued lets the idempotent RPC reconcile it on the next attempt.
          set({ paymentHistoryError: error instanceof Error ? error.message : "Debt history could not be saved locally." });
        }
    } catch (err) {
      if (!isCurrent()) return;
      log.error("Failed to load debts:", err);
      set({
        error: err instanceof Error ? err.message : "Failed to load debts",
      });
    } finally {
      if (isCurrent()) {
        set({ isLoading: false });
      }
    }
  },

  addDebt: async (params) => {
    const { userId } = get();
    if (!userId) throw new Error("User not authenticated");
    debtMutationGeneration += 1;

    const id = params.id ?? uuidv4();
    if (get().debts.some((debt) => debt.id === id)) return;
    const now = new Date().toISOString();
    const startDate = params.startDate || new Date().toISOString().split("T")[0];
    const repaymentFrequency = params.repaymentFrequency ?? "monthly";
    const scheduledPaymentAmount =
      params.scheduledPaymentAmount ?? params.monthlyPayment;
    const monthlyPayment =
      repaymentFrequency === "monthly" ? scheduledPaymentAmount : 0;

    const newDebt: Debt = {
      id,
      userId,
      name: params.name,
      totalAmount: params.totalAmount,
      remainingAmount: params.remainingAmount,
      monthlyPayment,
      interestRate: params.interestRate ?? null,
      loanType: params.loanType ?? "unspecified",
      interestRatePeriod: params.interestRatePeriod ?? "unknown",
      quotedTotalRepayable: params.quotedTotalRepayable ?? null,
      termCount: params.termCount ?? null,
      termUnit: params.termUnit ?? null,
      repaymentFrequency,
      scheduledPaymentAmount,
      nextPaymentDate: params.nextPaymentDate ?? null,
      prepaymentTreatment: params.prepaymentTreatment ?? "unknown",
      startDate,
      targetPayoffDate: params.targetPayoffDate || null,
      isActive: true,
      categoryId: params.categoryId || null,
      sourceCycleId: params.sourceCycleId ?? null,
      createdAt: now,
      updatedAt: now,
    };

    set((s) => {
      const next = [newDebt, ...s.debts];
      void persistDebtSnapshot(userId, next, s.payments).catch(() => {});
      return { debts: next };
    });

    const mutation = await enqueueMutation(userId, {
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
        monthly_payment: monthlyPayment,
        interest_rate: params.interestRate,
        loan_type: params.loanType ?? "unspecified",
        interest_rate_period: params.interestRatePeriod ?? "unknown",
        quoted_total_repayable: params.quotedTotalRepayable ?? null,
        term_count: params.termCount ?? null,
        term_unit: params.termUnit ?? null,
        repayment_frequency: repaymentFrequency,
        scheduled_payment_amount: scheduledPaymentAmount,
        next_payment_date: params.nextPaymentDate ?? null,
        prepayment_treatment: params.prepaymentTreatment ?? "unknown",
        start_date: startDate,
        target_payoff_date: params.targetPayoffDate,
        is_active: true,
        category_id: params.categoryId,
        source_cycle_id: params.sourceCycleId ?? null,
      },
    });

    await trySyncMutation(userId, mutation);
    debtMutationGeneration += 1;
  },

  updateDebt: async (id, params) => {
    const { userId } = get();
    if (!userId) throw new Error("User not authenticated");
    debtMutationGeneration += 1;
    const currentDebt = get().debts.find((debt) => debt.id === id);
    const currentFrequency = currentDebt?.repaymentFrequency ?? "monthly";
    const nextFrequency = params.repaymentFrequency ?? currentFrequency;
    const frequencyChanged =
      params.repaymentFrequency !== undefined &&
      params.repaymentFrequency !== currentFrequency;
    const scheduleChanged =
      params.repaymentFrequency !== undefined ||
      params.scheduledPaymentAmount !== undefined ||
      params.monthlyPayment !== undefined;
    const nextScheduledAmount =
      params.scheduledPaymentAmount !== undefined
        ? params.scheduledPaymentAmount
        : params.monthlyPayment !== undefined
          ? params.monthlyPayment
          : frequencyChanged
            ? null
            : currentDebt?.scheduledPaymentAmount ?? currentDebt?.monthlyPayment ?? null;
    const updates = {
      ...params,
      ...(scheduleChanged
        ? {
            repaymentFrequency: nextFrequency,
            scheduledPaymentAmount: nextScheduledAmount,
            monthlyPayment:
              nextFrequency === "monthly"
                ? nextScheduledAmount ?? 0
                : 0,
          }
        : {}),
    };

    set((s) => {
      const next = s.debts.map((debt) =>
        debt.id === id
          ? {
              ...debt,
              ...updates,
              monthlyPayment: updates.monthlyPayment ?? debt.monthlyPayment,
              updatedAt: new Date().toISOString(),
            }
          : debt
      );
      void persistDebtSnapshot(userId, next, s.payments).catch(() => {});
      return { debts: next };
    });

    const mutation = await enqueueMutation(userId, {
      id: makeQueueId(),
      userId,
      createdAt: new Date().toISOString(),
      kind: "update_debt",
      payload: {
        id,
        ...(updates.name !== undefined ? { name: updates.name } : {}),
        ...(updates.totalAmount !== undefined
          ? { total_amount: updates.totalAmount }
          : {}),
        ...(updates.monthlyPayment !== undefined
          ? { monthly_payment: updates.monthlyPayment }
          : {}),
        ...(updates.interestRate !== undefined
          ? { interest_rate: updates.interestRate }
          : {}),
        ...(updates.loanType !== undefined ? { loan_type: updates.loanType } : {}),
        ...(updates.interestRatePeriod !== undefined
          ? { interest_rate_period: updates.interestRatePeriod }
          : {}),
        ...(updates.quotedTotalRepayable !== undefined
          ? { quoted_total_repayable: updates.quotedTotalRepayable }
          : {}),
        ...(updates.termCount !== undefined ? { term_count: updates.termCount } : {}),
        ...(updates.termUnit !== undefined ? { term_unit: updates.termUnit } : {}),
        ...(updates.repaymentFrequency !== undefined
          ? { repayment_frequency: updates.repaymentFrequency }
          : {}),
        ...(updates.scheduledPaymentAmount !== undefined
          ? { scheduled_payment_amount: updates.scheduledPaymentAmount }
          : {}),
        ...(updates.nextPaymentDate !== undefined
          ? { next_payment_date: updates.nextPaymentDate }
          : {}),
        ...(updates.prepaymentTreatment !== undefined
          ? { prepayment_treatment: updates.prepaymentTreatment }
          : {}),
        ...(updates.targetPayoffDate !== undefined
          ? { target_payoff_date: updates.targetPayoffDate }
          : {}),
        ...(updates.isActive !== undefined ? { is_active: updates.isActive } : {}),
        ...(updates.categoryId !== undefined
          ? { category_id: updates.categoryId }
          : {}),
      },
    });

    await trySyncMutation(userId, mutation);
    debtMutationGeneration += 1;
  },

  deleteDebt: async (id) => {
    const { userId } = get();
    if (!userId) throw new Error("User not authenticated");
    debtMutationGeneration += 1;
    if (get().payments.some((payment) => payment.debtId === id)) {
      throw new Error("This debt has payment history and cannot be deleted.");
    }

    set((s) => {
      const next = s.debts.filter((d) => d.id !== id);
      void persistDebtSnapshot(userId, next, s.payments).catch(() => {});
      return { debts: next };
    });

    const mutation = await enqueueMutation(userId, {
      id: makeQueueId(),
      userId,
      createdAt: new Date().toISOString(),
      kind: "delete_debt",
      payload: { id },
    });

    await trySyncMutation(userId, mutation);
    debtMutationGeneration += 1;
  },

  settleTerminalPaymentMutation: async (userId, mutation, error) => {
    debtMutationGeneration += 1;
    const ownerGeneration = debtOwnerGeneration;
    const payload = mutation.payload ?? {};
    const amount = typeof payload.amount === "number" ? toPesewas(payload.amount) : null;
    const cachedRows = <T,>(value: string | null, convert: (row: any) => T): T[] => {
      if (!value) return [];
      try {
        const rows = JSON.parse(value);
        return Array.isArray(rows) ? rows.map(convert) : [];
      } catch {
        return [];
      }
    };
    for (;;) {
      const observedVersion = debtCacheWriteVersions.get(userId) ?? 0;
      const observedTail = debtCacheWriteTails.get(userId);
      if (observedTail) await observedTail.catch(() => undefined);
      const { debts: cachedDebts, payments: cachedPayments } = await readDebtSnapshotCache(userId);
      if ((debtCacheWriteVersions.get(userId) ?? 0) !== observedVersion) continue;
      const activeState = get();
      const useActiveState = activeState.userId === userId && !activeState.isLoading;
      let debts = useActiveState ? activeState.debts : cachedRows(cachedDebts, debtFromRow);
      let payments = useActiveState ? activeState.payments : cachedRows(cachedPayments, (row) => row as DebtPayment);
      let changed = false;
      if (mutation.kind === "record_debt_payment") {
        const clientId = typeof payload.client_id === "string" ? payload.client_id : null;
        const debtId = typeof payload.debt_id === "string" ? payload.debt_id : null;
        if (!clientId || !debtId || amount == null || amount <= 0) return;
        const pendingPayment = payments.find((payment) => payment.id === clientId && payment.isPending);
        if (!pendingPayment) return;
        const confirmedRemaining = typeof payload.confirmed_remaining_amount === "number"
          ? toPesewas(payload.confirmed_remaining_amount)
          : null;
        const projectedRemaining = typeof payload.projected_remaining_amount === "number"
          ? toPesewas(payload.projected_remaining_amount)
          : null;
        const confirmedMissing = payload.confirmed_debt_missing === true;
        const replayedPendingIds = new Set([
          ...(Array.isArray(payload.replayed_pending_record_ids) ? payload.replayed_pending_record_ids : []),
          ...(Array.isArray(payload.replayed_pending_void_ids) ? payload.replayed_pending_void_ids : []),
        ].filter((id): id is string => typeof id === "string"));
        const pendingRecordSnapshots = new Map(
          (Array.isArray(payload.pending_record_snapshots) ? payload.pending_record_snapshots : [])
            .filter((row): row is { id: string; remaining_before: number; remaining_after: number; is_balance_projected: boolean } =>
              !!row && typeof row === "object" && typeof row.id === "string" &&
              typeof row.remaining_before === "number" && typeof row.remaining_after === "number" &&
              typeof row.is_balance_projected === "boolean")
            .map((row) => [row.id, row]),
        );
        debts = confirmedMissing
          ? debts.filter((debt) => debt.id !== debtId)
          : debts.map((debt) => {
              if (debt.id !== debtId) return debt;
              const remaining = projectedRemaining ?? (confirmedRemaining != null
                ? confirmedRemaining
                : pendingPayment.isBalanceProjected === false
                  ? toPesewas(debt.remainingAmount) ?? 0
                  : Math.min(
                      toPesewas(debt.totalAmount) ?? Number.MAX_SAFE_INTEGER,
                      (toPesewas(debt.remainingAmount) ?? 0) + amount,
                    ));
              return { ...debt, remainingAmount: fromPesewas(remaining), isActive: remaining > 0, updatedAt: new Date().toISOString() };
            });
        payments = payments
          .filter((payment) => payment.id !== clientId)
          .map((payment) => {
            if (payment.debtId !== debtId || (!payment.isPending && !payment.isVoidPending)) return payment;
            const snapshot = pendingRecordSnapshots.get(payment.id);
            return {
              ...payment,
              ...(snapshot ? {
                remainingBefore: snapshot.remaining_before,
                remainingAfter: snapshot.remaining_after,
                isBalanceProjected: snapshot.is_balance_projected,
              } : { isBalanceProjected: replayedPendingIds.has(payment.id) }),
            };
          });
        changed = true;
      } else if (mutation.kind === "void_debt_payment") {
        const paymentId = typeof payload.payment_id === "string" ? payload.payment_id : null;
        if (!paymentId) return;
        const payment = payments.find((item) => item.id === paymentId);
        if (!payment?.isVoidPending) return;
        const paymentPesewas = amount ?? toPesewas(payment.amount);
        if (paymentPesewas == null || paymentPesewas <= 0) return;
        const confirmedRemaining = typeof payload.confirmed_remaining_amount === "number"
          ? toPesewas(payload.confirmed_remaining_amount)
          : null;
        const projectedRemaining = typeof payload.projected_remaining_amount === "number"
          ? toPesewas(payload.projected_remaining_amount)
          : null;
        const confirmedMissing = payload.confirmed_debt_missing === true;
        const confirmedVoidedAt = typeof payload.confirmed_voided_at === "string" ? payload.confirmed_voided_at : null;
        const replayedPendingIds = new Set([
          ...(Array.isArray(payload.replayed_pending_record_ids) ? payload.replayed_pending_record_ids : []),
          ...(Array.isArray(payload.replayed_pending_void_ids) ? payload.replayed_pending_void_ids : []),
        ].filter((id): id is string => typeof id === "string"));
        const pendingRecordSnapshots = new Map(
          (Array.isArray(payload.pending_record_snapshots) ? payload.pending_record_snapshots : [])
            .filter((row): row is { id: string; remaining_before: number; remaining_after: number; is_balance_projected: boolean } =>
              !!row && typeof row === "object" && typeof row.id === "string" &&
              typeof row.remaining_before === "number" && typeof row.remaining_after === "number" &&
              typeof row.is_balance_projected === "boolean")
            .map((row) => [row.id, row]),
        );
        debts = confirmedMissing
          ? debts.filter((debt) => debt.id !== payment.debtId)
          : debts.map((debt) => {
              if (debt.id !== payment.debtId) return debt;
              const remaining = projectedRemaining ?? (confirmedRemaining != null
                ? confirmedRemaining
                : payment.isBalanceProjected === false
                  ? toPesewas(debt.remainingAmount) ?? 0
                : Math.max(0, (toPesewas(debt.remainingAmount) ?? 0) - paymentPesewas));
              return { ...debt, remainingAmount: fromPesewas(remaining), isActive: remaining > 0, updatedAt: new Date().toISOString() };
            });
        payments = payments.map((item) => item.id === paymentId
          ? { ...item, voidedAt: confirmedVoidedAt, isVoidPending: false, voidSyncError: confirmedVoidedAt ? undefined : error }
          : item.debtId === payment.debtId && (item.isPending || item.isVoidPending)
            ? (() => {
                const snapshot = pendingRecordSnapshots.get(item.id);
                return {
                  ...item,
                  ...(snapshot ? {
                    remainingBefore: snapshot.remaining_before,
                    remainingAfter: snapshot.remaining_after,
                    isBalanceProjected: snapshot.is_balance_projected,
                  } : { isBalanceProjected: replayedPendingIds.has(item.id) }),
                };
              })()
            : item);
        changed = true;
      }
      if (!changed) return;
      if ((debtCacheWriteVersions.get(userId) ?? 0) !== observedVersion) continue;
      const write = persistDebtSnapshot(userId, debts, payments);
      const writeVersion = debtCacheWriteVersions.get(userId) ?? 0;
      await write;
      if ((debtCacheWriteVersions.get(userId) ?? 0) !== writeVersion) continue;
      if (get().userId === userId && debtOwnerGeneration === ownerGeneration) set({ debts, payments });
      return;
    }
  },

  recordPayment: async (id, amount, details, paymentId) => {
    const { userId } = get();
    if (!userId) throw new Error("User not authenticated");
    return withDebtMutationLock(userId, id, async () => {
    debtMutationGeneration += 1;
    const { userId: currentUserId, debts } = get();
    if (currentUserId !== userId) throw new Error("Your account changed. Sign in again before recording this payment.");
    const ownerGeneration = debtOwnerGeneration;
    const saved = paymentId ? get().payments.find((payment) => payment.id === paymentId) : undefined;
    if (saved) return saved;

    const debt = debts.find((d) => d.id === id);
    if (!debt) throw new Error("Debt not found");
    const amountPesewas = toPesewas(amount);
    const remainingPesewas = toPesewas(debt.remainingAmount);
    if (amountPesewas == null || remainingPesewas == null || amountPesewas <= 0 || amountPesewas > remainingPesewas) {
      throw new Error("Payment must be greater than zero and no more than the remaining balance.");
    }
    const budgetState = useBudgetStore.getState().state;
    if (
      !budgetState ||
      budgetState.userId !== userId ||
      !budgetState.cycles.some((cycle) => cycle.id === details.cycleId)
    ) {
      throw new Error("A budget cycle is required to record a debt payment.");
    }

    const newRemaining = fromPesewas(Math.max(0, remainingPesewas - amountPesewas));
    const normalizedAmount = fromPesewas(amountPesewas);
    const isActive = newRemaining > 0;
    const now = new Date().toISOString();
    const clientId = paymentId ?? uuidv4();
    const budgetTransactionId = uuidv4();
    const payment: DebtPayment = {
      id: clientId,
      userId,
      debtId: id,
      amount: normalizedAmount,
      remainingBefore: debt.remainingAmount,
      remainingAfter: newRemaining,
      interestRateAtPayment: details.interestRateAtPayment,
      budgetTransactionId,
      cycleId: details.cycleId,
      categoryId: details.categoryId,
      occurredAt: details.occurredAt,
      createdAt: now,
      source: "app",
      isPending: true,
      isBalanceProjected: true,
    };

    const transaction: BudgetTransaction = {
      id: budgetTransactionId,
      userId,
      cycleId: details.cycleId,
      bucket: "needs",
      categoryId: details.categoryId,
      amount: normalizedAmount,
      note: "Debt Payment",
      occurredAt: details.occurredAt,
      source: "manual",
      debtId: id,
      createdAt: now,
    };

    const mutation = await enqueueMutation(userId, {
      id: clientId,
      userId,
      createdAt: now,
      kind: "record_debt_payment",
      payload: {
        client_id: clientId,
        debt_id: id,
        amount: normalizedAmount,
        budget_transaction_id: budgetTransactionId,
        cycle_id: details.cycleId,
        category_id: details.categoryId,
        occurred_at: details.occurredAt,
        interest_rate_at_payment: details.interestRateAtPayment,
      },
    });
    assertCurrentDebtOwner(userId, ownerGeneration);

    set((s) => {
      const next = s.debts.map((d) =>
        d.id === id
          ? {
              ...d,
              remainingAmount: newRemaining,
              isActive,
              updatedAt: now,
            }
          : d
      );
      const payments = [payment, ...s.payments];
      void persistDebtSnapshot(userId, next, payments).catch(() => {});
      return { debts: next, payments };
    });

    const currentBudget = useBudgetStore.getState().state;
    if (currentBudget?.userId === userId) {
      const nextBudget = {
        ...currentBudget,
        transactions: [transaction, ...currentBudget.transactions],
        updatedAt: now,
      };
      try {
        await useBudgetStore.getState().persistState(nextBudget);
      } catch (error) {
        log.error("Failed to cache linked debt payment transaction", error);
      }
      assertCurrentDebtOwner(userId, ownerGeneration);
    }

    const syncResult = await trySyncMutationWithin(userId, mutation, DEBT_PAYMENT_SYNC_WAIT_MS);
    debtMutationGeneration += 1;
    assertCurrentDebtOwner(userId, ownerGeneration);
    if (!syncResult.ok && syncResult.terminal) {
      await get().settleTerminalPaymentMutation(userId, mutation, syncResult.error);
      throw new Error(`Payment was not recorded: ${syncResult.error}`);
    }
    const reconciledPayment = syncResult.ok ? get().payments.find((item) => item.id === clientId) : null;
    const updatedPayment = reconciledPayment
      ? { ...reconciledPayment, isPending: false, syncError: undefined }
      : { ...payment, isPending: !syncResult.ok };
    if (!syncResult.ok) updatedPayment.syncError = syncResult.error;
    set((s) => ({
      payments: s.payments.map((item) => item.id === clientId ? updatedPayment : item),
    }));
    void persistDebtSnapshot(userId, get().debts, get().payments).catch(() => {});
    return updatedPayment;
    });
  },

  voidPayment: async (paymentId) => {
    const { userId, payments } = get();
    if (!userId) throw new Error("User not authenticated");
    const payment = payments.find((item) => item.id === paymentId);
    if (!payment) throw new Error("Payment not found");
    return withDebtMutationLock(userId, payment.debtId, async () => {
    debtMutationGeneration += 1;
    if (get().userId !== userId) throw new Error("Your account changed. Sign in again before voiding this payment.");
    const ownerGeneration = debtOwnerGeneration;
    const payment = get().payments.find((item) => item.id === paymentId);
    if (!payment) throw new Error("Payment not found");
    if (payment.source !== "app") {
      throw new Error("This older payment has no recorded balance snapshot and cannot be voided safely.");
    }
    if (payment.voidedAt || payment.isVoidPending) {
      throw new Error("This payment is already being voided or has been voided.");
    }
    if (payment.isPending) throw new Error("Wait for this payment to sync before voiding it.");
    const debt = get().debts.find((item) => item.id === payment.debtId);
    if (!debt) throw new Error("Debt not found");
    const currentPesewas = toPesewas(debt.remainingAmount);
    const paymentPesewas = toPesewas(payment.amount);
    const totalPesewas = toPesewas(debt.totalAmount);
    if (currentPesewas == null || paymentPesewas == null || totalPesewas == null) {
      throw new Error("Debt balance is invalid. Refresh debt history before voiding this payment.");
    }
    const restoredPesewas = currentPesewas + paymentPesewas;
    if (restoredPesewas > totalPesewas) {
      throw new Error("Voiding this payment would exceed the recorded original balance.");
    }
    const restoredBalance = fromPesewas(restoredPesewas);

    const now = new Date().toISOString();
    const clientId = uuidv4();
    const mutation = await enqueueMutation(userId, {
      id: clientId,
      userId,
      createdAt: now,
      kind: "void_debt_payment",
      payload: {
        client_id: clientId,
        payment_id: payment.id,
        debt_id: payment.debtId,
        amount: payment.amount,
        budget_transaction_id: payment.budgetTransactionId,
        cycle_id: payment.cycleId,
        bucket: "needs",
        category_id: payment.categoryId,
        occurred_at: payment.occurredAt,
      },
    });
    assertCurrentDebtOwner(userId, ownerGeneration);

    set((state) => {
      const updatedPayments = state.payments.map((item) =>
        item.id === payment.id
          ? { ...item, voidedAt: now, isVoidPending: true, isBalanceProjected: true, voidSyncError: undefined }
          : item,
      );
      const updatedDebts = state.debts.map((item) =>
        item.id === debt.id
          ? { ...item, remainingAmount: restoredBalance, isActive: restoredBalance > 0, updatedAt: now }
          : item,
      );
      void persistDebtSnapshot(userId, updatedDebts, updatedPayments).catch(() => {});
      return { payments: updatedPayments, debts: updatedDebts };
    });

    const budgetState = useBudgetStore.getState().state;
    if (budgetState?.userId === userId) {
      const updatedBudget = {
        ...budgetState,
        transactions: budgetState.transactions.map((transaction) =>
          transaction.id === payment.budgetTransactionId
            ? { ...transaction, amount: 0, note: "Voided Debt Payment" }
            : transaction,
        ),
        updatedAt: now,
      };
      try {
        await useBudgetStore.getState().persistState(updatedBudget);
      } catch (error) {
        log.error("Failed to cache voided debt payment transaction", error);
      }
      assertCurrentDebtOwner(userId, ownerGeneration);
    }

    const syncResult = await trySyncMutation(userId, mutation);
    debtMutationGeneration += 1;
    assertCurrentDebtOwner(userId, ownerGeneration);
    if (!syncResult.ok && syncResult.terminal) {
      await get().settleTerminalPaymentMutation(userId, mutation, syncResult.error);
      const reconciledPayment = get().payments.find((item) => item.id === payment.id);
      if (reconciledPayment?.voidedAt && !reconciledPayment.isVoidPending) return reconciledPayment;
      throw new Error(`Payment could not be voided: ${syncResult.error}`);
    }
    const reconciledPayment = syncResult.ok ? get().payments.find((item) => item.id === payment.id) : null;
    const updatedPayment: DebtPayment = reconciledPayment
      ? { ...reconciledPayment, isVoidPending: false, voidSyncError: undefined }
      : {
          ...payment,
          voidedAt: now,
          isVoidPending: !syncResult.ok,
          voidSyncError: syncResult.ok ? undefined : syncResult.error,
        };
    set((state) => ({
      payments: state.payments.map((item) => item.id === payment.id ? updatedPayment : item),
    }));
    void persistDebtSnapshot(userId, get().debts, get().payments).catch(() => {});
    return updatedPayment;
    });
  },
}));

useDebtStore.subscribe((state, previousState) => {
  if (state.userId !== previousState.userId) debtOwnerGeneration += 1;
});
