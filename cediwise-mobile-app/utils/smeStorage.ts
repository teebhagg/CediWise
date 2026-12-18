/**
 * AsyncStorage layer for SME Ledger state + mutation queue.
 * Follows the same pattern as budgetStorage.ts.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeviceEventEmitter } from "react-native";
import type {
  DraftSMETransaction,
  PaymentMethod,
  SMEState,
  TransactionType,
} from "../types/sme";
import type { BudgetMutation, BudgetQueue } from "../types/budget";
import { calculateVAT } from "./vatEngine";
import { quarantineCorruptValue } from "./quarantine";

const SME_STATE_KEY_PREFIX = "@cediwise_sme_state:";
const SME_QUEUE_KEY_PREFIX = "@cediwise_sme_queue:";
const smeQueueWriteTails = new Map<string, Promise<unknown>>();
const smeStateWriteTails = new Map<string, Promise<unknown>>();
const smeStateRevisions = new Map<string, number>();
const smeQueueRevisions = new Map<string, number>();

export const SME_CHANGED_EVENT = "cediwise_sme_changed";

function emitSMEChanged(userId: string) {
  try {
    DeviceEventEmitter.emit(SME_CHANGED_EVENT, { userId });
  } catch {
    // ignore
  }
}

function stateKey(userId: string) {
  return `${SME_STATE_KEY_PREFIX}${userId}`;
}

function queueKey(userId: string) {
  return `${SME_QUEUE_KEY_PREFIX}${userId}`;
}

function withSMEQueueWriteLock<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = smeQueueWriteTails.get(userId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(action);
  smeQueueWriteTails.set(userId, run);
  return run.finally(() => {
    if (smeQueueWriteTails.get(userId) === run) {
      smeQueueWriteTails.delete(userId);
    }
  });
}

function withSMEStateWriteLock<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = smeStateWriteTails.get(userId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(action);
  smeStateWriteTails.set(userId, run);
  return run.finally(() => {
    if (smeStateWriteTails.get(userId) === run) smeStateWriteTails.delete(userId);
  });
}

const PAYMENT_METHOD_VALUES: readonly PaymentMethod[] = [
  "cash",
  "momo",
  "bank",
  "card",
  "cheque",
  "other",
];

function isPaymentMethod(v: unknown): v is PaymentMethod {
  return typeof v === "string" && PAYMENT_METHOD_VALUES.includes(v as PaymentMethod);
}

function normalizeLastUsedType(v: unknown): TransactionType | null {
  return v === "income" || v === "expense" ? v : null;
}

function parseFiniteNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = parseFloat(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/** Defensive restore of batch drafts from persisted JSON. */
export function normalizeDraftBatchTransactions(raw: unknown): DraftSMETransaction[] {
  if (!Array.isArray(raw)) return [];
  const out: DraftSMETransaction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const tempId =
      typeof o.tempId === "string" && o.tempId.length > 0 ? o.tempId : makeQueueId();
    const type = o.type === "income" || o.type === "expense" ? o.type : null;
    if (!type) continue;
    const amount = parseFiniteNumber(o.amount);
    if (amount === null || amount < 0) continue;
    const description = typeof o.description === "string" ? o.description : "";
    const category = typeof o.category === "string" ? o.category : "";
    const transactionDate =
      typeof o.transactionDate === "string" && o.transactionDate.length > 0
        ? o.transactionDate
        : new Date().toISOString().split("T")[0];
    const paymentMethod = isPaymentMethod(o.paymentMethod) ? o.paymentMethod : null;
    const vatApplicable = Boolean(o.vatApplicable);
    let vatAmount = parseFiniteNumber(o.vatAmount);
    if (vatAmount === null) {
      vatAmount = calculateVAT(amount, vatApplicable);
    }
    const notes =
      o.notes === null || o.notes === undefined
        ? null
        : typeof o.notes === "string"
          ? o.notes
          : null;
    out.push({
      tempId,
      type,
      amount,
      description,
      category,
      transactionDate,
      paymentMethod,
      vatApplicable,
      vatAmount,
      notes,
    });
  }
  return out;
}

// ─── State ──────────────────────────────────────────

