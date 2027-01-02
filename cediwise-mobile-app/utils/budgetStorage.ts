import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeviceEventEmitter } from "react-native";
import type { BudgetCategory, BudgetCycle, BudgetMutation, BudgetMutationIntent, BudgetProfilePrefs, BudgetQueue, BudgetState, BudgetTransaction, DraftBudgetTransaction } from "../types/budget";
import {
  enqueueOutboxMutation,
  enqueueOutboxMutations,
  importOutboxMutations,
  loadOutboxQueue,
  outboxGeneration,
  removeOutboxDomain,
  removeOutboxMutation,
  replaceOutboxDomain,
  updateOutboxMutation,
  type OutboxMutation,
} from "./offlineOutbox";
import { invalidateBudgetHistoryGeneration, isBudgetHistoryGenerationActive } from "./budgetHistoryGeneration";
import { withBudgetHistoryOperationLock } from "./budgetHistoryOperationLock";
import { isUuid, uuidv4 } from "./uuid";
import { cyclePay } from "./cycleIncome";

const STATE_KEY_PREFIX = "@cediwise_budget_state:";
const QUEUE_KEY_PREFIX = "@cediwise_budget_queue:";
const BATCH_DRAFT_KEY_PREFIX = "@cediwise_expense_batch_drafts:";
const TERMINAL_FAILURE_KEY_PREFIX = "@cediwise_budget_terminal_failures:";

export const BUDGET_CHANGED_EVENT = "cediwise_budget_changed";

/** When set, skip emitting BUDGET_CHANGED_EVENT for this userId. Used during vitals batch to avoid reload storm. */
let suppressBudgetEmitForUser: string | null = null;

/** Suppress or resume budget change emissions. Call from vitals before/after batch; emit once at end. */
export function setSuppressBudgetEmit(userId: string | null): void {
  suppressBudgetEmitForUser = userId;
}

function emitBudgetChanged(userId: string) {
  if (suppressBudgetEmitForUser === userId) return;
  try {
    DeviceEventEmitter.emit(BUDGET_CHANGED_EVENT, { userId });
  } catch {
    // ignore event emitter failures
  }
}

/** Force emit BUDGET_CHANGED_EVENT. Call after vitals batch when suppress was used. */
export function emitBudgetChangedNow(userId: string): void {
  try {
    DeviceEventEmitter.emit(BUDGET_CHANGED_EVENT, { userId });
  } catch {
    // ignore
  }
}

/**
 * Hold change events during a multi-step save, so the app does not re-read the
 * whole budget after every queued write. Call the returned function to announce
 * the changes once; calling it again does nothing. Always call it in `finally`.
 */
export function pauseBudgetEmits(userId: string): () => void {
  setSuppressBudgetEmit(userId);
  let resumed = false;
  return () => {
    if (resumed) return;
    resumed = true;
    setSuppressBudgetEmit(null);
    emitBudgetChangedNow(userId);
  };
}

function stateKey(userId: string) {
  return `${STATE_KEY_PREFIX}${userId}`;
}

function queueKey(userId: string) {
  return `${QUEUE_KEY_PREFIX}${userId}`;
}

function batchDraftKey(userId: string) {
  return `${BATCH_DRAFT_KEY_PREFIX}${userId}`;
}

export async function loadBudgetBatchDrafts(userId: string): Promise<DraftBudgetTransaction[]> {
  const raw = await AsyncStorage.getItem(batchDraftKey(userId));
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("Unable to read saved expense drafts"); }
  if (!Array.isArray(parsed)) throw new Error("Unable to read saved expense drafts");
  const buckets = new Set(["needs", "wants", "savings"]);
  const seen = new Set<string>();
  for (const item of parsed) {
    if (!item || typeof item.tempId !== "string" || seen.has(item.tempId) || !buckets.has(item.bucket) ||
        (item.cycleId != null && typeof item.cycleId !== "string") || !Number.isFinite(item.amount) || item.amount <= 0 ||
        (item.categoryId != null && typeof item.categoryId !== "string") ||
        (item.note != null && typeof item.note !== "string") || (item.occurredAt != null && typeof item.occurredAt !== "string")) {
      throw new Error("Unable to read saved expense drafts");
    }
    seen.add(item.tempId);
  }
  return parsed as DraftBudgetTransaction[];
}

export async function saveBudgetBatchDrafts(userId: string, drafts: DraftBudgetTransaction[]): Promise<void> {
  await AsyncStorage.setItem(batchDraftKey(userId), JSON.stringify(drafts));
}

function terminalFailureKey(userId: string) {
  return `${TERMINAL_FAILURE_KEY_PREFIX}${userId}`;
}

type TerminalFailureReceipt = { error: string; recordedAt: number };

