import type {
  BudgetBucket,
  RecurringExpense,
  RecurringExpenseFrequency,
} from "@/types/budget";
import { enqueueMutation, loadBudgetQueue } from "@/utils/budgetStorage";
import { createFreshness, keepIfSame } from "@/utils/storeFreshness";
import { flushBudgetQueue } from "@/utils/budgetSync";
import { log } from "@/utils/logger";
import {
  isValidISODate,
  parseOptionalRecurringEndDateYmd,
  recurringEndDateError,
  toLocalDateYmd,
} from "@/utils/recurringHelpers";
import { supabase } from "@/utils/supabase";
import { uuidv4 } from "@/utils/uuid";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

export type AddRecurringExpenseParams = {
  name: string;
  amount: number;
  frequency: RecurringExpenseFrequency;
  bucket: BudgetBucket;
  categoryId?: string | null;
  startDate?: string;
  endDate?: string | null;
  autoAllocate?: boolean;
};

export type UpdateRecurringExpenseParams = {
  name?: string;
  amount?: number;
  frequency?: RecurringExpenseFrequency;
  bucket?: BudgetBucket;
  categoryId?: string | null;
  endDate?: string | null;
  isActive?: boolean;
  autoAllocate?: boolean;
};

const RECURRING_CACHE_PREFIX = "@cediwise_cache_recurring_expenses:";

function recurringCacheKey(userId: string): string {
  return `${RECURRING_CACHE_PREFIX}${userId}`;
}

const FLUSH_USER_MESSAGE =
  "Saved on this device. Cloud sync will retry; check the sync queue if this persists.";

const RECURRING_FLUSH_DEBOUNCE_MS = 400;
const recurringFlushTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleRecurringBudgetFlush(
  userId: string,
  get: () => RecurringExpensesStore,
  set: (partial: Partial<RecurringExpensesStore>) => void,
): void {
  const existing = recurringFlushTimers.get(userId);
  if (existing) clearTimeout(existing);
  recurringFlushTimers.set(
    userId,
    setTimeout(() => {
      recurringFlushTimers.delete(userId);
      void flushBudgetQueue(userId)
        .then((r) => afterRecurringFlush(userId, r, get, set))
        .catch((err) => {
          log.error("[recurringExpenses] flushBudgetQueue failed", err);
          if (get().userId !== userId) return;
          set({ budgetQueueFlushError: FLUSH_USER_MESSAGE });
        });
    }, RECURRING_FLUSH_DEBOUNCE_MS),
  );
}

function afterRecurringFlush(
  userId: string,
  result: { okCount: number; failCount: number },
  get: () => RecurringExpensesStore,
  set: (partial: Partial<RecurringExpensesStore>) => void,
) {
  if (result.failCount === 0) return;
  if (get().userId !== userId) return;
  set({ budgetQueueFlushError: FLUSH_USER_MESSAGE });
}

function toRecurringRow(expense: RecurringExpense): Record<string, unknown> {
  return {
    id: expense.id,
    user_id: expense.userId,
    name: expense.name,
    amount: expense.amount,
    frequency: expense.frequency,
    bucket: expense.bucket,
    category_id: expense.categoryId,
    start_date: expense.startDate,
    end_date: expense.endDate,
    is_active: expense.isActive,
    auto_allocate: expense.autoAllocate,
    created_at: expense.createdAt,
    updated_at: expense.updatedAt,
    ...(expense.version !== undefined ? { version: expense.version } : {}),
  };
}

function recurringFromRow(row: any): RecurringExpense {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    amount: Number(row.amount),
    frequency: row.frequency as RecurringExpenseFrequency,
    bucket: row.bucket as BudgetBucket,
    categoryId: row.category_id,
    startDate: row.start_date,
    endDate: row.end_date,
    isActive: row.is_active,
    autoAllocate: row.auto_allocate !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(Number.isSafeInteger(Number(row.version)) && Number(row.version) > 0
      ? { version: Number(row.version) }
      : {}),
  };
}

type QueuedMutation = Awaited<ReturnType<typeof loadBudgetQueue>>["items"][number];

