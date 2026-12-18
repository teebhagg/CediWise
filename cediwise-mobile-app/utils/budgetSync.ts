import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { isBudgetEngineMode } from "./budgetEngine";
import { getPostHogOptional } from "@/utils/analytics/posthogClientRef";
import type { BudgetMutation, BudgetMutationKind, BudgetTransaction } from "../types/budget";
import {
  flushOutbox,
  withOutboxFlushLock,
  type OutboxMutation,
  type OutboxPolicy,
} from "./offlineOutbox";
import {
  loadBudgetQueue,
  finalizeBudgetMutationProjection,
  rejectMissingBudgetMutation,
  recordBudgetMutationTerminalFailure,
  clearBudgetMutationTerminalFailure,
  readBudgetMutationTerminalFailure,
  removeQueuedMutation,
  updateBudgetState,
  updateQueuedMutation,
  updateQueuedMutationPayload,
} from "./budgetStorage";
import { EDIT_CONFLICT_ERROR, keepEditConflict } from "./editConflicts";
import {
  RECURRING_EXPENSE_CONFLICT_ERROR,
  ensureRecurringExpenseConflictRetryLinked,
  keepRecurringExpenseConflict,
} from "./recurringExpenseConflicts";
import { log } from "./logger";
import { mapBudgetHistoryRow } from "./budgetHistoryApi";
import { supabase } from "./supabase";
import { isUuid, uuidv4 } from "./uuid";

type AttemptResult = { ok: true } | { ok: false; error: string; terminal?: boolean };

type FlushResult = { okCount: number; failCount: number };
type BudgetOutboxMutation = BudgetMutation & OutboxMutation & { domain: "budget" };

export type DeleteCancellationResult = "canceled" | "already_deleted" | { error: string };

function isTransactionSnapshot(value: unknown, userId: string, recordId: string): value is BudgetTransaction {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Partial<BudgetTransaction>;
  return row.id === recordId && row.userId === userId && typeof row.cycleId === "string" &&
    ["needs", "wants", "savings"].includes(String(row.bucket)) && Number.isFinite(row.amount) &&
    typeof row.occurredAt === "string" && typeof row.createdAt === "string" &&
    (row.source === "manual" || row.source === "sms_webhook");
}

function mapQueuedTransactionInsert(mutation: BudgetMutation, userId: string, recordId: string): BudgetTransaction | null {
  const payload = mutation.payload as Record<string, unknown>;
  if (mutation.kind !== "insert_transaction" || payload.id !== recordId) return null;
  try {
    return mapBudgetHistoryRow({
      ...payload,
      user_id: userId,
      occurred_at: payload.occurred_at ?? payload.occurredAt,
      created_at: payload.created_at ?? payload.createdAt ?? payload.occurred_at ?? payload.occurredAt,
    });
  } catch {
    return null;
  }
}

async function restoreTransactionAfterCanceledDelete(
  userId: string,
  transaction: BudgetTransaction,
): Promise<void> {
  await updateBudgetState(userId, (current) => {
    if (current.transactions.some((item) => item.id === transaction.id)) return current;
    return {
      ...current,
      transactions: [transaction, ...current.transactions],
      historyStage: null,
      historyCoverage: { ...(current.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
    };
  }, { skipEmit: true });
}

/** Resolve a durable cancel request only after checking the server receipt. */
async function resolveDeleteCancellation(
  userId: string,
  mutation: BudgetMutation,
): Promise<DeleteCancellationResult> {
  if (!supabase || await getActiveBudgetAccount() !== userId) {
    return { error: "Cancellation is saved. We’ll finish it when you’re back online." };
  }
  const payload = mutation.payload as Record<string, unknown>;
  const recordId = String(payload.id ?? "");
  const intentId = String(payload.intent_uuid ?? "");
  if (!isUuid(recordId) || !isUuid(intentId)) {
    return { error: "We couldn't verify this deletion. Keep it in your queue and try again." };
  }
  const { data, error } = await supabase.rpc("read_budget_mutation_receipt", { p_intent_uuid: intentId });
  if (await getActiveBudgetAccount() !== userId) {
    return { error: "Your account changed. Sign back in and try again." };
  }
  if (error || !Array.isArray(data)) {
    return { error: "We couldn't confirm whether this expense was deleted. Cancellation is saved and will finish when you’re back online." };
  }

  let restore: BudgetTransaction | null = null;
  if (data.length === 0) {
    const queue = await loadBudgetQueue(userId);
    const deleteIndex = queue.items.findIndex((item) => item.id === mutation.id);
    const earlier = deleteIndex < 0 ? [] : queue.items.slice(deleteIndex + 1).filter((item) =>
      item.userId === userId && String(item.payload.id ?? "").toLowerCase() === recordId.toLowerCase());
    const earlierInsert = earlier.find((item) => item.kind === "insert_transaction");
    const earlierUpdate = earlier.find((item) => item.kind === "update_transaction");
    const { data: currentRow, error: readError } = await supabase
      .from("budget_transactions")
      .select("*")
      .eq("id", recordId)
      .eq("user_id", userId)
      .maybeSingle();
    if (await getActiveBudgetAccount() !== userId) {
      return { error: "Your account changed. Sign back in and try again." };
    }
    if (readError) return { error: "We couldn't reload the latest expense. Cancellation is saved and will finish when you’re back online." };
    const snapshot = payload.local_transaction_snapshot;
    if (currentRow) {
      try { restore = mapBudgetHistoryRow(currentRow); }
      catch { return { error: "We couldn't safely restore this expense. Refresh your budget and try again." }; }
      if (earlierUpdate && isTransactionSnapshot(snapshot, userId, recordId)) {
        // Preserve the user's own pending edit while taking the current server
        // row as the base for non-edited fields and its current version.
        restore = {
          ...restore,
          bucket: snapshot.bucket,
          categoryId: snapshot.categoryId,
          amount: snapshot.amount,
          note: snapshot.note,
          occurredAt: snapshot.occurredAt,
        };
      }
    } else if (earlierInsert) {
      restore = isTransactionSnapshot(snapshot, userId, recordId)
        ? snapshot
        : mapQueuedTransactionInsert(earlierInsert, userId, recordId);
      if (!restore) return { error: "We couldn't safely restore this expense. Keep it in your queue and try again." };
    } else {
      // The server has no row and there is no pending create to restore.
      await removeQueuedMutation(userId, mutation.id);
      return "already_deleted";
    }
  } else {
    const receipt = checkMutationReceipt(data, intentId, recordId);
    if (receipt.ok) {
      await removeQueuedMutation(userId, mutation.id);
      return "already_deleted";
    }
    if (!receipt.terminal) {
      return { error: "We couldn't verify the deletion. Keep it in your queue and try again." };
    }
    if (receipt.error !== EDIT_CONFLICT_ERROR &&
      receipt.error !== "This budget record was removed on another device. The stale local edit was cleared.") {
      return { error: "We couldn't verify the deletion. Keep it in your queue and try again." };
    }
    const receiptRow = Array.isArray(data) && data.length === 1 ? data[0] as Record<string, unknown> : null;
    if (receipt.error === EDIT_CONFLICT_ERROR && receiptRow?.outcome === "conflict") {
      const { data: row, error: readError } = await supabase
        .from("budget_transactions")
        .select("*")
        .eq("id", recordId)
        .eq("user_id", userId)
        .maybeSingle();
      if (await getActiveBudgetAccount() !== userId) {
        return { error: "Your account changed. Sign back in and try again." };
      }
      if (readError) return { error: "We couldn't reload the latest expense. Connect to the internet and try again." };
      if (row) {
        try { restore = mapBudgetHistoryRow(row); }
        catch { return { error: "We couldn't safely restore this expense. Refresh your budget and try again." }; }
      }
    }
    if (!restore) {
      await removeQueuedMutation(userId, mutation.id);
      return "already_deleted";
    }
  }

  await restoreTransactionAfterCanceledDelete(userId, restore);
  await removeQueuedMutation(userId, mutation.id);
  return "canceled";
}

/** Cancel one queued expense deletion without risking a duplicate or stale restore. */
export async function cancelQueuedTransactionDelete(
  userId: string,
  mutationId: string,
): Promise<DeleteCancellationResult> {
  return withOutboxFlushLock(userId, async () => {
    const { items } = await loadBudgetQueue(userId);
    const mutation = items.find((item) => item.id === mutationId);
    if (!mutation || mutation.kind !== "delete_transaction" || mutation.userId !== userId) {
      return { error: "This deletion is no longer waiting in the queue." };
    }
    const payload = mutation.payload as Record<string, unknown>;
    await updateQueuedMutationPayload(userId, mutation.id, { ...payload, cancel_requested: true });
    return resolveDeleteCancellation(userId, mutation);
  });
}

/** Postgres unique_violation — safe to treat recurring inserts as already synced. */
export function isPostgresUniqueViolation(error: {
  code?: string;
  message?: string;
} | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "23505") return true;
  const msg = error.message ?? "";
  return msg.includes("duplicate key") && msg.includes("recurring_expense");
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  try {
    return JSON.stringify(e);
  } catch {
    return "Unknown error";
  }
}

/** PostgREST expects snake_case columns; camelCase keys cause schema-cache errors. */
function recurringExpensePayloadForDb(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const p = { ...payload };
  const bridges: [string, string][] = [
    ["userId", "user_id"],
    ["categoryId", "category_id"],
    ["startDate", "start_date"],
    ["endDate", "end_date"],
    ["isActive", "is_active"],
    ["autoAllocate", "auto_allocate"],
    ["createdAt", "created_at"],
    ["updatedAt", "updated_at"],
  ];
  for (const [camel, snake] of bridges) {
    if (camel in p && p[camel] !== undefined && p[snake] === undefined) {
      p[snake] = p[camel];
    }
    delete p[camel];
  }
  return p;
}

type ReceiptMutation = {
  entity: "transaction" | "category" | "recurring_expense";
  operation: "create" | "update" | "delete";
  conflictError?: string;
};

const RECEIPT_MUTATIONS: Partial<Record<BudgetMutationKind, ReceiptMutation>> = {
  insert_transaction: { entity: "transaction", operation: "create" },
  update_transaction: { entity: "transaction", operation: "update" },
  delete_transaction: { entity: "transaction", operation: "delete" },
  upsert_category: { entity: "category", operation: "create" },
  delete_category: { entity: "category", operation: "delete" },
  archive_category: { entity: "category", operation: "update" },
  update_category_limit: { entity: "category", operation: "update" },
  update_recurring_expense: {
    entity: "recurring_expense",
    operation: "update",
    conflictError: RECURRING_EXPENSE_CONFLICT_ERROR,
  },
};

function checkMutationReceipt(
  data: unknown,
  intentId: string,
  recordId: string,
  conflictError = EDIT_CONFLICT_ERROR,
): AttemptResult {
  const receipt: unknown = Array.isArray(data) && data.length === 1 ? data[0] : null;
  if (!receipt || typeof receipt !== "object" ||
    !("intent_uuid" in receipt) || receipt.intent_uuid !== intentId.toLowerCase() ||
    !("record_id" in receipt) || receipt.record_id !== recordId.toLowerCase() ||
    !("revision" in receipt) ||
    !((typeof receipt.revision === "number" && Number.isSafeInteger(receipt.revision) && receipt.revision >= 0) ||
      (typeof receipt.revision === "string" && /^\d+$/.test(receipt.revision)))) {
    return { ok: false, error: "Budget mutation receipt could not be verified. Retry sync." };
  }
  if ("outcome" in receipt && receipt.outcome === "applied") return { ok: true };
  if ("outcome" in receipt && receipt.outcome === "not_found") {
    return {
      ok: false,
      error: "This budget record was removed on another device. The stale local edit was cleared.",
      terminal: true,
    };
  }
  if ("outcome" in receipt && receipt.outcome === "conflict") {
    return { ok: false, error: conflictError, terminal: true };
  }
  return { ok: false, error: "Budget mutation outcome is unresolved. Retry sync." };
}

/** A removed target satisfies a delete; a refused (changed) one does not. */
function isAlreadyDeleted(receipt: AttemptResult, operation: ReceiptMutation["operation"]): boolean {
  return operation === "delete" && !receipt.ok && !!receipt.terminal && receipt.error !== EDIT_CONFLICT_ERROR;
}

async function getActiveBudgetAccount(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    return error ? null : data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

async function getActiveBudgetSessionIdentity(): Promise<{ userId: string; accessToken: string } | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    const session = data.session;
    return error || !session?.user.id || !session.access_token
      ? null
      : { userId: session.user.id, accessToken: session.access_token };
  } catch {
    return null;
  }
}