async function readTerminalFailureReceipts(userId: string): Promise<Record<string, TerminalFailureReceipt>> {
  const raw = await AsyncStorage.getItem(terminalFailureKey(userId));
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Record<string, TerminalFailureReceipt>;
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/** Persist terminal queue outcomes so concurrent flush callers cannot mistake removal for success. */
export async function recordBudgetMutationTerminalFailure(
  userId: string,
  mutationId: string,
  error: string,
): Promise<void> {
  const receipts = await readTerminalFailureReceipts(userId);
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const retained = Object.fromEntries(Object.entries(receipts)
    .filter(([, receipt]) => Number.isFinite(receipt?.recordedAt) && receipt.recordedAt >= cutoff)
    .slice(-99));
  retained[mutationId] = { error, recordedAt: Date.now() };
  await AsyncStorage.setItem(terminalFailureKey(userId), JSON.stringify(retained));
}

export async function readBudgetMutationTerminalFailure(
  userId: string,
  mutationId: string,
): Promise<string | null> {
  const receipt = (await readTerminalFailureReceipts(userId))[mutationId];
  return receipt && Number.isFinite(receipt.recordedAt) &&
    receipt.recordedAt >= Date.now() - 30 * 24 * 60 * 60 * 1000 && typeof receipt.error === "string"
    ? receipt.error
    : null;
}

export async function clearBudgetMutationTerminalFailure(
  userId: string,
  mutationId: string,
): Promise<void> {
  const receipts = await readTerminalFailureReceipts(userId);
  if (!(mutationId in receipts)) return;
  delete receipts[mutationId];
  await AsyncStorage.setItem(terminalFailureKey(userId), JSON.stringify(receipts));
}

const BUDGET_OUTBOX_DOMAIN = "budget";
const RECEIPT_BACKED_KINDS = new Set<BudgetMutation["kind"]>([
  "insert_transaction", "update_transaction", "delete_transaction",
  "upsert_category", "delete_category", "archive_category", "update_category_limit",
]);
const legacyQueueMigrations = new Map<string, Promise<void>>();
const budgetStateWriteTails = new Map<string, Promise<unknown>>();

function withBudgetStateLock<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = budgetStateWriteTails.get(userId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(action);
  budgetStateWriteTails.set(userId, run);
  return run;
}

async function migrateLegacyBudgetQueue(userId: string): Promise<void> {
  const pending = legacyQueueMigrations.get(userId);
  if (pending) return pending;

  const migration = (async () => {
    const key = queueKey(userId);
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return;

    let legacy: BudgetQueue;
    try {
      legacy = JSON.parse(raw) as BudgetQueue;
      if (
        legacy?.userId !== userId ||
        legacy?.version !== 1 ||
        !Array.isArray(legacy.items)
      ) {
        throw new Error("Invalid saved budget queue");
      }
    } catch {
      throw new Error("Unable to read saved budget queue");
    }

    // Import is idempotent: if the app stops after writing the shared outbox
    // but before removing the legacy key, the next launch skips existing IDs.
    await importOutboxMutations(
      userId,
      BUDGET_OUTBOX_DOMAIN,
      [...legacy.items].reverse(),
    );
    await AsyncStorage.removeItem(key);
  })();

  legacyQueueMigrations.set(userId, migration);
  try {
    await migration;
  } finally {
    if (legacyQueueMigrations.get(userId) === migration) {
      legacyQueueMigrations.delete(userId);
    }
  }
}

export function createEmptyBudgetState(userId: string): BudgetState {
  const now = new Date().toISOString();
  return {
    version: 1,
    userId,
    persistenceRevision: 0,
    prefs: {},
    incomeSources: [],
    cycles: [],
    categories: [],
    transactions: [],
    historyCoverage: { windowStart: "", windowEnd: "", state: "unverified" },
    historyStage: null,
    historyConfirmedIds: [],
    updatedAt: now,
  };
}

export function createEmptyQueue(userId: string): BudgetQueue {
  const now = new Date().toISOString();
  return {
    version: 1,
    userId,
    items: [],
    updatedAt: now,
  };
}

function ensureIntentUuid(mutation: BudgetMutation): BudgetMutation {
  if (!RECEIPT_BACKED_KINDS.has(mutation.kind)) return mutation;
  const payload = mutation.payload && typeof mutation.payload === "object"
    ? mutation.payload
    : {};
  if (isUuid(payload.intent_uuid)) return mutation;
  return { ...mutation, payload: { ...payload, intent_uuid: uuidv4() } };
}

function parseBudgetMutationIntent(mutation: BudgetMutation): BudgetMutationIntent | null {
  if (!RECEIPT_BACKED_KINDS.has(mutation.kind)) return null;
  const payload = mutation.payload && typeof mutation.payload === "object" ? mutation.payload : {};
  const entity = mutation.kind.includes("transaction") ? "transaction" : "category";
  const operation = mutation.kind.startsWith("insert_") || mutation.kind === "upsert_category"
    ? "create"
    : mutation.kind.startsWith("update_") || mutation.kind === "update_category_limit" || mutation.kind === "archive_category"
      ? "update"
      : "delete";
  if (!isUuid(payload.intent_uuid) || !isUuid(payload.id)) return null;
  if (payload.user_id != null && payload.user_id !== mutation.userId) return null;
  return {
    intentUuid: payload.intent_uuid,
    userId: mutation.userId,
    entity,
    operation,
    recordId: payload.id,
    payload,
    state: mutation.lastError ? "unresolved" : "pending",
  };
}

function payloadString(payload: Record<string, unknown>, snake: string, camel?: string): string | undefined {
  const value = payload[snake] ?? (camel ? payload[camel] : undefined);
  return typeof value === "string" ? value : undefined;
}

function projectTransactionMutation(
  transactions: BudgetTransaction[],
  mutation: BudgetMutation,
  intent: BudgetMutationIntent,
): BudgetTransaction[] {
  const existing = transactions.find((row) => row.id === intent.recordId);
  if (mutation.terminalOutcome === "not_found") {
    return existing ? transactions.filter((row) => row.id !== intent.recordId) : transactions;
  }
  if (intent.operation === "delete") return existing ? transactions.filter((row) => row.id !== intent.recordId) : transactions;
  const payload = intent.payload;
  const cycleId = payloadString(payload, "cycle_id", "cycleId") ?? existing?.cycleId;
  const occurredAt = payloadString(payload, "occurred_at", "occurredAt") ?? existing?.occurredAt;
  if (!cycleId || !occurredAt) return transactions;
  const rawAmount = payload.amount ?? existing?.amount;
  const amount = typeof rawAmount === "number" ? rawAmount : Number(rawAmount);
  if (!Number.isFinite(amount) || amount < 0) return transactions;
  const rawBucket = payload.bucket ?? existing?.bucket;
  const bucket = rawBucket === "wants" || rawBucket === "savings" ? rawBucket : rawBucket === "needs" ? "needs" : null;
  if (!bucket) return transactions;
  const createdAt = payloadString(payload, "created_at", "createdAt") ?? existing?.createdAt ?? mutation.createdAt;
  const transaction: BudgetTransaction = {
    id: intent.recordId,
    userId: mutation.userId,
    cycleId,
    bucket,
    categoryId: payload.category_id === undefined && payload.categoryId === undefined
      ? existing?.categoryId ?? null
      : payload.category_id == null ? null : String(payload.category_id ?? payload.categoryId),
    amount,
    note: payload.note === undefined ? existing?.note : payload.note == null ? undefined : String(payload.note),
    occurredAt,
    source: payload.source === "sms_webhook" ? "sms_webhook" : payload.source === "manual" ? "manual" : existing?.source ?? "manual",
    debtId: payload.debt_id === undefined && payload.debtId === undefined
      ? existing?.debtId ?? null
      : payload.debt_id == null ? null : String(payload.debt_id ?? payload.debtId),
    createdAt,
  };
  // A queued edit moves the row one version on, so a following edit expects that.
  const version = typeof payload.expected_version === "number" ? payload.expected_version + 1 : existing?.version;
  if (version !== undefined) transaction.version = version;
  if (existing && sameTransaction(existing, transaction)) return transactions;
  return existing
    ? transactions.map((row) => row.id === transaction.id ? transaction : row)
    : [transaction, ...transactions];
}

function projectCategoryMutation(
  state: BudgetState,
  mutation: BudgetMutation,
  intent: BudgetMutationIntent,
): BudgetState {
  if (mutation.terminalOutcome === "not_found") {
    return {
      ...state,
      categories: state.categories.filter((category) => category.id !== intent.recordId),
    };
  }
  if (intent.operation === "delete") {
    const hasCategory = state.categories.some((category) => category.id === intent.recordId);
    const hasAssignedTransactions = state.transactions.some((transaction) => transaction.categoryId === intent.recordId);
    if (!hasCategory && !hasAssignedTransactions) return state;
    return {
      ...state,
      categories: state.categories.filter((category) => category.id !== intent.recordId),
      transactions: state.transactions.map((transaction) => transaction.categoryId === intent.recordId
        ? { ...transaction, categoryId: null }
        : transaction),
    };
  }
  const payload = intent.payload;
  const existing = state.categories.find((row) => row.id === intent.recordId);
  const category: BudgetCategory = {
    id: intent.recordId,
    userId: mutation.userId,
    cycleId: payloadString(payload, "cycle_id", "cycleId") ?? existing?.cycleId ?? "",
    bucket: payload.bucket === "wants" || payload.bucket === "savings" ? payload.bucket : payload.bucket === "needs" ? "needs" : existing?.bucket ?? "needs",
    name: payloadString(payload, "name") ?? existing?.name ?? "",
    icon: payload.icon === undefined ? existing?.icon ?? null : payload.icon == null ? null : String(payload.icon),
    limitAmount: Number.isFinite(Number(payload.limit_amount ?? payload.limitAmount))
      ? Number(payload.limit_amount ?? payload.limitAmount)
      : existing?.limitAmount ?? 0,
    isCustom: typeof payload.is_custom === "boolean" ? payload.is_custom : existing?.isCustom ?? false,
    parentId: payload.parent_id === undefined ? existing?.parentId ?? null : payload.parent_id == null ? null : String(payload.parent_id),
    sortOrder: Number.isFinite(Number(payload.sort_order ?? payload.sortOrder)) ? Number(payload.sort_order ?? payload.sortOrder) : existing?.sortOrder ?? 0,
    suggestedLimit: payload.suggested_limit === undefined ? existing?.suggestedLimit ?? null : payload.suggested_limit == null ? null : Number(payload.suggested_limit),
    isArchived: typeof payload.is_archived === "boolean" ? payload.is_archived : existing?.isArchived ?? false,
    manualOverride: typeof payload.manual_override === "boolean" ? payload.manual_override : existing?.manualOverride ?? false,
    createdAt: payloadString(payload, "created_at", "createdAt") ?? existing?.createdAt ?? mutation.createdAt,
    updatedAt: payloadString(payload, "updated_at", "updatedAt") ?? mutation.createdAt,
  };
  if (mutation.kind === "archive_category") category.isArchived = payload.is_archived === true;
  if (mutation.kind === "update_category_limit") {
    const nextLimit = Number(payload.limit_amount ?? payload.limitAmount);
    if (Number.isFinite(nextLimit)) category.limitAmount = nextLimit;
  }
  if (existing && JSON.stringify(existing) === JSON.stringify(category)) return state;
  return {
    ...state,
    categories: existing
      ? state.categories.map((row) => row.id === category.id ? category : row)
      : [category, ...state.categories],
  };
}

/** Replay account-scoped receipt-backed writes in their original FIFO order. */
export function replayBudgetMutationIntents(state: BudgetState, queue: BudgetQueue): BudgetState {
  if (state.userId !== queue.userId) return state;
  let projected = state;
  const terminalMissing = new Set<string>();
  for (const mutation of [...queue.items].reverse()) {
    if (mutation.userId !== state.userId) continue;
    const payload = mutation.payload && typeof mutation.payload === "object" ? mutation.payload as Record<string, unknown> : {};
    if (mutation.kind === "upsert_profile") {
      const localPrefs = payload.local_prefs && typeof payload.local_prefs === "object"
        ? payload.local_prefs as Record<string, unknown>
        : {};
      const prefs = {
        ...projected.prefs,
          ...(typeof payload.payday_day === "number" ? { paydayDay: payload.payday_day } : {}),
          ...(typeof payload.enable_auto_reallocation === "boolean" ? { enableAutoReallocation: payload.enable_auto_reallocation } : {}),
          ...(Array.isArray(payload.interests) ? { interests: payload.interests.filter((value): value is string => typeof value === "string") } : {}),
          ...(localPrefs.lifeStage === null || localPrefs.lifeStage === "student" || localPrefs.lifeStage === "young_professional" || localPrefs.lifeStage === "family" || localPrefs.lifeStage === "retiree" ? { lifeStage: localPrefs.lifeStage as BudgetProfilePrefs["lifeStage"] } : {}),
          ...(localPrefs.budgetEngineMode === "recommend_only" || localPrefs.budgetEngineMode === "auto_apply_safe_rules" || localPrefs.budgetEngineMode === "manual_off" ? { budgetEngineMode: localPrefs.budgetEngineMode as BudgetProfilePrefs["budgetEngineMode"] } : {}),
          ...(localPrefs.budgetEnforcement === "strict" || localPrefs.budgetEnforcement === "flexible" ? { budgetEnforcement: localPrefs.budgetEnforcement as BudgetProfilePrefs["budgetEnforcement"] } : {}),
      };
      if (JSON.stringify(prefs) !== JSON.stringify(projected.prefs)) projected = { ...projected, prefs };
      continue;
    }
    if (mutation.kind === "upsert_cycle" && isUuid(payload.id) && payload.user_id === mutation.userId) {
      const old = projected.cycles.find((cycle) => cycle.id === payload.id);
      const rollover = payload.rollover_from_previous && typeof payload.rollover_from_previous === "object"
        ? payload.rollover_from_previous as Record<string, unknown>
        : old?.rolloverFromPrevious ?? { needs: 0, wants: 0, savings: 0 };
      const cycle: BudgetCycle = {
        id: payload.id,
        userId: mutation.userId,
        startDate: payloadString(payload, "start_date", "startDate") ?? old?.startDate ?? "",
        endDate: payloadString(payload, "end_date", "endDate") ?? old?.endDate ?? "",
        paydayDay: Number(payload.payday_day ?? old?.paydayDay ?? 1),
        needsPct: Number(payload.needs_pct ?? old?.needsPct ?? 0.5),
        wantsPct: Number(payload.wants_pct ?? old?.wantsPct ?? 0.3),
        savingsPct: Number(payload.savings_pct ?? old?.savingsPct ?? 0.2),
        rolloverFromPrevious: {
          needs: Number(rollover.needs ?? 0), wants: Number(rollover.wants ?? 0), savings: Number(rollover.savings ?? 0),
        },
        reallocationApplied: typeof payload.reallocation_applied === "boolean" ? payload.reallocation_applied : old?.reallocationApplied ?? false,
        reallocationReason: payload.reallocation_reason == null ? old?.reallocationReason ?? null : String(payload.reallocation_reason),
        ...("income_target" in payload
          ? cyclePay(Number(payload.income_target), payload.carried_in_confirmed == null ? null : Number(payload.carried_in_confirmed))
          : cyclePay(old?.incomeTarget, old?.carriedInConfirmed)),
        createdAt: payloadString(payload, "created_at", "createdAt") ?? old?.createdAt ?? mutation.createdAt,
        updatedAt: payloadString(payload, "updated_at", "updatedAt") ?? old?.updatedAt ?? mutation.createdAt,
      };
      if (cycle.startDate && cycle.endDate && Number.isFinite(cycle.paydayDay)) {
        if (!old || JSON.stringify(old) !== JSON.stringify(cycle)) {
          projected = { ...projected, cycles: old
            ? projected.cycles.map((item) => item.id === cycle.id ? cycle : item)
            : [cycle, ...projected.cycles] };
        }
      }
      continue;
    }
    if (mutation.kind === "upsert_income_source" && isUuid(payload.id) && payload.user_id === mutation.userId) {
      const old = projected.incomeSources.find((source) => source.id === payload.id);
      const type = payload.type === "side" ? "side" : payload.type === "primary" ? "primary" : old?.type;
      const amount = Number(payload.amount ?? old?.amount);
      if (type && Number.isFinite(amount)) {
        const source = {
          id: payload.id,
          userId: mutation.userId,
          name: payloadString(payload, "name") ?? old?.name ?? "",
          type,
          amount,
          applyDeductions: typeof payload.apply_deductions === "boolean" ? payload.apply_deductions : old?.applyDeductions ?? false,
          createdAt: payloadString(payload, "created_at", "createdAt") ?? old?.createdAt ?? mutation.createdAt,
          updatedAt: payloadString(payload, "updated_at", "updatedAt") ?? old?.updatedAt ?? mutation.createdAt,
        };
        if (!old || JSON.stringify(old) !== JSON.stringify(source)) {
          projected = { ...projected, incomeSources: old
            ? projected.incomeSources.map((item) => item.id === source.id ? source : item)
            : [source, ...projected.incomeSources] };
        }
      }
      continue;
    }
    if (mutation.kind === "delete_income_source" && isUuid(payload.id)) {
      const remaining = projected.incomeSources.filter((source) => source.id !== payload.id);
      if (remaining.length !== projected.incomeSources.length) projected = { ...projected, incomeSources: remaining };
      continue;
    }
    const intent = parseBudgetMutationIntent(mutation);
    if (!intent) continue;
    const entityRecordId = `${intent.entity}:${intent.recordId}`;
    if (mutation.terminalOutcome === "not_found") terminalMissing.add(entityRecordId);
    else if (terminalMissing.has(entityRecordId) && intent.operation === "update") continue;
    if (intent.entity === "transaction") {
      const transactions = projectTransactionMutation(projected.transactions, mutation, intent);
      if (transactions !== projected.transactions) projected = { ...projected, transactions };
    } else {
      projected = projectCategoryMutation(projected, mutation, intent);
    }
  }
  return projected;
}

function sameTransaction(left: BudgetState["transactions"][number], right: BudgetState["transactions"][number]): boolean {
  return left.id === right.id && left.userId === right.userId && left.cycleId === right.cycleId &&
    left.bucket === right.bucket && left.categoryId === right.categoryId && left.amount === right.amount &&
    left.note === right.note && left.occurredAt === right.occurredAt && left.source === right.source &&
    left.debtId === right.debtId && left.createdAt === right.createdAt && left.version === right.version;
}

function restoreUncommittedHistoryRows(
  next: BudgetState,
  current: BudgetState,
  preserveIds: ReadonlySet<string> = new Set(),
): BudgetState["transactions"] {
  const stage = current.historyStage;
  if (!stage) return next.transactions;
  const stagedRows = new Map((stage.projectedRows ?? stage.rows).map((row) => [row.id, row]));
  const previousRows = new Map((stage.previousRows ?? []).map((row) => [row.id, row]));
  const insertedIds = new Set(stage.insertedIds ?? []);
  const restored: BudgetState["transactions"] = [];
  for (const row of next.transactions) {
    if (preserveIds.has(row.id)) {
      restored.push(row);
      continue;
    }
    const staged = stagedRows.get(row.id);
    if (!staged || !sameTransaction(row, staged)) {
      restored.push(row);
      continue;
    }
    const previous = previousRows.get(row.id);
    if (previous) restored.push(previous);
    else if (!insertedIds.has(row.id)) restored.push(row);
  }
  return restored;
}

function restoreSetupForSave(
  next: BudgetState,
  current: BudgetState,
  savedTransactions: BudgetState["transactions"],
): Pick<BudgetState, "prefs" | "incomeSources" | "cycles" | "categories"> {
  const stage = current.historyStage;
  const previous = stage?.previousSetup;
  const projected = stage?.remoteSetup;
  if (!previous || !projected) {
    return { prefs: next.prefs, incomeSources: next.incomeSources, cycles: next.cycles, categories: next.categories };
  }
  const restoreRows = <T extends { id: string }>(rows: T[], before: T[], remote: T[], referencedIds = new Set<string>()): T[] => {
    const beforeById = new Map(before.map((row) => [row.id, row]));
    const remoteById = new Map(remote.map((row) => [row.id, row]));
    const result = new Map(rows.map((row) => [row.id, row]));
    for (const [id, remoteRow] of remoteById) {
      const nextRow = result.get(id);
      if (!nextRow || JSON.stringify(nextRow) !== JSON.stringify(remoteRow)) continue;
      const old = beforeById.get(id);
      if (old) {
        result.set(id, old);
      } else if (!referencedIds.has(id)) {
        result.delete(id);
      }
    }
    for (const old of before) {
      if (!remoteById.has(old.id) && !result.has(old.id)) result.set(old.id, old);
    }
    return [...result.values()];
  };
  const prefs = { ...next.prefs };
  const previousPrefs = previous.prefs as Record<string, unknown>;
  const remotePrefs = projected.prefs as Record<string, unknown>;
  for (const [key, remoteValue] of Object.entries(remotePrefs)) {
    if (JSON.stringify((prefs as Record<string, unknown>)[key]) !== JSON.stringify(remoteValue)) continue;
    if (Object.prototype.hasOwnProperty.call(previousPrefs, key)) {
      (prefs as Record<string, unknown>)[key] = previousPrefs[key];
    } else {
      delete (prefs as Record<string, unknown>)[key];
    }
  }
  for (const [key, previousValue] of Object.entries(previousPrefs)) {
    if (!Object.prototype.hasOwnProperty.call(remotePrefs, key) && !Object.prototype.hasOwnProperty.call(prefs, key)) {
      (prefs as Record<string, unknown>)[key] = previousValue;
    }
  }
  const categories = restoreRows(next.categories, previous.categories, projected.categories, new Set(savedTransactions.flatMap((row) => row.categoryId ? [row.categoryId] : [])));
  const referencedCycleIds = new Set([
    ...savedTransactions.map((row) => row.cycleId),
    ...categories.map((category) => category.cycleId),
  ]);
  return {
    prefs,
    incomeSources: restoreRows(next.incomeSources, previous.incomeSources, projected.incomeSources),
    cycles: restoreRows(next.cycles, previous.cycles, projected.cycles, referencedCycleIds),
    categories,
  };
}

function budgetMutationProjectionChanged(left: BudgetState, right: BudgetState): boolean {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  };
  return JSON.stringify(canonical([
    left.prefs, left.incomeSources, left.cycles, left.categories, left.transactions,
  ])) !== JSON.stringify(canonical([
    right.prefs, right.incomeSources, right.cycles, right.categories, right.transactions,
  ]));
}

