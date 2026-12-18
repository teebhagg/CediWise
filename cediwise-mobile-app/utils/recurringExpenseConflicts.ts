import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BudgetMutation } from "@/types/budget";
import {
  loadBudgetQueue,
  clearBudgetMutationTerminalFailure,
  recordBudgetMutationTerminalFailure,
  removeQueuedMutation,
} from "@/utils/budgetStorage";
import { isUuid } from "@/utils/uuid";
import { uuidv4 } from "@/utils/uuid";
import { withOutboxFlushLock } from "@/utils/offlineOutbox";

export const RECURRING_EXPENSE_CONFLICT_ERROR =
  "This recurring expense changed elsewhere. Choose which version to keep.";

export type RecurringExpenseConflict = {
  recordId: string;
  mine: Record<string, unknown>;
  retryMutationId?: string;
  retryIntentId?: string;
  retryExpectedVersion?: number;
  retryApplied?: boolean;
};

const KEY_PREFIX = "@cediwise_recurring_expense_conflicts:";
const listeners = new Set<() => void>();
const key = (userId: string) => `${KEY_PREFIX}${userId}`;

export function subscribeRecurringExpenseConflicts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function loadRecurringExpenseConflicts(userId: string): Promise<RecurringExpenseConflict[]> {
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(key(userId))) ?? "[]");
    return Array.isArray(parsed) ? parsed as RecurringExpenseConflict[] : [];
  } catch {
    return [];
  }
}

async function save(userId: string, conflicts: RecurringExpenseConflict[]): Promise<void> {
  await AsyncStorage.setItem(key(userId), JSON.stringify(conflicts));
  listeners.forEach((listener) => listener());
}

export async function dropRecurringExpenseConflict(userId: string, recordId: string): Promise<void> {
  await save(userId, (await loadRecurringExpenseConflicts(userId)).filter((item) => item.recordId !== recordId));
}

/** Keeps the durable choice until a reload has actually succeeded. */
export async function refreshThenDropRecurringExpenseConflict(
  userId: string,
  recordId: string,
  refresh: () => Promise<void>,
  readRefreshError: () => string | null,
): Promise<void> {
  await refresh();
  const error = readRefreshError();
  if (error) throw new Error(error);
  await dropRecurringExpenseConflict(userId, recordId);
}

export async function setRecurringExpenseConflictRetry(
  userId: string,
  recordId: string,
  retryMutationId: string,
  retryIntentId: string,
  retryExpectedVersion: number,
): Promise<void> {
  const conflicts = await loadRecurringExpenseConflicts(userId);
  const current = conflicts.find((item) => item.recordId === recordId);
  if (!current) throw new Error("The saved recurring expense conflict is no longer available.");
  const next: RecurringExpenseConflict = {
    ...current,
    retryMutationId,
    retryIntentId,
    retryExpectedVersion,
    retryApplied: false,
  };
  await save(userId, [...conflicts.filter((item) => item.recordId !== recordId), next]);
}

/** Writes the recoverable identity before enqueue can make the retry visible to a flush. */
export async function createRecurringExpenseConflictRetry(
  userId: string,
  recordId: string,
  expectedVersion: number,
  enqueue: (identity: { mutationId: string; intentId: string; expectedVersion: number; conflictRecordId: string }) => Promise<void>,
): Promise<{ mutationId: string; intentId: string }> {
  const mutationId = uuidv4();
  const intentId = uuidv4();
  await setRecurringExpenseConflictRetry(userId, recordId, mutationId, intentId, expectedVersion);
  await enqueue({ mutationId, intentId, expectedVersion, conflictRecordId: recordId });
  return { mutationId, intentId };
}