const ACCOUNT_CHANGED_ERROR = "Budget sync paused because the active account changed.";
const ACCOUNT_CHANGED: AttemptResult = { ok: false, error: ACCOUNT_CHANGED_ERROR, terminal: false };
const SESSION_UNAVAILABLE_ERROR =
  "Budget sync is waiting for a connection before it can confirm your session. It will retry when you're back online.";
const SESSION_UNAVAILABLE: AttemptResult = { ok: false, error: SESSION_UNAVAILABLE_ERROR, terminal: false };

/** Offline sessions are unreadable, not changed: report waiting instead of an account change. */
async function accountMismatchResult(): Promise<AttemptResult> {
  return (await budgetSessionUnreadable()) ? SESSION_UNAVAILABLE : ACCOUNT_CHANGED;
}

async function accountMismatchError(): Promise<string> {
  return (await budgetSessionUnreadable()) ? SESSION_UNAVAILABLE_ERROR : ACCOUNT_CHANGED_ERROR;
}

/**
 * True when the stored session could not be read (for example offline), which is
 * different from having no session or a different account. Only the latter pauses
 * sync as an account change.
 */
async function budgetSessionUnreadable(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.auth.getSession();
    return !!error;
  } catch {
    return true;
  }
}

async function attemptReceiptMutation(
  userId: string,
  mutation: BudgetMutation,
  { entity, operation, conflictError }: ReceiptMutation,
): Promise<AttemptResult> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };

  if (userId !== mutation.userId || !isUuid(userId)) {
    return { ok: false, error: "Budget mutation is missing a valid account, record or intent ID." };
  }

  // Immediate sync can select just one item. Respect older writes to the same
  // record even when they are outside that selection or failed in this pass.
  const { items } = await loadBudgetQueue(userId);
  const index = items.findIndex((item) => item.id === mutation.id);
  const durableMutation = items[index];
  if (!durableMutation || durableMutation.kind !== mutation.kind ||
    String(durableMutation.payload.id ?? "").toLowerCase() !== String(mutation.payload.id ?? "").toLowerCase()) {
    return { ok: false, error: "Budget mutation changed while waiting to sync." };
  }
  let fields: Record<string, unknown> = { ...durableMutation.payload };
  const recordId = fields.id;
  if (!isUuid(recordId) || (fields.user_id !== undefined && fields.user_id !== userId)) {
    return { ok: false, error: "Budget mutation is missing a valid account, record or intent ID." };
  }
  let intentId = typeof fields.intent_uuid === "string" ? fields.intent_uuid : "";
  if (!isUuid(intentId)) {
    if (mutation.kind !== "update_recurring_expense") {
      return { ok: false, error: "Budget mutation is missing a valid account, record or intent ID." };
    }
    intentId = uuidv4();
  }

  if (mutation.kind === "delete_transaction" && fields.cancel_requested === true) {
    const resolution = await resolveDeleteCancellation(userId, durableMutation);
    return resolution === "canceled" || resolution === "already_deleted"
      ? { ok: true }
      : { ok: false, error: resolution.error };
  }

  if (items.some((item, itemIndex) => item.id !== mutation.id && itemIndex > index &&
    RECEIPT_MUTATIONS[item.kind]?.entity === entity &&
    typeof item.payload.id === "string" && item.payload.id.toLowerCase() === recordId.toLowerCase())) {
    return { ok: false, error: "An earlier change to this budget record is waiting to sync." };
  }
  if (mutation.kind === "delete_category" && items.some((item, itemIndex) =>
    itemIndex > index && RECEIPT_MUTATIONS[item.kind]?.entity === "transaction" &&
    RECEIPT_MUTATIONS[item.kind]?.operation !== "delete" &&
    typeof item.payload.category_id === "string" && item.payload.category_id.toLowerCase() === recordId.toLowerCase())) {
    return { ok: false, error: "An earlier expense using this category is waiting to sync." };
  }

  // Upgrade pre-versioning recurring updates in place before any network write.
  // Their original version was never recorded, so use the server's current
  // version as the compatibility baseline; only edits created after this
  // hydration can detect intervening server changes.
  if (mutation.kind === "update_recurring_expense" &&
    (!Number.isSafeInteger(fields.expected_version) || Number(fields.expected_version) < 1 || !isUuid(fields.intent_uuid))) {
    const { data, error } = await supabase
      .from("recurring_expenses")
      .select("version")
      .eq("id", recordId)
      .eq("user_id", userId)
      .maybeSingle();
    if (await getActiveBudgetAccount() !== userId) return accountMismatchResult();
    if (error) return { ok: false, error: error.message };
    const currentVersion = data == null ? 1 : Number(data.version);
    if (!Number.isSafeInteger(currentVersion) || currentVersion < 1) {
      return { ok: false, error: "Could not verify the recurring expense version. Retry sync." };
    }
    fields = { ...fields, intent_uuid: intentId, expected_version: currentVersion };
    await updateQueuedMutationPayload(userId, mutation.id, fields);
  }

  if (mutation.kind === "update_recurring_expense" && fields.resolution_conflict_id !== undefined) {
    const linked = await ensureRecurringExpenseConflictRetryLinked(userId, mutation.id, fields);
    if (!linked) return { ok: false, error: "Could not restore the saved retry. Keep this conflict open and retry." };
  }

  if (await getActiveBudgetAccount() !== userId) return accountMismatchResult();
  if (mutation.retryCount > 0 || mutation.lastAttemptAt || mutation.lastError) {
    const { data, error } = await supabase.rpc("read_budget_mutation_receipt", { p_intent_uuid: intentId });
    if (await getActiveBudgetAccount() !== userId) return accountMismatchResult();
    if (error) return { ok: false, error: error.message };
    if (!Array.isArray(data) || data.length > 0) {
      const receipt = checkMutationReceipt(data, intentId, recordId, conflictError);
      return isAlreadyDeleted(receipt, operation) ? { ok: true } : receipt;
    }
  }

  const {
    id: _recordId,
    user_id: _payloadUserId,
    intent_uuid: _intentId,
    resolution_conflict_id: _resolutionConflictId,
    ...mutationFields
  } = fields;
  let changes: Record<string, unknown> = mutationFields;
  // A delete carries only the version the user saw, when the server gave one.
  if (operation === "delete") {
    changes = entity === "transaction" && typeof fields.expected_version === "number"
      ? { expected_version: fields.expected_version }
      : {};
  }
  if (mutation.kind === "update_transaction") {
    // These fields are needed to reconstruct the complete local row, but they
    // are not editable server changes and must not overwrite another device.
    changes = {
      bucket: fields.bucket,
      category_id: fields.category_id,
      amount: fields.amount,
      note: fields.note,
      occurred_at: fields.occurred_at,
      // Only sent when read from a server that supports it.
      ...(typeof fields.expected_version === "number" ? { expected_version: fields.expected_version } : {}),
    };
  }
  if (mutation.kind === "update_recurring_expense") {
    changes = { ...mutationFields };
  }
  if (mutation.kind === "archive_category") {
    changes = { is_archived: true, updated_at: fields.updated_at ?? mutation.createdAt };
  } else if (mutation.kind === "update_category_limit") {
    changes = {
      limit_amount: fields.limit_amount,
      suggested_limit: fields.suggested_limit,
      manual_override: fields.manual_override ?? false,
      updated_at: fields.updated_at ?? mutation.createdAt,
    };
  }

  // The RPC checks this account against the authenticated owner on the server.
  const { data, error } = await supabase.rpc("apply_budget_mutation", {
    p_intent_uuid: intentId,
    p_entity: entity,
    p_operation: operation,
    p_record_id: recordId,
    p_payload: { ...changes, user_id: userId },
  });
  if (await getActiveBudgetAccount() !== userId) return accountMismatchResult();
  if (error) return { ok: false, error: error.message };
  const receipt = checkMutationReceipt(data, intentId, recordId, conflictError);
  return isAlreadyDeleted(receipt, operation) ? { ok: true } : receipt;
}