function replayWithStagedRollback(
  current: BudgetState,
  queue: BudgetQueue,
  preserveIds: ReadonlySet<string>,
  force = false,
): BudgetState {
  const replayedCurrent = replayBudgetMutationIntents(current, queue);
  if (!current.historyStage || (!force && !budgetMutationProjectionChanged(current, replayedCurrent))) return replayedCurrent;
  const cycleIds = new Set<string>();
  const categoryIds = new Set<string>();
  for (const item of queue.items) {
    const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
    if (typeof payload.cycle_id === "string") cycleIds.add(payload.cycle_id);
    if ((item.kind === "upsert_cycle") && typeof payload.id === "string") cycleIds.add(payload.id);
    if (["upsert_category", "archive_category", "update_category_limit", "delete_category"].includes(item.kind) && typeof payload.id === "string") {
      categoryIds.add(payload.id);
    }
    if (typeof payload.category_id === "string" && ["insert_transaction", "update_transaction"].includes(item.kind)) {
      categoryIds.add(payload.category_id);
    }
  }
  const baseline = restoreStagedBudgetHistoryProjection(current, preserveIds, { cycleIds, categoryIds });
  return replayBudgetMutationIntents(baseline, queue);
}

export function restoreStagedBudgetHistoryProjection(
  state: BudgetState,
  preserveIds: ReadonlySet<string> = new Set(),
  requiredSetup: { cycleIds?: ReadonlySet<string>; categoryIds?: ReadonlySet<string> } = {},
): BudgetState {
  const stage = state.historyStage;
  if (!stage) return state;
  const previousSetup = stage.previousSetup;
  const remoteSetup = stage.remoteSetup;
  const restoreRequired = <T extends { id: string }>(
    previous: T[], remote: T[] | undefined, ids: ReadonlySet<string> | undefined,
  ): T[] => {
    if (!ids || !remote) return previous;
    const rows = new Map(previous.map((row) => [row.id, row]));
    for (const id of ids) {
      if (rows.has(id)) continue;
      const row = remote.find((candidate) => candidate.id === id);
      if (row) rows.set(id, row);
    }
    return [...rows.values()];
  };
  return {
    ...state,
    transactions: restoreUncommittedHistoryRows(state, state, preserveIds),
    ...(previousSetup ? {
      prefs: Object.keys(previousSetup.prefs).length > 0 ? previousSetup.prefs : state.prefs,
      incomeSources: previousSetup.incomeSources,
      // An empty pre-hydrate baseline (e.g. after clearing the local cache) has nothing to roll back
      // to; keep the staged server rows rather than persisting empty cycles/categories.
      cycles: previousSetup.cycles.length > 0
        ? restoreRequired(previousSetup.cycles, remoteSetup?.cycles, requiredSetup.cycleIds)
        : state.cycles,
      categories: previousSetup.categories.length > 0
        ? restoreRequired(previousSetup.categories, remoteSetup?.categories, requiredSetup.categoryIds)
        : state.categories,
    } : {}),
  };
}