/** Replays unsynced changes over server rows so a reload cannot hide or undo them. */
function applyPendingRecurring(
  rows: Record<string, unknown>[],
  pending: QueuedMutation[],
): Record<string, unknown>[] {
  let next = rows;
  for (const m of pending) {
    const payload = m.payload as Record<string, unknown>;
    if (m.kind === "insert_recurring_expense") {
      if (!next.some((r) => r.id === payload.id)) {
        next = [{ created_at: m.createdAt, updated_at: m.createdAt, ...payload }, ...next];
      }
    } else if (m.kind === "update_recurring_expense") {
      const {
        expected_version: expectedVersion,
        user_id: _userId,
        intent_uuid: _intentId,
        resolution_conflict_id: _conflictId,
        ...patch
      } = payload;
      next = next.map((r) => (r.id === payload.id ? {
        ...r,
        ...patch,
        ...(typeof expectedVersion === "number" ? { version: expectedVersion + 1 } : {}),
      } : r));
    } else if (m.kind === "delete_recurring_expense") {
      next = next.filter((r) => r.id !== payload.id);
    }
  }
  return next;
}

export type RecurringExpensesStoreState = {
  userId: string | null;
  recurringExpenses: RecurringExpense[];
  isLoading: boolean;
  error: string | null;
  /** Set when a background `flushBudgetQueue` fails after recurring CRUD; clear after surfacing. */
  budgetQueueFlushError: string | null;
};

export type RecurringExpensesStoreActions = {
  initForUser: (userId: string | null) => Promise<void>;
  loadRecurringExpenses: () => Promise<void>;
  addRecurringExpense: (params: AddRecurringExpenseParams, expectedUserId?: string) => Promise<string>;
  updateRecurringExpense: (
    id: string,
    params: UpdateRecurringExpenseParams,
    options?: {
      deferSync?: boolean;
      mutationId?: string;
      intentId?: string;
      expectedVersion?: number;
      conflictResolutionId?: string;
    },
  ) => Promise<string>;
  deleteRecurringExpense: (id: string) => Promise<void>;
  clearBudgetQueueFlushError: () => void;
};

export type RecurringExpensesStore = RecurringExpensesStoreState &
  RecurringExpensesStoreActions;

const freshness = createFreshness();