export function createEmptySMEState(userId: string): SMEState {
  return {
    version: 1,
    userId,
    profile: null,
    transactions: [],
    categories: [],
    draftBatchTransactions: [],
    lastUsedType: null,
    lastUsedCategory: null,
    lastUsedPaymentMethod: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function loadSMEState(userId: string): Promise<SMEState> {
  const raw = await AsyncStorage.getItem(stateKey(userId));
  if (!raw) return createEmptySMEState(userId);
  try {
    const parsed = JSON.parse(raw) as Partial<SMEState>;
    if (parsed?.userId !== userId || parsed?.version !== 1) {
      throw new Error("Invalid saved SME state");
    }
    return {
      version: 1,
      userId,
      profile: parsed.profile ?? null,
      transactions: parsed.transactions ?? [],
      categories: parsed.categories ?? [],
      draftBatchTransactions: normalizeDraftBatchTransactions(parsed.draftBatchTransactions),
      lastUsedType: normalizeLastUsedType(parsed.lastUsedType),
      lastUsedCategory:
        typeof parsed.lastUsedCategory === "string" && parsed.lastUsedCategory.length > 0
          ? parsed.lastUsedCategory
          : null,
      lastUsedPaymentMethod: isPaymentMethod(parsed.lastUsedPaymentMethod)
        ? parsed.lastUsedPaymentMethod
        : null,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    await quarantineCorruptValue(userId, stateKey(userId), raw);
    return createEmptySMEState(userId);
  }
}

/** Read the stored draft count strictly so sign-out cannot hide drafts behind a corrupt cache. */
export async function countStoredSMEDraftsForSignOut(userId: string): Promise<number> {
  const raw = await AsyncStorage.getItem(stateKey(userId));
  if (!raw) return 0;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Could not verify saved SME drafts.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Could not verify saved SME drafts.");
  }
  const state = parsed as Partial<SMEState>;
  if (state.userId !== userId || state.version !== 1) {
    throw new Error("Could not verify saved SME drafts.");
  }
  if (state.draftBatchTransactions === undefined) return 0;
  if (!Array.isArray(state.draftBatchTransactions)) {
    throw new Error("Could not verify saved SME drafts.");
  }
  // Count every stored entry, including entries the normal restore path cannot decode.
  return state.draftBatchTransactions.length;
}

/** Serialize a cache update against other account-scoped state mutations. */
export async function updateSMEState(
  userId: string,
  update: (current: SMEState) => SMEState,
  afterPersist?: (saved: SMEState) => void | Promise<void>,
): Promise<SMEState> {
  return withSMEStateWriteLock(userId, async () => {
    const current = await loadSMEState(userId);
    const state: SMEState = { ...update(current), userId, version: 1 as const, updatedAt: new Date().toISOString() };
    await AsyncStorage.setItem(stateKey(userId), JSON.stringify(state));
    smeStateRevisions.set(userId, (smeStateRevisions.get(userId) ?? 0) + 1);
    await afterPersist?.(state);
    emitSMEChanged(userId);
    return state;
  });
}

export function getSMEStateRevision(userId: string): number {
  return smeStateRevisions.get(userId) ?? 0;
}

/** Commit a remote snapshot only if no local state/queue change raced its fetch. */
export async function updateSMEStateIfQueueEmpty(
  userId: string,
  expectedRevision: number,
  expectedQueueRevision: number,
  isCurrentAccount: () => boolean,
  update: (current: SMEState) => SMEState,
): Promise<boolean> {
  return withSMEQueueWriteLock(userId, async () =>
    withSMEStateWriteLock(userId, async () => {
      if (!isCurrentAccount()) return false;
      const queue = await loadSMEQueue(userId);
      if (
        queue.items.length > 0 ||
        (smeQueueRevisions.get(userId) ?? 0) !== expectedQueueRevision ||
        !isCurrentAccount()
      ) return false;
      const current = await loadSMEState(userId);
      if (
        (smeStateRevisions.get(userId) ?? 0) !== expectedRevision ||
        !isCurrentAccount()
      ) return false;
      const state: SMEState = {
        ...update(current),
        userId,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      await AsyncStorage.setItem(stateKey(userId), JSON.stringify(state));
      smeStateRevisions.set(userId, expectedRevision + 1);
      emitSMEChanged(userId);
      return true;
    }),
  );
}

export async function updateSMEProfileIfMissing(
  userId: string,
  expectedRevision: number,
  isCurrentAccount: () => boolean,
  profile: SMEState["profile"],
): Promise<boolean> {
  if (!profile) return false;
  return withSMEQueueWriteLock(userId, async () =>
    withSMEStateWriteLock(userId, async () => {
      const current = await loadSMEState(userId);
      if (
        current.profile ||
        (smeStateRevisions.get(userId) ?? 0) !== expectedRevision ||
        !isCurrentAccount()
      ) return false;
      const state: SMEState = {
        ...current,
        profile,
        userId,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      await AsyncStorage.setItem(stateKey(userId), JSON.stringify(state));
      smeStateRevisions.set(userId, expectedRevision + 1);
      emitSMEChanged(userId);
      return true;
    }),
  );
}

export async function clearSMEState(userId: string): Promise<void> {
  await withSMEQueueWriteLock(userId, async () => {
    await withSMEStateWriteLock(userId, async () => {
      await AsyncStorage.multiRemove([stateKey(userId), queueKey(userId)]);
      smeStateRevisions.set(userId, (smeStateRevisions.get(userId) ?? 0) + 1);
      smeQueueRevisions.set(userId, (smeQueueRevisions.get(userId) ?? 0) + 1);
      emitSMEChanged(userId);
    });
  });
}

// ─── Queue (reuses BudgetMutation / BudgetQueue types) ─────────────

export function createEmptySMEQueue(userId: string): BudgetQueue {
  return {
    version: 1,
    userId,
    items: [],
    updatedAt: new Date().toISOString(),
  };
}

export async function loadSMEQueue(userId: string): Promise<BudgetQueue> {
  const raw = await AsyncStorage.getItem(queueKey(userId));
  if (!raw) return createEmptySMEQueue(userId);
  try {
    const parsed = JSON.parse(raw) as BudgetQueue;
    if (parsed?.userId !== userId || parsed?.version !== 1 || !Array.isArray(parsed.items)) {
      throw new Error("Invalid saved SME queue");
    }
    return parsed;
  } catch {
    await quarantineCorruptValue(userId, queueKey(userId), raw);
    return createEmptySMEQueue(userId);
  }
}

async function saveSMEQueueUnderLock(next: BudgetQueue): Promise<void> {
  const queue: BudgetQueue = { ...next, updatedAt: new Date().toISOString() };
  await AsyncStorage.setItem(queueKey(queue.userId), JSON.stringify(queue));
  smeQueueRevisions.set(queue.userId, (smeQueueRevisions.get(queue.userId) ?? 0) + 1);
}

export function getSMEQueueRevision(userId: string): number {
  return smeQueueRevisions.get(userId) ?? 0;
}

export async function saveSMEQueue(next: BudgetQueue): Promise<void> {
  await withSMEQueueWriteLock(next.userId, () => saveSMEQueueUnderLock(next));
}

export async function enqueueSMEMutation(
  userId: string,
  mutation: Omit<BudgetMutation, "retryCount">
): Promise<BudgetMutation> {
  if (mutation.userId !== userId || mutation.payload.user_id !== userId) {
    throw new Error("SME mutation user does not match its account queue.");
  }
  return withSMEQueueWriteLock(userId, async () => {
    const queue = await loadSMEQueue(userId);
    const item: BudgetMutation = {
      ...mutation,
      retryCount: 0,
    };
    queue.items.push(item);
    await saveSMEQueueUnderLock(queue);
    return item;
  });
}

export async function removeSMEQueuedMutation(
  userId: string,
  mutationId: string
): Promise<void> {
  await removeSMEQueuedMutations(userId, [mutationId]);
}

export async function removeSMEQueuedMutations(
  userId: string,
  mutationIds: string[],
): Promise<void> {
  if (mutationIds.length === 0) return;
  const ids = new Set(mutationIds);
  await withSMEQueueWriteLock(userId, async () => {
    const queue = await loadSMEQueue(userId);
    queue.items = queue.items.filter((mutation) => !ids.has(mutation.id));
    await saveSMEQueueUnderLock(queue);
  });
}

export async function updateSMEQueuedMutation(
  userId: string,
  mutationId: string,
  patch: Partial<BudgetMutation>
): Promise<void> {
  await withSMEQueueWriteLock(userId, async () => {
    const queue = await loadSMEQueue(userId);
    const idx = queue.items.findIndex((m) => m.id === mutationId);
    if (idx !== -1) {
      queue.items[idx] = { ...queue.items[idx], ...patch };
      await saveSMEQueueUnderLock(queue);
    }
  });
}

export function makeQueueId(): string {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