export async function loadBudgetState(userId: string): Promise<BudgetState> {
  const raw = await AsyncStorage.getItem(stateKey(userId));
  if (!raw) {
    return createEmptyBudgetState(userId);
  }
  try {
    const parsed = JSON.parse(raw) as BudgetState;
    if (parsed?.userId !== userId || parsed?.version !== 1) {
      throw new Error("Invalid saved budget state");
    }

    // Back-compat: older local data may contain a "utilities" bucket.
    // In v1, utilities are treated as part of needs.
    const normalizeBucket = (b: any) => (b === "utilities" ? "needs" : b);
    const normalized: BudgetState = {
      ...parsed,
      persistenceRevision: Number.isSafeInteger(parsed.persistenceRevision) && (parsed.persistenceRevision ?? 0) >= 0
        ? parsed.persistenceRevision ?? 0
        : 0,
      historyCoverage: parsed.historyCoverage ?? { windowStart: "", windowEnd: "", state: "unverified" },
      historyStage: parsed.historyStage ?? null,
      historyConfirmedIds: Array.isArray(parsed.historyConfirmedIds) ? parsed.historyConfirmedIds : [],
      categories: (parsed.categories ?? []).map((c: any) => ({
        ...c,
        bucket: normalizeBucket(c.bucket),
      })),
      transactions: (parsed.transactions ?? []).map((t: any) => ({
        ...t,
        bucket: normalizeBucket(t.bucket),
      })),
    };

    return normalized;
  } catch {
    throw new Error("Unable to read saved budget state");
  }
}