async function attemptMutationRemote(
  kind: BudgetMutationKind,
  payload: Record<string, unknown>
): Promise<AttemptResult> {
  try {
    if (!supabase) return { ok: false, error: "Supabase not configured" };

    if (kind === "upsert_profile") {
      const profilePayload = { ...(payload as Record<string, unknown>) };
      // An unknown value from an older queued payload would fail the column check forever.
      if (!isBudgetEngineMode(profilePayload.budget_engine_mode)) delete profilePayload.budget_engine_mode;
      delete profilePayload.local_prefs;
      const { error } = await supabase
        .from("profiles")
        .upsert(profilePayload, { onConflict: "id" });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "upsert_income_source") {
      if ("id" in payload && !isUuid(payload.id)) {
        return {
          ok: false,
          error:
            "Local data has a non-UUID id. Use Clear cache and recreate budget data.",
        };
      }
      const { error } = await supabase
        .from("income_sources")
        .upsert(payload, { onConflict: "id" });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "upsert_cycle") {
      if ("id" in payload && !isUuid(payload.id)) {
        return {
          ok: false,
          error:
            "Local data has a non-UUID id. Use Clear cache and recreate budget data.",
        };
      }
      const { error } = await supabase
        .from("budget_cycles")
        .upsert(payload, { onConflict: "id" });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "delete_income_source") {
      const id = payload.id;
      const userId = payload.user_id;
      if (!isUuid(id) || !isUuid(userId)) {
        return {
          ok: false,
          error:
            "Invalid id for delete_income_source. Use Clear cache and recreate budget data.",
        };
      }
      const { error } = await supabase
        .from("income_sources")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "reset_budget") {
      const userId = payload.user_id;
      const removeProfile = payload.remove_profile === true;
      if (!isUuid(userId)) {
        return { ok: false, error: "Invalid user id for reset." };
      }

      // Delete in safe order (children / FK references first)
      const delTx = await supabase
        .from("budget_transactions")
        .delete()
        .eq("user_id", userId);
      if (delTx.error) return { ok: false, error: delTx.error.message };

      // Tables referencing budget_cycles must be deleted BEFORE cycles
      const delDebts = await supabase
        .from("debts")
        .delete()
        .eq("user_id", userId);
      if (delDebts.error) return { ok: false, error: delDebts.error.message };

      const delPatterns = await supabase
        .from("spending_patterns")
        .delete()
        .eq("user_id", userId);
      if (delPatterns.error)
        return { ok: false, error: delPatterns.error.message };

      const delAdjustments = await supabase
        .from("budget_adjustments_log")
        .delete()
        .eq("user_id", userId);
      if (delAdjustments.error)
        return { ok: false, error: delAdjustments.error.message };

      const delCats = await supabase
        .from("budget_categories")
        .delete()
        .eq("user_id", userId);
      if (delCats.error) return { ok: false, error: delCats.error.message };

      // Safe to delete cycles now
      const delCycles = await supabase
        .from("budget_cycles")
        .delete()
        .eq("user_id", userId);
      if (delCycles.error) return { ok: false, error: delCycles.error.message };

      const delIncome = await supabase
        .from("income_sources")
        .delete()
        .eq("user_id", userId);
      if (delIncome.error) return { ok: false, error: delIncome.error.message };

      // Optional tables (may be unused in v1; safe to attempt)
      const delGoals = await supabase
        .from("savings_goals")
        .delete()
        .eq("user_id", userId);
      if (delGoals.error) return { ok: false, error: delGoals.error.message };

      const delUtils = await supabase
        .from("utility_logs")
        .delete()
        .eq("user_id", userId);
      if (delUtils.error) return { ok: false, error: delUtils.error.message };

      // New tables
      const delRecurring = await supabase
        .from("recurring_expenses")
        .delete()
        .eq("user_id", userId);
      if (delRecurring.error)
        return { ok: false, error: delRecurring.error.message };

      if (removeProfile) {
        const delProfile = await supabase
          .from("profiles")
          .delete()
          .eq("id", userId);
        if (delProfile.error)
          return { ok: false, error: delProfile.error.message };
      } else {
        // Clear budget prefs (if profile row exists)
        const updProfile = await supabase
          .from("profiles")
          .update({ payday_day: null })
          .eq("id", userId);
        if (updProfile.error)
          return { ok: false, error: updProfile.error.message };
      }

      return { ok: true };
    }

    // Recurring Expenses
    if (kind === "insert_recurring_expense") {
      const row = recurringExpensePayloadForDb(payload as Record<string, unknown>);
      if ("id" in row && !isUuid(row.id)) {
        return { ok: false, error: "Invalid recurring expense id." };
      }
      const { error } = await supabase
        .from("recurring_expenses")
        .insert(row);
      if (error) {
        if (isPostgresUniqueViolation(error)) return { ok: true };
        return { ok: false, error: error.message };
      }
      return { ok: true };
    }

    if (kind === "update_recurring_expense") {
      const row = recurringExpensePayloadForDb(payload as Record<string, unknown>);
      const id = row.id;
      if (!isUuid(id)) {
        return { ok: false, error: "Invalid recurring expense id for update." };
      }
      const { id: _id, ...updates } = row;
      const { error } = await supabase
        .from("recurring_expenses")
        .update(updates)
        .eq("id", id);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "delete_recurring_expense") {
      const id = payload.id;
      if (!isUuid(id)) {
        return { ok: false, error: "Invalid recurring expense id for delete." };
      }
      const { error } = await supabase
        .from("recurring_expenses")
        .delete()
        .eq("id", id);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    // Debts
    if (kind === "insert_debt") {
      if ("id" in payload && !isUuid(payload.id)) {
        return { ok: false, error: "Invalid debt id." };
      }
      const { error } = await supabase
        .from("debts")
        .upsert(payload, { onConflict: "id", ignoreDuplicates: true });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "update_debt") {
      const id = payload.id;
      if (!isUuid(id)) {
        return { ok: false, error: "Invalid debt id for update." };
      }
      // Legacy edit forms included a stale remaining-balance snapshot even
      // when users only changed loan terms. Repayment RPCs own that balance.
      const updates = { ...payload };
      delete updates.id;
      delete updates.remaining_amount;
      delete updates.remainingAmount;
      const { error } = await supabase
        .from("debts")
        .update(updates)
        .eq("id", id);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "delete_debt") {
      const id = payload.id;
      if (!isUuid(id)) {
        return { ok: false, error: "Invalid debt id for delete." };
      }
      const { error } = await supabase.from("debts").delete().eq("id", id);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "record_debt_payment") {
      const clientId = payload.client_id;
      const debtId = payload.debt_id;
      const budgetTransactionId = payload.budget_transaction_id;
      const cycleId = payload.cycle_id;
      const categoryId = payload.category_id;
      const amount = payload.amount;
      const occurredAt = payload.occurred_at;
      const interestRateAtPayment = payload.interest_rate_at_payment;

      // Old clients queued a guessed balance snapshot instead of a payment event.
      // Never replay it as an update: a later retry could overwrite newer payments.
      if (!isUuid(clientId) || !isUuid(debtId) || !isUuid(budgetTransactionId) ||
          !isUuid(cycleId) || (categoryId !== null && !isUuid(categoryId)) ||
          typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 ||
          typeof occurredAt !== "string" || !Number.isFinite(Date.parse(occurredAt)) ||
          (interestRateAtPayment !== null && interestRateAtPayment !== undefined &&
            (typeof interestRateAtPayment !== "number" || !Number.isFinite(interestRateAtPayment)))) {
        return {
          ok: false,
          error: "This older debt payment cannot be synced safely. Refresh debt history and review the pending budget entry.",
          terminal: true,
        };
      }
      const { error } = await supabase.rpc("record_debt_payment", {
        p_client_id: clientId,
        p_debt_id: debtId,
        p_amount: amount,
        p_budget_transaction_id: budgetTransactionId,
        p_cycle_id: cycleId,
        p_category_id: categoryId,
        p_occurred_at: occurredAt,
        p_interest_rate_at_payment: interestRateAtPayment ?? null,
      });
      if (error) {
        return {
          ok: false,
          error: error.message,
          terminal: ["22023", "23503", "P0002", "42501"].includes(error.code ?? ""),
        };
      }
      return { ok: true };
    }

    if (kind === "void_debt_payment") {
      const clientId = payload.client_id;
      const paymentId = payload.payment_id;
      if (!isUuid(clientId) || !isUuid(paymentId)) {
        return {
          ok: false,
          error: "This debt payment void request is invalid. Refresh debt history before retrying.",
          terminal: true,
        };
      }
      const { error } = await supabase.rpc("void_debt_payment", {
        p_client_id: clientId,
        p_payment_id: paymentId,
      });
      if (error) {
        return {
          ok: false,
          error: error.message,
          terminal: ["22023", "23503", "P0002", "42501"].includes(error.code ?? ""),
        };
      }
      return { ok: true };
    }

    // Budget Adjustments
    if (kind === "log_budget_adjustment") {
      const { error } = await supabase
        .from("budget_adjustments_log")
        .insert(payload);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    // Reallocation & Templates
    if (kind === "apply_reallocation") {
      const cycleId = payload.cycle_id;
      if (!isUuid(cycleId)) {
        return { ok: false, error: "Invalid cycle id for reallocation." };
      }
      const { error } = await supabase
        .from("budget_cycles")
        .update({
          needs_pct: payload.needs_pct,
          wants_pct: payload.wants_pct,
          savings_pct: payload.savings_pct,
          reallocation_applied: true,
          reallocation_reason: payload.reallocation_reason,
          updated_at: new Date().toISOString(),
        })
        .eq("id", cycleId);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "apply_template") {
      const cycleId = payload.cycle_id;
      if (!isUuid(cycleId)) {
        return { ok: false, error: "Invalid cycle id for template." };
      }
      const { error } = await supabase
        .from("budget_cycles")
        .update({
          needs_pct: payload.needs_pct,
          wants_pct: payload.wants_pct,
          savings_pct: payload.savings_pct,
          updated_at: new Date().toISOString(),
        })
        .eq("id", cycleId);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "insert_vault_deposit") {
      if ("id" in payload && !isUuid(payload.id)) {
        return { ok: false, error: "Invalid id for insert_vault_deposit." };
      }
      const row = {
        id: payload.id,
        user_id: payload.user_id,
        source: payload.source,
        amount: payload.amount,
        source_cycle_id: payload.source_cycle_id ?? null,
        note: payload.note ?? null,
        deposited_at: payload.deposited_at ?? new Date().toISOString(),
        created_at: payload.created_at ?? new Date().toISOString(),
      };
      if (row.source === "cycle_rollover") {
        const expectedRevision = payload.expected_history_revision;
        const expectedIncomeRevision = payload.expected_income_revision;
        const disposableIncome = payload.disposable_income;
        if (!isUuid(row.id) || typeof expectedRevision !== "string" || !/^\d+$/.test(expectedRevision) ||
            typeof expectedIncomeRevision !== "string" || !/^\d+$/.test(expectedIncomeRevision) ||
            typeof row.amount !== "number" || !Number.isFinite(row.amount) || row.amount <= 0 ||
            typeof disposableIncome !== "number" || !Number.isFinite(disposableIncome) || disposableIncome <= 0 ||
            !isUuid(row.source_cycle_id)) {
          return { ok: false, error: "Rollover deposit is missing its verified budget snapshot.", terminal: true };
        }
        const { data, error } = await supabase.rpc("insert_budget_rollover_deposit", {
          p_expected_revision: expectedRevision,
          p_expected_income_revision: expectedIncomeRevision,
          p_id: row.id,
          p_source_cycle_id: row.source_cycle_id,
          p_amount: row.amount,
          p_disposable_income: disposableIncome,
          p_note: row.note,
          p_deposited_at: row.deposited_at,
          p_created_at: row.created_at,
        });
        if (error) {
          // Only known PostgreSQL rejections are definitive. Fetch errors and
          // unclassified PostgREST failures may have happened after commit, so
          // keep the idempotent intent for reconciliation.
          const terminal = ["22023", "23503", "23505", "23514", "40001", "42501"].includes(error.code ?? "");
          return { ok: false, error: error.message, ...(terminal ? { terminal: true } : {}) };
        }
        const result = Array.isArray(data) ? data[0] : data;
        if (!result || typeof result !== "object" ||
            !isUuid((result as Record<string, unknown>).id) ||
            (result as Record<string, unknown>).source_cycle_id !== row.source_cycle_id ||
            Number((result as Record<string, unknown>).amount) !== Number(row.amount) ||
            String((result as Record<string, unknown>).revision) !== expectedRevision ||
            !["inserted", "already_recorded"].includes(String((result as Record<string, unknown>).outcome)) ||
            ((result as Record<string, unknown>).outcome === "inserted" && (result as Record<string, unknown>).id !== row.id)) {
          return { ok: false, error: "Rollover deposit confirmation was invalid. Retry sync to reconcile the saved result." };
        }
        return { ok: true };
      }
      const { error } = await supabase
        .from("vault_deposits")
        .upsert(row, { onConflict: "id", ignoreDuplicates: true });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "update_vault_deposit") {
      const id = payload.id;
      const userId = payload.user_id;
      if (!isUuid(id) || !isUuid(userId)) {
        return { ok: false, error: "Invalid id for update_vault_deposit." };
      }
      const { error } = await supabase
        .from("vault_deposits")
        .update({
          amount: payload.amount,
          note: payload.note ?? null,
        })
        .eq("id", id)
        .eq("user_id", userId);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    // ─── SME Ledger mutations (delegate to smeSync handlers) ────────
    if (
      kind === "sme_upsert_profile" ||
      kind === "sme_upsert_category" ||
      kind === "sme_delete_category" ||
      kind === "sme_insert_transaction" ||
      kind === "sme_update_transaction" ||
      kind === "sme_delete_transaction"
    ) {
      const { attemptSMEMutation } = await import("./smeSync");
      return attemptSMEMutation(kind, payload);
    }

    return { ok: false, error: `Unsupported mutation kind: ${kind}` };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

/**
 * Sync a cycle directly to Supabase (bypass queue). Use before enqueueing categories
 * that reference this cycle to avoid FK violations.
 */
export async function syncCycleDirect(
  payload: Record<string, unknown>
): Promise<{ ok: true } | { ok: false; error: string }> {
  return attemptMutationRemote("upsert_cycle", payload);
}

export async function trySyncMutation(
  userId: string,
  mutation: BudgetMutation
): Promise<AttemptResult> {
  return flushBudgetMutation(userId, mutation.id);
}

export const SYNC_WAIT_TIMEOUT_ERROR =
  "Saved on this device. It will sync when the connection is back.";

/**
 * Like trySyncMutation, but gives up after timeoutMs so a server that never answers
 * cannot hold a save open. The write stays queued; the background flush keeps retrying.
 */
export async function trySyncMutationWithin(
  userId: string,
  mutation: BudgetMutation,
  timeoutMs: number,
): Promise<AttemptResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<AttemptResult>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, error: SYNC_WAIT_TIMEOUT_ERROR, terminal: false }), timeoutMs);
  });
  try {
    return await Promise.race([trySyncMutation(userId, mutation), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Sync a profile mutation with retries. Use when online to ensure profile is
 * persisted before navigation (prevents setupCompleted conflicts on home/budget).
 */
export async function trySyncProfileWithRetries(
  userId: string,
  mutation: BudgetMutation,
  maxAttempts = 3,
  backoffMs = 1000
): Promise<AttemptResult> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const result = await trySyncMutation(userId, mutation);
    if (result.ok) return result;
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, backoffMs));
    } else {
      return result;
    }
  }
  return { ok: false, error: "Sync failed after retries" };
}