export const useRecurringExpensesStore = create<RecurringExpensesStore>(
  (set, get) => ({
    userId: null,
    recurringExpenses: [],
    isLoading: true,
    error: null,
    budgetQueueFlushError: null,

    clearBudgetQueueFlushError: () => set({ budgetQueueFlushError: null }),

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
        isLoading: true,
        budgetQueueFlushError: null,
        error: null,
      });
      if (!userId) {
        set({ recurringExpenses: [], isLoading: false });
        return;
      }
      await get().loadRecurringExpenses();
    },

    loadRecurringExpenses: async () => {
      const { userId } = get();
      if (!userId) {
        set({ recurringExpenses: [], isLoading: false });
        return;
      }
      if (!supabase) {
        set({ error: "Supabase not configured", isLoading: false });
        return;
      }

      const startUserId = userId;
      set({ isLoading: true, error: null });

      const cached = await AsyncStorage.getItem(recurringCacheKey(startUserId));
      if (cached && get().userId === startUserId) {
        try {
          const rows = JSON.parse(cached) as any[];
          set({
            recurringExpenses: keepIfSame(
              get().recurringExpenses,
              rows.map(recurringFromRow),
            ),
            isLoading: false,
          });
        } catch {
          // ignore malformed cache
        }
      }

      try {
        // Read the queue on both sides of the fetch: a change can sync, or be made, meanwhile.
        const queuedBefore = (await loadBudgetQueue(startUserId)).items;
        const { data, error: fetchError } = await supabase
          .from("recurring_expenses")
          .select("*")
          .eq("user_id", startUserId)
          .order("created_at", { ascending: false });

        if (fetchError) throw fetchError;

        if (get().userId !== startUserId) return;

        const queuedAfter = (await loadBudgetQueue(startUserId)).items;
        if (get().userId !== startUserId) return;
        // The queue lists newest first; changes must replay in the order they were made.
        const oldestFirst = [...queuedBefore].reverse().concat([...queuedAfter].reverse());
        const pending = [...new Map(oldestFirst.map((m) => [m.id, m])).values()];

        let expenses: RecurringExpense[] = applyPendingRecurring(data || [], pending).map(
          recurringFromRow,
        );

        const today = toLocalDateYmd(new Date());
        const pendingRecurringUpdates = new Set(
          [...queuedBefore, ...queuedAfter]
            .filter((m) => m.kind === "update_recurring_expense")
            .map((m) => String(m.payload.id)),
        );
        const expiredActive = expenses.filter(
          (e) => e.isActive && e.endDate && e.endDate < today,
        );
        if (expiredActive.length > 0) {
          const nowIso = new Date().toISOString();
          const deactivatedIds = new Set<string>();
          for (const e of expiredActive) {
            const serverRow = (data ?? []).find((row: Record<string, unknown>) => row.id === e.id);
            if (pendingRecurringUpdates.has(e.id) || !Number.isSafeInteger(Number(serverRow?.version))) continue;
            const { data: changedRows, error: upErr } = await supabase
              .from("recurring_expenses")
              .update({ is_active: false, updated_at: nowIso })
              .eq("id", e.id)
              .eq("user_id", startUserId)
              .eq("version", Number(serverRow.version))
              // Skips the write if the end date was extended since we read it.
              .lt("end_date", today)
              .select("id");
            if (upErr) {
              log.error(
                "[recurringExpenses] expired auto-deactivate failed",
                { expenseId: e.id, userId: startUserId, error: upErr.message },
              );
            } else if (Array.isArray(changedRows) && changedRows.length > 0) {
              deactivatedIds.add(e.id);
            }
          }
          expenses = expenses.map((row) =>
            deactivatedIds.has(row.id)
              ? { ...row, isActive: false, updatedAt: nowIso, version: (row.version ?? 0) + 1 }
              : row,
          );
        }

        // The expiry write above is awaited; an account switch during it must not publish these plans.
        if (get().userId !== startUserId) return;
        set({
          recurringExpenses: keepIfSame(get().recurringExpenses, expenses),
        });
        freshness.mark(startUserId);

        await AsyncStorage.setItem(
          recurringCacheKey(startUserId),
          JSON.stringify(expenses.map(toRecurringRow)),
        );
      } catch (err) {
        if (get().userId !== startUserId) return;
        log.error("Failed to load recurring expenses:", err);
        set({
          error:
            err instanceof Error
              ? err.message
              : "Failed to load recurring expenses",
        });
      } finally {
        if (get().userId === startUserId) {
          set({ isLoading: false });
        }
      }
    },

    addRecurringExpense: async (params, expectedUserId) => {
      const { userId } = get();
      if (!userId) throw new Error("User not authenticated");
      if (expectedUserId && userId !== expectedUserId) {
        throw new Error("Account changed before the recurring expense could be saved.");
      }

      const endParsed = parseOptionalRecurringEndDateYmd(params.endDate);
      if (!endParsed.ok) throw new Error(endParsed.error);

      const id = uuidv4();
      const now = new Date().toISOString();
      const startDate = params.startDate ?? toLocalDateYmd(new Date());
      if (!isValidISODate(startDate)) throw new Error("Start date must be a valid calendar date.");
      const rangeError = recurringEndDateError(endParsed.value, startDate);
      if (rangeError) throw new Error(rangeError);

      const newExpense: RecurringExpense = {
        id,
        userId,
        name: params.name,
        amount: params.amount,
        frequency: params.frequency,
        bucket: params.bucket,
        categoryId: params.categoryId,
        startDate,
        endDate: endParsed.value,
        isActive: true,
        autoAllocate: params.autoAllocate ?? true,
        createdAt: now,
        updatedAt: now,
        version: 1,
      };

      set((s) => {
        const next = [newExpense, ...s.recurringExpenses];
        AsyncStorage.setItem(
          recurringCacheKey(userId),
          JSON.stringify(next.map(toRecurringRow)),
        ).catch(() => {});
        return { recurringExpenses: next };
      });

      await enqueueMutation(userId, {
        id,
        userId,
        createdAt: now,
        kind: "insert_recurring_expense",
        payload: {
          id,
          user_id: userId,
          name: params.name,
          amount: params.amount,
          frequency: params.frequency,
          bucket: params.bucket,
          category_id: params.categoryId,
          start_date: startDate,
          end_date: endParsed.value,
          is_active: true,
          auto_allocate: params.autoAllocate ?? true,
        },
      });

      scheduleRecurringBudgetFlush(userId, get, set);
      return id;
    },

    updateRecurringExpense: async (id, params, options) => {
      const { userId } = get();
      if (!userId) throw new Error("User not authenticated");
      const currentExpense = get().recurringExpenses.find((expense) => expense.id === id);
      if (!currentExpense || !Number.isSafeInteger(currentExpense.version) || (currentExpense.version ?? 0) < 1) {
        throw new Error("Refresh this recurring expense before editing it.");
      }

      const mergeParams = { ...params };
      if (params.endDate !== undefined) {
        const endParsed = parseOptionalRecurringEndDateYmd(params.endDate);
        if (!endParsed.ok) throw new Error(endParsed.error);
        mergeParams.endDate = endParsed.value;
        const current = get().recurringExpenses.find((e) => e.id === id);
        const rangeError = current && recurringEndDateError(endParsed.value, current.startDate);
        if (rangeError) throw new Error(rangeError);
      }

      set((s) => {
        const next = s.recurringExpenses.map((expense) =>
          expense.id === id
            ? {
                ...expense,
                ...mergeParams,
                updatedAt: new Date().toISOString(),
                version: (options?.expectedVersion ?? currentExpense.version!) + 1,
              }
            : expense,
        );
        AsyncStorage.setItem(
          recurringCacheKey(userId),
          JSON.stringify(next.map(toRecurringRow)),
        ).catch(() => {});
        return { recurringExpenses: next };
      });

      const now = new Date().toISOString();
      const mutationId = options?.mutationId ?? uuidv4();
      const updatePayload: Record<string, unknown> = {
        id,
        user_id: userId,
        intent_uuid: options?.intentId ?? uuidv4(),
        expected_version: options?.expectedVersion ?? currentExpense.version,
        ...(options?.conflictResolutionId ? { resolution_conflict_id: options.conflictResolutionId } : {}),
      };
      if (params.name !== undefined) updatePayload.name = params.name;
      if (params.amount !== undefined) updatePayload.amount = params.amount;
      if (params.frequency !== undefined)
        updatePayload.frequency = params.frequency;
      if (params.bucket !== undefined) updatePayload.bucket = params.bucket;
      if (params.categoryId !== undefined)
        updatePayload.category_id = params.categoryId;
      if (mergeParams.endDate !== undefined)
        updatePayload.end_date = mergeParams.endDate;
      if (params.isActive !== undefined)
        updatePayload.is_active = params.isActive;
      if (params.autoAllocate !== undefined)
        updatePayload.auto_allocate = params.autoAllocate;

      await enqueueMutation(userId, {
        id: mutationId,
        userId,
        createdAt: now,
        kind: "update_recurring_expense",
        payload: updatePayload,
      });

      if (!options?.deferSync) scheduleRecurringBudgetFlush(userId, get, set);
      return mutationId;
    },

    deleteRecurringExpense: async (id) => {
      const { userId } = get();
      if (!userId) throw new Error("User not authenticated");

      set((s) => {
        const next = s.recurringExpenses.filter((e) => e.id !== id);
        AsyncStorage.setItem(
          recurringCacheKey(userId),
          JSON.stringify(next.map(toRecurringRow)),
        ).catch(() => {});
        return { recurringExpenses: next };
      });

      const now = new Date().toISOString();
      await enqueueMutation(userId, {
        id: uuidv4(),
        userId,
        createdAt: now,
        kind: "delete_recurring_expense",
        payload: { id },
      });

      scheduleRecurringBudgetFlush(userId, get, set);
    },
  }),
);