export async function saveBudgetState(
  next: BudgetState,
  options?: { skipEmit?: boolean }
): Promise<BudgetState> {
  // Ordinary full-state saves may represent a transaction/category/cycle write
  // and originate from a snapshot captured before hydration finished. Invalidate
  // active scans before serializing that save so an old page cannot overwrite it.
  const saved = await withBudgetHistoryOperationLock(next.userId, async () => {
    return withBudgetStateLock(next.userId, async () => {
      const current = await loadBudgetState(next.userId);
      if ((next.persistenceRevision ?? 0) !== (current.persistenceRevision ?? 0)) {
        throw new Error("Budget state changed while saving; reload the latest state and retry.");
      }
      invalidateBudgetHistoryGeneration(next.userId);
      const transactions = restoreUncommittedHistoryRows(next, current);
      const restoredSetup = restoreSetupForSave(next, current, transactions);
      const state: BudgetState = {
        ...next,
        ...restoredSetup,
        transactions,
        persistenceRevision: (current.persistenceRevision ?? 0) + 1,
        historyStage: null,
        historyCoverage: {
          ...(current.historyCoverage ?? next.historyCoverage ?? { windowStart: "", windowEnd: "" }),
          state: "stale",
        },
        historyConfirmedIds: current.historyConfirmedIds ?? next.historyConfirmedIds ?? [],
        updatedAt: new Date().toISOString(),
      };
      await AsyncStorage.setItem(stateKey(state.userId), JSON.stringify(state));
      return state;
    });
  });
  if (!options?.skipEmit) emitBudgetChanged(next.userId);
  return saved;
}