const MUTATION_DEPENDENCY_ORDER: Record<string, number> = {
  upsert_profile: 0,
  upsert_cycle: 1,
  upsert_category: 2,
  insert_transaction: 3,
  update_transaction: 4,
  delete_transaction: 5,
  // After categories (FK) and alongside other budget rows; before SME block.
  insert_recurring_expense: 6,
  update_recurring_expense: 7,
  delete_recurring_expense: 8,
  insert_vault_deposit: 8,
  update_vault_deposit: 8,
  // SME mutations run after budget mutations
  sme_upsert_profile: 10,
  sme_upsert_category: 11,
  sme_insert_transaction: 12,
  sme_update_transaction: 13,
  sme_delete_transaction: 14,
  sme_delete_category: 15,
};

async function settleRefusedMutation(accountId: string, mutation: BudgetOutboxMutation, error: string): Promise<readonly string[] | void> {
  if (error === EDIT_CONFLICT_ERROR) {
    return keepEditConflict(accountId, mutation as BudgetMutation);
  }
  if (error === RECURRING_EXPENSE_CONFLICT_ERROR) {
    return keepRecurringExpenseConflict(accountId, mutation as BudgetMutation);
  }
  if (mutation.kind === "record_debt_payment" || mutation.kind === "void_debt_payment") {
    const payload = { ...mutation.payload };
    const debtId = typeof payload.debt_id === "string" ? payload.debt_id : null;
    const paymentId = typeof payload.payment_id === "string" ? payload.payment_id : null;
    let targetDebtId = debtId;
    if (!targetDebtId && paymentId) {
      const { data: paymentRow, error: paymentReadError } = await supabase!
        .from("debt_payments")
        .select("debt_id")
        .eq("id", paymentId)
        .eq("user_id", accountId)
        .maybeSingle();
      if (paymentReadError) throw paymentReadError;
      targetDebtId = typeof paymentRow?.debt_id === "string" ? paymentRow.debt_id : null;
    }
    type RemoteDebtPayment = { id: string; debt_id: string; amount: number; voided_at: string | null };
    let confirmedPayment: RemoteDebtPayment | null = null;
    let confirmedVoidedAt: string | null = null;
    let confirmedTotal: number | null = null;
    if (targetDebtId) {
      if (await getActiveBudgetAccount() !== accountId) throw new Error(await accountMismatchError());
      const { data: debtRow, error: debtReadError } = await supabase!
        .from("debts")
        .select("remaining_amount,total_amount")
        .eq("id", targetDebtId)
        .eq("user_id", accountId)
        .maybeSingle();
      if (debtReadError) throw debtReadError;
      if (await getActiveBudgetAccount() !== accountId) throw new Error(await accountMismatchError());
      payload.confirmed_debt_missing = !debtRow;
      const confirmedRemaining = Number(debtRow?.remaining_amount);
      if (Number.isFinite(confirmedRemaining) && confirmedRemaining >= 0) {
        payload.confirmed_remaining_amount = confirmedRemaining;
      }
      const total = Number(debtRow?.total_amount);
      if (Number.isFinite(total) && total >= 0) confirmedTotal = total;
      if (mutation.kind === "void_debt_payment" && paymentId) {
        const { data, error: paymentReadError } = await supabase!
          .from("debt_payments")
          .select("id,debt_id,amount,voided_at")
          .eq("user_id", accountId)
          .eq("debt_id", targetDebtId)
          .eq("id", paymentId)
          .maybeSingle();
        if (paymentReadError) throw paymentReadError;
        confirmedPayment = data as RemoteDebtPayment | null;
        confirmedVoidedAt = typeof confirmedPayment?.voided_at === "string" ? confirmedPayment.voided_at : null;
      }
      if (await getActiveBudgetAccount() !== accountId) throw new Error(await accountMismatchError());
      if (mutation.kind === "void_debt_payment") payload.confirmed_voided_at = confirmedVoidedAt;

      // A terminal rejection removes one intent. Rebuild the visible debt balance
      // from the confirmed server balance plus the remaining queued same-debt intents.
      if (Number.isFinite(confirmedRemaining) && confirmedRemaining >= 0) {
        const queued = [...(await loadBudgetQueue(accountId)).items].reverse();
        const sameDebtQueue = queued.filter((item) => item.id !== mutation.id && item.userId === accountId && (
          (item.kind === "record_debt_payment" && item.payload.debt_id === targetDebtId) ||
          (item.kind === "void_debt_payment" && item.payload.debt_id === targetDebtId)
        ));
        const paymentIds = [...new Set(sameDebtQueue.flatMap((item) =>
          item.kind === "record_debt_payment" && item.payload.debt_id === targetDebtId && typeof item.payload.client_id === "string"
            ? [item.payload.client_id]
            : item.kind === "void_debt_payment" && typeof item.payload.payment_id === "string"
              ? [item.payload.payment_id]
              : [],
        ))];
        const remotePayments: RemoteDebtPayment[] = [];
        if (paymentIds.length) {
          const { data, error: paymentReadError } = await supabase!
            .from("debt_payments")
            .select("id,debt_id,amount,voided_at")
            .eq("user_id", accountId)
            .in("id", paymentIds);
          if (paymentReadError) throw paymentReadError;
          remotePayments.push(...((data ?? []) as typeof remotePayments));
        }
        if (confirmedPayment && !remotePayments.some((row) => row.id === confirmedPayment?.id)) {
          remotePayments.push(confirmedPayment);
        }
        let projected = Math.round(confirmedRemaining * 100);
        const totalPesewas = confirmedTotal == null ? null : Math.round(confirmedTotal * 100);
        let blocked = false;
        const remoteById = new Map(remotePayments.map((row) => [row.id, row]));
        const replayedRecordIds: string[] = [];
        const replayedVoidIds: string[] = [];
        const pendingRecordSnapshots: Array<{ id: string; remaining_before: number; remaining_after: number; is_balance_projected: boolean }> = [];
        for (const item of queued) {
          if (item.id === mutation.id || item.userId !== accountId) continue;
          if (item.kind === "record_debt_payment" && item.payload.debt_id === targetDebtId) {
            const clientId = item.payload.client_id;
            const paymentAmount = typeof item.payload.amount === "number" ? Math.round(item.payload.amount * 100) : NaN;
            if (typeof clientId !== "string" || remoteById.has(clientId)) continue;
            const before = projected;
            if (blocked || !Number.isSafeInteger(paymentAmount) || paymentAmount <= 0 || paymentAmount > projected) {
              blocked = true;
              pendingRecordSnapshots.push({ id: clientId, remaining_before: before / 100, remaining_after: before / 100, is_balance_projected: false });
              continue;
            }
            projected -= paymentAmount;
            replayedRecordIds.push(clientId);
            pendingRecordSnapshots.push({ id: clientId, remaining_before: before / 100, remaining_after: projected / 100, is_balance_projected: true });
          } else if (item.kind === "void_debt_payment") {
            const queuedPaymentId = item.payload.payment_id;
            if (typeof queuedPaymentId !== "string") continue;
            const row = remoteById.get(queuedPaymentId);
            if (!row || row.debt_id !== targetDebtId || row.voided_at) continue;
            const paymentAmount = Math.round(Number(row.amount) * 100);
            if (blocked || !Number.isSafeInteger(paymentAmount) || paymentAmount <= 0 ||
                totalPesewas == null || projected + paymentAmount > totalPesewas) {
              blocked = true;
              continue;
            }
            projected += paymentAmount;
            replayedVoidIds.push(queuedPaymentId);
          }
        }
        payload.projected_remaining_amount = projected / 100;
        payload.replayed_pending_record_ids = replayedRecordIds;
        payload.replayed_pending_void_ids = replayedVoidIds;
        payload.pending_record_snapshots = pendingRecordSnapshots;
      }
    }
    const settledMutation = { ...mutation, payload };
    const transactionId = payload.budget_transaction_id;
    const amount = typeof payload.amount === "number" ? payload.amount : null;
    if (typeof transactionId === "string") {
      await updateBudgetState(accountId, (current) => {
        const transactions = mutation.kind === "record_debt_payment"
          ? current.transactions.filter((item) => item.id !== transactionId)
          : current.transactions.map((item) => item.id === transactionId && amount != null
            ? payload.confirmed_voided_at
              ? { ...item, amount: 0, note: "Voided Debt Payment" }
              : { ...item, amount, note: "Debt Payment" }
            : item);
        if (transactions === current.transactions ||
          (transactions.length === current.transactions.length &&
            transactions.every((item, index) => item === current.transactions[index]))) return current;
        return {
          ...current,
          transactions,
          historyStage: null,
          historyCoverage: { ...(current.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
        };
      });
    }
    const { useDebtStore } = await import("@/stores/debtStore");
    await useDebtStore.getState().settleTerminalPaymentMutation(accountId, settledMutation, error);
  }
  await recordBudgetMutationTerminalFailure(accountId, mutation.id, error);
  await rejectMissingBudgetMutation(accountId, mutation.id);
}

async function pendingDebtPrerequisiteError(userId: string, mutation: BudgetOutboxMutation): Promise<string | null> {
  if (mutation.kind !== "record_debt_payment" && mutation.kind !== "void_debt_payment") return null;
  const fifo = [...(await loadBudgetQueue(userId)).items].reverse();
  const index = fifo.findIndex((item) => item.id === mutation.id);
  if (index < 0) return null;
  const earlier = fifo.slice(0, index);
  if (mutation.kind === "record_debt_payment") {
    const debtId = mutation.payload.debt_id;
    const cycleId = mutation.payload.cycle_id;
    const categoryId = mutation.payload.category_id;
    return earlier.some((item) =>
      (item.kind === "insert_debt" && item.payload.id === debtId) ||
      (item.kind === "upsert_cycle" && item.payload.id === cycleId) ||
      (item.kind === "upsert_category" && categoryId != null && item.payload.id === categoryId) ||
      ((item.kind === "record_debt_payment" || item.kind === "void_debt_payment") && item.payload.debt_id === debtId),
    ) ? "A related debt, budget cycle, or category is still waiting to sync." : null;
  }
  return earlier.some((item) =>
    (item.kind === "record_debt_payment" && item.payload.client_id === mutation.payload.payment_id) ||
    ((item.kind === "record_debt_payment" || item.kind === "void_debt_payment") &&
      typeof mutation.payload.debt_id === "string" && item.payload.debt_id === mutation.payload.debt_id),
  ) ? "Wait for earlier debt changes to sync before applying this payment change." : null;
}

const budgetOutboxPolicy: OutboxPolicy<BudgetOutboxMutation> = {
  loadQueue: async (userId) => ({
    items: [...(await loadBudgetQueue(userId)).items].reverse() as BudgetOutboxMutation[],
  }),
  updateQueuedMutation,
  removeQueuedMutation,
  beforeRemoveMutation: async (accountId, mutation) => {
    await finalizeBudgetMutationProjection(accountId, mutation.id);
    if (mutation.kind === "record_debt_payment" || mutation.kind === "void_debt_payment") {
      const { useDebtStore } = await import("@/stores/debtStore");
      const debtStore = useDebtStore.getState();
      if (debtStore.userId !== accountId) {
        throw new Error("Debt history must be reconciled while the owning account is active.");
      }
      await debtStore.loadDebts();
      const refreshed = useDebtStore.getState();
      if (refreshed.userId !== accountId || refreshed.paymentHistoryError || refreshed.error) {
        throw new Error(refreshed.paymentHistoryError ?? refreshed.error ?? "Debt history reconciliation failed.");
      }
    }
  },
  onTerminalFailure: (accountId, mutation, error) =>
    settleRefusedMutation(accountId, mutation, error),
  preserveQueueOrder: true,
  attemptMutation: async (userId, mutation) => {
    const prerequisiteError = await pendingDebtPrerequisiteError(userId, mutation);
    if (prerequisiteError) return { ok: false, error: prerequisiteError };
    const receiptMutation = RECEIPT_MUTATIONS[mutation.kind];
    if (mutation.kind === "upsert_profile" && Object.keys(mutation.payload).some((key) => key !== "id")) {
      const { items } = await loadBudgetQueue(userId);
      const index = items.findIndex((item) => item.id === mutation.id);
      if (index < 0) return { ok: false, error: "Budget preference change changed while waiting to sync." };
      if (items.some((item, itemIndex) => item.id !== mutation.id && itemIndex > index && item.kind === "upsert_profile")) {
        return { ok: false, error: "An earlier budget preference change is waiting to sync." };
      }
    }
    const sessionBefore = await getActiveBudgetSessionIdentity();
    if (!sessionBefore || sessionBefore.userId !== userId) {
      if (await budgetSessionUnreadable()) return SESSION_UNAVAILABLE;
      return { ok: false, error: ACCOUNT_CHANGED_ERROR, cancelled: true };
    }
    const result = receiptMutation
      ? await attemptReceiptMutation(userId, mutation, receiptMutation)
      : await attemptMutationRemote(mutation.kind, mutation.payload);
    const sessionAfter = await getActiveBudgetSessionIdentity();
    if (!sessionAfter || sessionAfter.userId !== sessionBefore.userId || sessionAfter.accessToken !== sessionBefore.accessToken) {
      if (!sessionAfter && await budgetSessionUnreadable()) return SESSION_UNAVAILABLE;
      return { ok: false, error: await accountMismatchError() };
    }
    return result;
  },
  getCurrentUserId: getActiveBudgetAccount,
  dependencyOrder: MUTATION_DEPENDENCY_ORDER,
};

async function flushBudgetMutation(
  userId: string,
  mutationId: string,
): Promise<AttemptResult> {
  const previousTerminalError = await readBudgetMutationTerminalFailure(userId, mutationId);
  if (previousTerminalError) return { ok: false, error: previousTerminalError, terminal: true };
  const fifoQueue = [...(await loadBudgetQueue(userId)).items].reverse() as BudgetOutboxMutation[];
  const targetIndex = fifoQueue.findIndex((item) => item.id === mutationId);
  const target = targetIndex < 0 ? null : fifoQueue[targetIndex];
  const earlier = targetIndex < 0 ? [] : fifoQueue.slice(0, targetIndex);
  if (target?.kind === "record_debt_payment") {
    const debtId = target.payload.debt_id;
    const cycleId = target.payload.cycle_id;
    const categoryId = target.payload.category_id;
    const waiting = earlier.some((item) =>
      (item.kind === "insert_debt" && item.payload.id === debtId) ||
      (item.kind === "upsert_cycle" && item.payload.id === cycleId) ||
      (item.kind === "upsert_category" && categoryId != null && item.payload.id === categoryId) ||
      ((item.kind === "record_debt_payment" || item.kind === "void_debt_payment") && item.payload.debt_id === debtId),
    );
    if (waiting) {
      return { ok: false, error: "A related debt, budget cycle, or category is still waiting to sync." };
    }
  }
  if (target?.kind === "void_debt_payment" && earlier.some((item) =>
    (item.kind === "record_debt_payment" && item.payload.client_id === target.payload.payment_id) ||
    ((item.kind === "record_debt_payment" || item.kind === "void_debt_payment") &&
      typeof target.payload.debt_id === "string" && item.payload.debt_id === target.payload.debt_id),
  )) {
    return { ok: false, error: "Wait for this payment to sync before voiding it." };
  }
  const policy: OutboxPolicy<BudgetOutboxMutation> = {
    ...budgetOutboxPolicy,
    loadQueue: async (accountId) => {
      return {
        items: (await loadBudgetQueue(accountId)).items.filter((item) => item.id === mutationId).reverse() as BudgetOutboxMutation[],
      };
    },
  };
  let terminalError: string | null = null;
  policy.onTerminalFailure = async (accountId, mutation, error) => {
    await settleRefusedMutation(accountId, mutation, error);
    if (mutation.id === mutationId) terminalError = error;
  };
  const result = await flushOutbox(userId, policy, 1);
  if (result.cancelled) {
    return (await budgetSessionUnreadable()) ? SESSION_UNAVAILABLE : ACCOUNT_CHANGED;
  }
  if (terminalError) return { ok: false, error: terminalError, terminal: true };
  const pending = (await loadBudgetQueue(userId)).items.find(
    (item) => item.id === mutationId,
  );
  if (!pending) {
    const persistedTerminalError = await readBudgetMutationTerminalFailure(userId, mutationId);
    return persistedTerminalError
      ? { ok: false, error: persistedTerminalError, terminal: true }
      : { ok: true };
  }
  return {
    ok: false,
    error: pending.lastError ?? "Could not sync yet. Check your connection and try again.",
  };
}

export async function flushBudgetQueue(
  userId: string,
  limit = 25,
  onTerminalFailure?: (mutationId: string, error: string) => void,
): Promise<FlushResult> {
  try {
    const policy = onTerminalFailure ? {
      ...budgetOutboxPolicy,
      onTerminalFailure: async (accountId: string, mutation: BudgetOutboxMutation, error: string) => {
        onTerminalFailure(mutation.id, error);
        await budgetOutboxPolicy.onTerminalFailure?.(accountId, mutation, error);
      },
    } : budgetOutboxPolicy;
    const result = await flushOutbox(userId, policy, limit);
    if (result.failCount > 0) {
      log.error("[budgetSync] flushBudgetQueue finished with failed mutations", {
        userId,
        okCount: result.okCount,
        failCount: result.failCount,
      });
      getPostHogOptional()?.capture(ANALYTICS_EVENTS.budgetSyncFailed, {
        reason_bucket: "mutation_failed",
        fail_count: result.failCount,
        ok_count: result.okCount,
      });
    }
    return { okCount: result.okCount, failCount: result.failCount };
  } catch (err) {
    log.error("[budgetSync] flushBudgetQueue threw", { userId, err });
    getPostHogOptional()?.capture(ANALYTICS_EVENTS.budgetSyncFailed, {
      reason_bucket: "sync_throw",
    });
    throw err;
  }
}

const FLUSH_UNTIL_MAX_ROUNDS = 80;
const FLUSH_UNTIL_SLICE = 50;

/**
 * Runs `flushBudgetQueue` in rounds until every listed mutation id is gone from the queue
 * (success) or any of them records `lastError` (failure). Use after enqueueing vault/profile
 * rows so callers know whether the server accepted the write.
 */
export async function flushBudgetQueueUntilMutationIdsCleared(
  userId: string,
  mutationIds: string[],
  options?: { maxRounds?: number; slice?: number; retryPending?: boolean },
): Promise<{ ok: true } | { ok: false; error: string; retryable?: boolean }> {
  if (mutationIds.length === 0) return { ok: true };
  const maxRounds = options?.maxRounds ?? FLUSH_UNTIL_MAX_ROUNDS;
  const slice = options?.slice ?? FLUSH_UNTIL_SLICE;
  if (options?.retryPending) {
    const queue = await loadBudgetQueue(userId);
    for (const id of mutationIds) {
      if (queue.items.some((item) => item.id === id)) {
        await updateQueuedMutation(userId, id, { lastError: undefined });
      }
      await clearBudgetMutationTerminalFailure(userId, id);
    }
  }
  const terminalFailures = new Map<string, string>();
  const outcomeFor = (ids: string[]): { ok: false; error: string } | null => {
    for (const id of ids) {
      const error = terminalFailures.get(id);
      if (error) return { ok: false, error };
    }
    return null;
  };
  const persistedOutcomeFor = async (ids: string[]): Promise<{ ok: false; error: string } | null> => {
    for (const id of ids) {
      const error = await readBudgetMutationTerminalFailure(userId, id);
      if (error) return { ok: false, error };
    }
    return null;
  };
  const currentOutcomeFor = async (ids: string[]) => outcomeFor(ids) ?? await persistedOutcomeFor(ids);

  const pendingWithError = async (): Promise<string | null> => {
    const queue = await loadBudgetQueue(userId);
    for (const mid of mutationIds) {
      const item = queue.items.find((it) => it.id === mid);
      if (item?.lastError) return item.lastError;
    }
    return null;
  };

  for (let round = 0; round < maxRounds; round++) {
    const savedOutcome = await persistedOutcomeFor(mutationIds);
    if (savedOutcome) return savedOutcome;
    const queue = await loadBudgetQueue(userId);
    const stillPending = mutationIds.filter((mid) =>
      queue.items.some((it) => it.id === mid),
    );
    if (stillPending.length === 0) return await currentOutcomeFor(mutationIds) ?? { ok: true };
    const terminal = await currentOutcomeFor(stillPending);
    if (terminal) return terminal;

    const errEarly = await pendingWithError();
    if (errEarly) return { ok: false, error: errEarly, retryable: true };

    await flushBudgetQueue(userId, slice, (id, error) => {
      if (mutationIds.includes(id)) terminalFailures.set(id, error);
    });
  }

  const queue = await loadBudgetQueue(userId);
  const stillPending = mutationIds.filter((mid) =>
    queue.items.some((it) => it.id === mid),
  );
  if (stillPending.length === 0) return await currentOutcomeFor(mutationIds) ?? { ok: true };

  const errMsg = await pendingWithError();
  if (errMsg) return { ok: false, error: errMsg, retryable: true };

  return {
    ok: false,
    error:
      "Could not sync yet. Check your connection and try again.",
    retryable: true,
  };
}

/** Retries a saved recurring resolution and never equates an absent queue row with success. */
export async function retryRecurringExpenseConflictMutation(
  userId: string,
  recordId: string,
  mutationId: string,
  intentId: string,
): Promise<{ ok: true } | { ok: false; error: string; missing?: boolean }> {
  if (!supabase || !isUuid(userId) || !isUuid(recordId) || !isUuid(intentId)) {
    return { ok: false, error: "Could not verify the saved retry. Keep this conflict open and retry." };
  }
  if (await getActiveBudgetAccount() !== userId) return { ok: false, error: await accountMismatchError() };
  const { data, error } = await supabase.rpc("read_budget_mutation_receipt", { p_intent_uuid: intentId });
  if (await getActiveBudgetAccount() !== userId) return { ok: false, error: await accountMismatchError() };
  if (error) return { ok: false, error: error.message };
  if (!Array.isArray(data)) return { ok: false, error: "Could not verify the saved retry. Keep this conflict open and retry." };
  if (data.length > 0) {
    const receipt = checkMutationReceipt(data, intentId, recordId, RECURRING_EXPENSE_CONFLICT_ERROR);
    if (receipt.ok) return { ok: true };
    return { ok: false, error: "error" in receipt ? receipt.error : "Could not verify the saved retry." };
  }

  const queue = await loadBudgetQueue(userId);
  const queued = queue.items.find((item) => item.id === mutationId);
  if (!queued) {
    await clearBudgetMutationTerminalFailure(userId, mutationId);
    return { ok: false, missing: true, error: "The saved retry is no longer queued. Rebuild it from the saved conflict." };
  }
  if (queued.kind !== "update_recurring_expense" || queued.userId !== userId ||
    String(queued.payload.id).toLowerCase() !== recordId.toLowerCase() ||
    queued.payload.intent_uuid !== intentId || queued.payload.resolution_conflict_id !== recordId) {
    return { ok: false, error: "The saved retry identity changed. Keep this conflict open and refresh." };
  }

  const flushed = await flushBudgetQueueUntilMutationIdsCleared(userId, [mutationId], { retryPending: true });
  if (!flushed.ok) return { ok: false, error: flushed.error };
  const verified = await supabase.rpc("read_budget_mutation_receipt", { p_intent_uuid: intentId });
  if (await getActiveBudgetAccount() !== userId) return { ok: false, error: await accountMismatchError() };
  if (verified.error || !Array.isArray(verified.data) || verified.data.length === 0) {
    return { ok: false, error: verified.error?.message ?? "Could not verify the saved retry. Keep this conflict open and retry." };
  }
  const receipt = checkMutationReceipt(verified.data, intentId, recordId, RECURRING_EXPENSE_CONFLICT_ERROR);
  if (receipt.ok) return { ok: true };
  return { ok: false, error: "error" in receipt ? receipt.error : "Could not verify the saved retry." };
}

/**
 * Delete all budget-related data from the server (and optionally profile prefs).
 * Does not use the queue; performs deletes directly. Caller should clear local
 * state and queue after this succeeds.
 */
export async function deleteAllBudgetDataFromServer(
  userId: string,
  options: { removeProfile: boolean }
): Promise<AttemptResult> {
  if (!isUuid(userId)) {
    return { ok: false, error: "Invalid user id." };
  }
  if (!supabase) return { ok: false, error: "Supabase not configured" };

  try {
    const delTx = await supabase
      .from("budget_transactions")
      .delete()
      .eq("user_id", userId);
    if (delTx.error) return { ok: false, error: delTx.error.message };

    // Tables referencing budget_cycles must be deleted BEFORE cycles
    const delDebts = await supabase
      .from("debts")
      .delete()
      .eq("user_id", userId);
    if (delDebts.error) return { ok: false, error: delDebts.error.message };

    const delPatterns = await supabase
      .from("spending_patterns")
      .delete()
      .eq("user_id", userId);
    if (delPatterns.error)
      return { ok: false, error: delPatterns.error.message };

    const delAdjustments = await supabase
      .from("budget_adjustments_log")
      .delete()
      .eq("user_id", userId);
    if (delAdjustments.error)
      return { ok: false, error: delAdjustments.error.message };

    const delCats = await supabase
      .from("budget_categories")
      .delete()
      .eq("user_id", userId);
    if (delCats.error) return { ok: false, error: delCats.error.message };

    // Safe to delete cycles now
    const delCycles = await supabase
      .from("budget_cycles")
      .delete()
      .eq("user_id", userId);
    if (delCycles.error) return { ok: false, error: delCycles.error.message };

    const delIncome = await supabase
      .from("income_sources")
      .delete()
      .eq("user_id", userId);
    if (delIncome.error) return { ok: false, error: delIncome.error.message };

    const delGoals = await supabase
      .from("savings_goals")
      .delete()
      .eq("user_id", userId);
    if (delGoals.error) return { ok: false, error: delGoals.error.message };

    const delUtils = await supabase
      .from("utility_logs")
      .delete()
      .eq("user_id", userId);
    if (delUtils.error) return { ok: false, error: delUtils.error.message };

    const delRecurring = await supabase
      .from("recurring_expenses")
      .delete()
      .eq("user_id", userId);
    if (delRecurring.error)
      return { ok: false, error: delRecurring.error.message };

    if (options.removeProfile) {
      const delProfile = await supabase
        .from("profiles")
        .delete()
        .eq("id", userId);
      if (delProfile.error)
        return { ok: false, error: delProfile.error.message };
    }

    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}