/** Repairs a conflict link from the tagged outbox entry before a flush can send it. */
export async function ensureRecurringExpenseConflictRetryLinked(
  userId: string,
  mutationId: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const recordId = payload.resolution_conflict_id;
  const intentId = payload.intent_uuid;
  const expectedVersion = payload.expected_version;
  if (typeof recordId !== "string" || recordId !== payload.id || !isUuid(intentId) ||
    !Number.isSafeInteger(expectedVersion) || Number(expectedVersion) < 1) return false;

  const existingConflicts = await loadRecurringExpenseConflicts(userId);
  const current = existingConflicts.find((item) => item.recordId === recordId);
  if (current?.retryMutationId &&
    (current.retryMutationId !== mutationId || current.retryIntentId !== intentId)) return false;
  const allowed = new Set(["name", "amount", "frequency", "bucket", "category_id", "end_date", "is_active", "auto_allocate"]);
  const mine = Object.fromEntries(Object.entries(payload).filter(([field]) => allowed.has(field)));
  const next: RecurringExpenseConflict = {
    ...(current ?? { recordId, mine }),
    ...(current ? {} : { mine }),
    retryMutationId: mutationId,
    retryIntentId: intentId,
    retryExpectedVersion: Number(expectedVersion),
    retryApplied: false,
  };
  await save(userId, [...existingConflicts.filter((item) => item.recordId !== recordId), next]);
  return true;
}

export async function markRecurringExpenseConflictRetryApplied(
  userId: string,
  recordId: string,
): Promise<void> {
  await save(userId, (await loadRecurringExpenseConflicts(userId)).map((item) => item.recordId === recordId
    ? { ...item, retryApplied: true }
    : item));
}

/** Verifies any attempted replacement write before dropping it from the queue. */
export async function reconcileAndDiscardQueuedRecurringExpenseUpdates(
  userId: string,
  recordId: string,
  readReceipt: (intentId: string) => Promise<{ data: unknown; error: { message?: string } | null }>,
): Promise<readonly string[]> {
  return withOutboxFlushLock(userId, async () => {
    const updates = (await loadBudgetQueue(userId)).items.filter(
      (item) => item.kind === "update_recurring_expense" && String(item.payload.id) === recordId,
    );
    for (const item of updates) {
      if (item.lastAttemptAt || item.retryCount > 0) {
        const intentId = item.payload.intent_uuid;
        if (!isUuid(intentId)) throw new Error("Saved recurring retry has no verifiable intent ID.");
        const { data, error } = await readReceipt(intentId);
        if (error) throw new Error(error.message ?? "Could not verify the saved recurring retry.");
        if (!Array.isArray(data) || data.length > 1 || (data.length === 1 && (
          data[0]?.intent_uuid !== intentId.toLowerCase() ||
          data[0]?.record_id !== recordId.toLowerCase() ||
          !["applied", "conflict", "not_found"].includes(data[0]?.outcome)
        ))) {
          throw new Error("Could not verify the saved recurring retry.");
        }
      }
    }
    for (const item of updates) {
      await removeQueuedMutation(userId, item.id);
      await clearBudgetMutationTerminalFailure(userId, item.id);
    }
    return updates.map((item) => item.id);
  });
}

/** Saves the user's latest queued update before removing the stale update chain. */
export async function keepRecurringExpenseConflict(
  userId: string,
  refused: BudgetMutation,
): Promise<readonly string[]> {
  const recordId = String(refused.payload.id);
  const queued = (await loadBudgetQueue(userId)).items.filter(
    (item) => item.kind === "update_recurring_expense" && String(item.payload.id) === recordId,
  );
  const updateChain = queued.length ? queued : [refused];
  const mine: Record<string, unknown> = {};
  const allowed = new Set(["name", "amount", "frequency", "bucket", "category_id", "end_date", "is_active", "auto_allocate"]);
  for (const item of [...updateChain].reverse()) {
    for (const [field, value] of Object.entries(item.payload)) {
      if (allowed.has(field)) mine[field] = value;
    }
  }

  await save(userId, [
    ...(await loadRecurringExpenseConflicts(userId)).filter((item) => item.recordId !== recordId),
    { recordId, mine },
  ]);
  for (const item of updateChain) {
    await recordBudgetMutationTerminalFailure(userId, item.id, RECURRING_EXPENSE_CONFLICT_ERROR);
    await removeQueuedMutation(userId, item.id);
  }
  return updateChain.map((item) => item.id);
}