/** Serialize account-scoped cache read/modify/write operations with full-state saves. */
export async function updateBudgetState(
  userId: string,
  update: (current: BudgetState) => BudgetState,
  options?: { skipEmit?: boolean },
): Promise<BudgetState> {
  const saved = await withBudgetStateLock(userId, async () => {
    const current = await loadBudgetState(userId);
    const next = update(current);
    if (next.userId !== userId) throw new Error("Budget state owner changed during update");
    if (next === current) return current;
    const state = {
      ...next,
      persistenceRevision: (current.persistenceRevision ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(stateKey(userId), JSON.stringify(state));
    return state;
  });
  if (!options?.skipEmit) emitBudgetChanged(userId);
  return saved;
}

async function readBudgetQueue(userId: string): Promise<BudgetQueue> {
  await migrateLegacyBudgetQueue(userId);
  const queue = await loadOutboxQueue(userId);
  const rawItems = queue.items
    .filter((item) => item.domain === BUDGET_OUTBOX_DOMAIN)
    // The legacy budget queue kept newest items first. Preserve that visible
    // and tie-break ordering while the shared queue stores domain entries FIFO.
    .reverse() as BudgetMutation[];
  let changed = false;
  const items = rawItems.map((raw) => {
    const normalized = ensureIntentUuid(raw);
    if (normalized !== raw) changed = true;
    return normalized;
  });
  if (changed) {
    // Upgrade legacy transaction/category queue payloads once so retries reuse
    // the same receipt UUID after restart, including already migrated queues.
    await replaceOutboxDomain(userId, BUDGET_OUTBOX_DOMAIN, [...items].reverse());
  }
  return { version: 1, userId, items, updatedAt: queue.updatedAt };
}

async function readBudgetStateAndQueueWithinOperation(userId: string): Promise<{ state: BudgetState; queue: BudgetQueue }> {
  const initial = await loadBudgetState(userId);
  const queue = await readBudgetQueue(userId);
  const pendingIds = new Set(queue.items.map((item) => {
    const payload = item.payload && typeof item.payload === "object" ? item.payload : {};
    return String(payload.id ?? payload.record_id ?? "");
  }).filter(Boolean));
  const hasReplayableIntent = queue.items.some((item) =>
    RECEIPT_BACKED_KINDS.has(item.kind) || item.kind === "upsert_profile" || item.kind === "upsert_cycle" ||
    item.kind === "upsert_income_source" || item.kind === "delete_income_source",
  );
  const state = await updateBudgetState(userId, (current) => {
    const stage = current.historyStage;
    const stageIsInactive = !!stage && !isBudgetHistoryGenerationActive(userId, stage.generation);
    const projected = stageIsInactive
      ? replayWithStagedRollback(current, queue, pendingIds, true)
      : hasReplayableIntent
        ? replayWithStagedRollback(current, queue, pendingIds)
        : current;
    if (!budgetMutationProjectionChanged(projected, current) && projected.historyStage === current.historyStage) return current;
    if (!hasReplayableIntent || stageIsInactive) return projected;
    return {
      ...projected,
      historyStage: null,
      historyCoverage: { ...(current.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
    };
  }, { skipEmit: true });
  return { state: state.persistenceRevision === initial.persistenceRevision ? initial : state, queue };
}

/** Load cache and outbox together, replaying durable transaction/category intents before UI exposure. */
export async function loadBudgetStateAndQueue(userId: string): Promise<{ state: BudgetState; queue: BudgetQueue }> {
  return withBudgetHistoryOperationLock(userId, () => readBudgetStateAndQueueWithinOperation(userId));
}

// Concurrent callers share one queue read only while no outbox write has happened since
// that read was requested, so a caller never receives a snapshot older than its own commit.
const inflightQueueReads = new Map<string, { generation: number; promise: Promise<BudgetQueue> }>();

export function loadBudgetQueue(userId: string): Promise<BudgetQueue> {
  const generation = outboxGeneration(userId);
  const existing = inflightQueueReads.get(userId);
  if (existing && existing.generation === generation) return existing.promise;
  const promise: Promise<BudgetQueue> = withBudgetHistoryOperationLock(userId, () => readBudgetQueue(userId))
    .finally(() => {
      if (inflightQueueReads.get(userId)?.promise === promise) inflightQueueReads.delete(userId);
    });
  inflightQueueReads.set(userId, { generation, promise });
  return promise;
}

/** Read the queue while the caller holds withBudgetHistoryOperationLock. */
export async function loadBudgetQueueWithinHistoryOperation(userId: string): Promise<BudgetQueue> {
  return readBudgetQueue(userId);
}

/** Capture the replace/merge decision and its CAS base as one account snapshot. */
export async function loadBudgetHydrationSnapshot(userId: string): Promise<{
  state: BudgetState;
  queue: BudgetQueue;
}> {
  return withBudgetHistoryOperationLock(userId, () => readBudgetStateAndQueueWithinOperation(userId));
}

export async function saveBudgetQueue(next: BudgetQueue): Promise<void> {
  const queue: BudgetQueue = { ...next, updatedAt: new Date().toISOString() };
  await withBudgetHistoryOperationLock(queue.userId, async () => {
    await invalidateStagedHistory(queue.userId, queue.items);
    await migrateLegacyBudgetQueue(queue.userId);
    await replaceOutboxDomain(queue.userId, BUDGET_OUTBOX_DOMAIN, [...queue.items].reverse());
    emitBudgetChanged(queue.userId);
  });
}

export async function enqueueMutation(
  userId: string,
  mutation: Omit<BudgetMutation, "retryCount">
): Promise<BudgetMutation> {
  const item: BudgetMutation = ensureIntentUuid({
    ...mutation,
    retryCount: 0,
  });
  await withBudgetHistoryOperationLock(userId, async () => {
    await invalidateStagedHistory(userId, [item]);
    await migrateLegacyBudgetQueue(userId);
    await enqueueOutboxMutation(userId, { ...item, domain: BUDGET_OUTBOX_DOMAIN });
    emitBudgetChanged(userId);
  });
  return item;
}

/** Persist intents first, then their local projection, and publish one change event. */
export async function commitBudgetMutations(
  userId: string,
  mutations: readonly Omit<BudgetMutation, "retryCount">[],
  optimisticState?: BudgetState,
): Promise<BudgetMutation[]> {
  const items = mutations.map((mutation) => ensureIntentUuid({ ...mutation, retryCount: 0 }));
  if (items.some((item) => item.userId !== userId)) throw new Error("Budget mutation user does not match its account queue.");
  let queuedCount = 0;
  try {
    const queued = await withBudgetHistoryOperationLock(userId, async () => {
      const before = optimisticState ? await loadBudgetState(userId) : null;
      if (optimisticState && (optimisticState.userId !== userId || optimisticState.persistenceRevision !== before?.persistenceRevision)) {
        throw new Error("Budget state changed while saving; reload the latest state and retry.");
      }
      await migrateLegacyBudgetQueue(userId);
      const committedItems = await enqueueOutboxMutations<BudgetMutation & OutboxMutation>(
        userId,
        items.map((item) => {
          // Upserts of the same row are full-row writes: the latest one supersedes queued ones.
          const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
          const rowId = payload.id;
          // Profile upserts are partial payloads on one shared row; they must not supersede each other.
          const coalesceKey = item.kind.startsWith("upsert_") && item.kind !== "upsert_profile" && typeof rowId === "string" ? `${item.kind}:${rowId}` : undefined;
          return { ...item, domain: BUDGET_OUTBOX_DOMAIN, coalesceKey };
        }),
      );
      queuedCount = committedItems.length;
      invalidateBudgetHistoryGeneration(userId);
      const queue = await readBudgetQueue(userId);
      await updateBudgetState(userId, (current) => {
        const preserveIds = new Set(items.map((item) => {
          const payload = item.payload && typeof item.payload === "object" ? item.payload : {};
          return String(payload.id ?? payload.record_id ?? "");
        }).filter(Boolean));
        const projected = replayWithStagedRollback(current, queue, preserveIds);
        return {
          ...projected,
          persistenceRevision: (current.persistenceRevision ?? 0) + 1,
          historyStage: null,
          historyCoverage: { ...(current.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
        };
      }, { skipEmit: true });
      return committedItems;
    });
    emitBudgetChanged(userId);
    return queued;
  } catch (error) {
    if (queuedCount === 0) throw error;
    // The durable batch is already accepted. Leave it queued for startup replay
    // instead of reporting a failed save that a caller might retry as a new expense.
    emitBudgetChanged(userId);
    return items;
  }
}

/** Reconcile local projection before an acknowledged intent is removed. */
export async function finalizeBudgetMutationProjection(userId: string, mutationId: string): Promise<void> {
  await withBudgetHistoryOperationLock(userId, async () => {
    const queue = await readBudgetQueue(userId);
    if (!queue.items.some((item) => item.id === mutationId)) return;
    const payloadIds = new Set(queue.items.map((item) => {
      const payload = item.payload && typeof item.payload === "object" ? item.payload : {};
      return String(payload.id ?? payload.record_id ?? "");
    }).filter(Boolean));
    // Usually the optimistic projection already holds the acknowledged write. When replay
    // changes nothing, skip the full-state rewrite and keep the staged history.
    const current = await loadBudgetState(userId);
    if (!budgetMutationProjectionChanged(current, replayWithStagedRollback(current, queue, payloadIds, false))) return;
    invalidateBudgetHistoryGeneration(userId);
    await updateBudgetState(userId, (state) => {
      const projected = replayWithStagedRollback(state, queue, payloadIds, true);
      return {
        ...projected,
        persistenceRevision: (state.persistenceRevision ?? 0) + 1,
        historyStage: null,
        historyCoverage: { ...(state.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
      };
    }, { skipEmit: true });
  });
}

/** Persist a terminal not-found marker before pruning the rejected optimistic row. */
export async function rejectMissingBudgetMutation(userId: string, mutationId: string): Promise<void> {
  await withBudgetHistoryOperationLock(userId, async () => {
    const queue = await readBudgetQueue(userId);
    const targetIndex = queue.items.findIndex((item) => item.id === mutationId);
    if (targetIndex < 0) return;
    const target = queue.items[targetIndex];
    const targetPayload = target.payload && typeof target.payload === "object" ? target.payload : {};
    const recordId = typeof targetPayload.id === "string" ? targetPayload.id : null;
    const entity = target.kind.includes("transaction") ? "transaction" : "category";
    const staleIntentIds = queue.items.filter((item, itemIndex) => {
      if (itemIndex > targetIndex || (item.id !== mutationId && itemIndex === targetIndex)) return false;
      const payload = item.payload && typeof item.payload === "object" ? item.payload : {};
      const isSameEntity = item.kind.includes("transaction") ? "transaction" === entity :
        ["upsert_category", "archive_category", "update_category_limit", "delete_category"].includes(item.kind) && entity === "category";
      const isUpdate = item.kind === "update_transaction" || item.kind === "upsert_category" ||
        item.kind === "archive_category" || item.kind === "update_category_limit";
      return item.id === mutationId || (recordId !== null && isSameEntity && isUpdate && payload.id === recordId);
    });
    const staleIntentIdSet = new Set(staleIntentIds.map((item) => item.id));
    for (const item of staleIntentIds) {
      if (item.id === mutationId) continue;
      await recordBudgetMutationTerminalFailure(
        userId,
        item.id,
        "This budget record was removed on another device. The stale local change was cleared.",
      );
    }
    for (const item of staleIntentIds) await updateOutboxMutation(userId, item.id, { terminalOutcome: "not_found" });
    const markedQueue = await readBudgetQueue(userId);
    invalidateBudgetHistoryGeneration(userId);
    await updateBudgetState(userId, (current) => {
      const payloadIds = new Set(markedQueue.items.map((item) => {
        const payload = item.payload && typeof item.payload === "object" ? item.payload : {};
        return String(payload.id ?? payload.record_id ?? "");
      }).filter(Boolean));
      const projected = replayWithStagedRollback(current, markedQueue, payloadIds, true);
      return {
        ...projected,
        persistenceRevision: (current.persistenceRevision ?? 0) + 1,
        historyStage: null,
        historyCoverage: { ...(current.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
      };
    }, { skipEmit: true });
    await Promise.all([...staleIntentIdSet].map((id) => removeOutboxMutation(userId, id)));
    emitBudgetChanged(userId);
  });
}

export async function updateQueuedMutation(
  userId: string,
  id: string,
  patch: Partial<
    Pick<BudgetMutation, "retryCount" | "lastAttemptAt" | "lastError">
  >
): Promise<void> {
  await migrateLegacyBudgetQueue(userId);
  await updateOutboxMutation(userId, id, patch);
  emitBudgetChanged(userId);
}

/** Persist a one-time payload upgrade while keeping the same queued mutation ID. */
export async function updateQueuedMutationPayload(
  userId: string,
  id: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await migrateLegacyBudgetQueue(userId);
  await updateOutboxMutation(userId, id, { payload });
  emitBudgetChanged(userId);
}

export async function removeQueuedMutation(
  userId: string,
  id: string
): Promise<void> {
  await withBudgetHistoryOperationLock(userId, async () => {
    await invalidateStagedHistory(userId);
    await migrateLegacyBudgetQueue(userId);
    await removeOutboxMutation(userId, id);
    emitBudgetChanged(userId);
  });
}

async function invalidateStagedHistory(
  userId: string,
  additionalItems: readonly BudgetMutation[] = [],
): Promise<void> {
  invalidateBudgetHistoryGeneration(userId);
  const queue = await loadBudgetQueueWithinHistoryOperation(userId);
  const payloadId = (item: BudgetMutation) => {
    const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
    return String(payload.id ?? payload.record_id ?? "");
  };
  const preserveIds = new Set([...queue.items, ...additionalItems].map(payloadId).filter(Boolean));
  await updateBudgetState(userId, (state) => {
    const restored = restoreStagedBudgetHistoryProjection(state, preserveIds);
    return {
      ...restored,
      historyStage: null,
      historyCoverage: { ...(state.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
    };
  }, { skipEmit: true });
}

/** Remove several queued mutations (e.g. after rolling back a failed optimistic write). */
export async function removeQueuedMutationsByIds(
  userId: string,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  await withBudgetHistoryOperationLock(userId, async () => {
    await invalidateStagedHistory(userId);
    await migrateLegacyBudgetQueue(userId);
    await Promise.all(ids.map((id) => removeOutboxMutation(userId, id)));
    emitBudgetChanged(userId);
  });
}

export async function clearBudgetLocal(userId: string): Promise<BudgetState> {
  const cleared = await withBudgetHistoryOperationLock(userId, async () => {
    invalidateBudgetHistoryGeneration(userId);
    await migrateLegacyBudgetQueue(userId);
    await removeOutboxDomain(userId, BUDGET_OUTBOX_DOMAIN);
    const state = await withBudgetStateLock(userId, async () => {
      const current = await loadBudgetState(userId);
      const empty: BudgetState = {
        ...createEmptyBudgetState(userId),
        persistenceRevision: (current.persistenceRevision ?? 0) + 1,
      };
      await AsyncStorage.setItem(stateKey(userId), JSON.stringify(empty));
      await AsyncStorage.removeItem(queueKey(userId));
      await AsyncStorage.removeItem(batchDraftKey(userId));
      await AsyncStorage.removeItem(terminalFailureKey(userId));
      return empty;
    });
    emitBudgetChanged(userId);
    return state;
  });
  return cleared;
}
