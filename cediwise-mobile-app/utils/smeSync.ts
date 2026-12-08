/**
 * SME Ledger Sync Engine
 * Maps SME mutation kinds to Supabase calls.
 * Reuses BudgetMutation / BudgetQueue types from the existing queue system.
 */

import type { BudgetMutation, BudgetMutationKind } from "../types/budget";
import {
  flushOutbox,
  type OutboxMutation,
  type OutboxPolicy,
} from "./offlineOutbox";
import {
  loadSMEQueue,
  removeSMEQueuedMutations,
  removeSMEQueuedMutation,
  updateSMEQueuedMutation,
  updateSMEState,
  getSMEStateRevision,
  getSMEQueueRevision,
  updateSMEStateIfQueueEmpty,
  updateSMEProfileIfMissing,
} from "./smeStorage";
import { supabase } from "./supabase";
import { isUuid, uuidv4 } from "./uuid";
import { buildCursorFilter, fetchAllCursorPages } from "./cursorPagination";
import type { SMETransaction } from "@/types/sme";
import { calculateVAT } from "@/utils/vatEngine";

type AttemptResult =
  | { ok: true; revision?: number; appliedRevision?: number; noOp?: boolean; transaction?: SMETransaction }
  | { ok: false; error: string; cancelled?: boolean; unavailable?: boolean; terminal?: boolean };
type FlushResult = {
  okCount: number;
  failCount: number;
  cancelled?: boolean;
  error?: string;
};
type AccountCheck =
  | { status: "current" }
  | { status: "changed" }
  | { status: "unavailable"; error: string };
const SME_ACCOUNT_CHANGED_ERROR = "SME sync paused because the active account changed.";
let smeAuthGeneration = 0;
let observedAuthUserId: string | null | undefined;

supabase?.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    smeAuthGeneration += 1;
    observedAuthUserId = null;
  } else if (
    event === "INITIAL_SESSION" ||
    event === "SIGNED_IN" ||
    event === "TOKEN_REFRESHED"
  ) {
    const nextUserId = session?.user.id ?? null;
    if (observedAuthUserId !== undefined && observedAuthUserId !== nextUserId) {
      smeAuthGeneration += 1;
    }
    observedAuthUserId = nextUserId;
  }
});

function accountChangedResult(): AttemptResult {
  return { ok: false, error: SME_ACCOUNT_CHANGED_ERROR, cancelled: true };
}

const smeMutationTailsByUser = new Map<string, Promise<unknown>>();

function withSMEMutationLock<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = smeMutationTailsByUser.get(userId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(action);
  smeMutationTailsByUser.set(userId, run);
  return run.finally(() => {
    if (smeMutationTailsByUser.get(userId) === run) {
      smeMutationTailsByUser.delete(userId);
    }
  });
}

async function checkSMEAccount(
  userId: string,
  expectedGeneration: number,
): Promise<AccountCheck> {
  if (expectedGeneration !== smeAuthGeneration) return { status: "changed" };
  if (!supabase) {
    return { status: "unavailable", error: "Supabase not configured." };
  }
  try {
    const { data, error } = await supabase.auth.getSession();
    if (expectedGeneration !== smeAuthGeneration) return { status: "changed" };
    if (error) return { status: "unavailable", error: error.message };
    if (data.session?.user.id !== userId) return { status: "changed" };
    observedAuthUserId = userId;
    return { status: "current" };
  } catch (error) {
    return { status: "unavailable", error: errorMessage(error) };
  }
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

async function sendSMEMutationToSupabase(
  kind: BudgetMutationKind,
  payload: Record<string, unknown>
): Promise<AttemptResult> {
  try {
    if (!supabase) return { ok: false, error: "Supabase not configured" };

    // ─── SME Profile ──────────────────────────────
    if (kind === "sme_upsert_profile") {
      if (!isUuid(payload.user_id)) {
        return { ok: false, error: "Invalid user_id for SME profile." };
      }
      const { error } = await supabase
        .from("sme_profiles")
        .upsert(payload, { onConflict: "user_id" });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    // ─── SME Category ─────────────────────────────
    if (kind === "sme_upsert_category") {
      if ("id" in payload && !isUuid(payload.id)) {
        return { ok: false, error: "Invalid SME category id." };
      }
      const { error } = await supabase
        .from("sme_categories")
        .upsert(payload, { onConflict: "user_id,name,type" });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    if (kind === "sme_delete_category") {
      const id = payload.id;
      const userId = payload.user_id;
      if (!isUuid(id) || !isUuid(userId)) {
        return { ok: false, error: "Invalid SME category id for delete." };
      }
      const { error } = await supabase
        .from("sme_categories")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    // ─── SME Transaction ──────────────────────────
    if (kind === "sme_insert_transaction") {
      if (!isUuid(payload.id)) {
        return { ok: false, error: "Invalid SME transaction id." };
      }
      return typeof payload.user_id === "string"
        ? applySMETransactionMutation(payload.user_id, payload, "created")
        : { ok: false, error: "Invalid user_id for SME transaction." };
    }

    if (kind === "sme_update_transaction") {
      const id = payload.id;
      const userId = payload.user_id;
      if (!isUuid(id) || !isUuid(userId)) {
        return { ok: false, error: "Invalid SME transaction id for update." };
      }
      return applySMETransactionMutation(userId, payload, "corrected");
    }

    if (kind === "sme_delete_transaction") {
      const id = payload.id;
      const userId = payload.user_id;
      if (!isUuid(id) || !isUuid(userId)) {
        return { ok: false, error: "Invalid SME transaction id for delete." };
      }
      return applySMETransactionMutation(userId, payload, "deleted");
    }

    return { ok: false, error: `Unsupported SME mutation kind: ${kind}` };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

async function applySMETransactionMutation(
  userId: string,
  payload: Record<string, unknown>,
  action: "created" | "corrected" | "deleted",
): Promise<AttemptResult> {
  if (!supabase) return { ok: false, error: "Supabase not configured." };
  const transactionId = payload.id;
  const operationId = payload.operation_id;
  if (!isUuid(transactionId) || !isUuid(operationId)) {
    return { ok: false, error: "Invalid SME transaction mutation identity." };
  }

  const { data, error } = await supabase.rpc("sme_apply_transaction_mutation", {
    p_user_id: userId,
    p_transaction_id: transactionId,
    p_mutation_id: operationId,
    p_action: action,
    p_expected_revision: action === "created" ? null : Number(payload.expected_revision),
    p_transaction: action === "deleted" ? null : action === "corrected" && payload.patch && typeof payload.patch === "object" ? payload.patch : payload,
    p_reason: typeof payload.audit_reason === "string" ? payload.audit_reason : null,
  });
  if (error) return { ok: false, error: error.message };

  const result = data as {
    status?: string;
    revision?: number;
    applied_revision?: number;
    transaction?: Record<string, unknown> | null;
  } | null;
  if (!result || typeof result.status !== "string") {
    return { ok: false, error: "SME transaction mutation returned an invalid result." };
  }
  if (["applied", "no_op", "deleted"].includes(result.status)) {
    return {
      ok: true,
      revision: Number.isInteger(result.revision) ? result.revision : undefined,
      appliedRevision: Number.isInteger(result.applied_revision) ? result.applied_revision : undefined,
      noOp: result.status === "no_op",
      transaction: result.transaction && typeof result.transaction === "object"
        ? mapSMETransactionRow(result.transaction)
        : undefined,
    };
  }
  if (["conflict", "not_found", "already_deleted"].includes(result.status)) {
    return {
      ok: false,
      terminal: true,
      error: result.status === "conflict"
        ? "This transaction changed on another device. Refresh it before retrying the correction."
        : "This transaction is no longer available. Refresh the ledger before retrying.",
    };
  }
  return { ok: false, error: `Unexpected SME mutation result: ${result.status}` };
}

const hasOwn = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);

export function applySMETransactionPatch(transaction: SMETransaction, patch: Record<string, unknown>): SMETransaction {
  const next = {
    ...transaction,
    ...(hasOwn(patch, "type") ? { type: patch.type as SMETransaction["type"] } : {}),
    ...(hasOwn(patch, "amount") ? { amount: Number(patch.amount) } : {}),
    ...(hasOwn(patch, "description") ? { description: String(patch.description) } : {}),
    ...(hasOwn(patch, "category") ? { category: String(patch.category) } : {}),
    ...(hasOwn(patch, "transaction_date") ? { transactionDate: String(patch.transaction_date) } : {}),
    ...(hasOwn(patch, "payment_method") ? { paymentMethod: patch.payment_method as SMETransaction["paymentMethod"] } : {}),
    ...(hasOwn(patch, "vat_applicable") ? { vatApplicable: Boolean(patch.vat_applicable) } : {}),
    ...(hasOwn(patch, "notes") ? { notes: patch.notes as string | null } : {}),
  };
  const taxInputsChanged = hasOwn(patch, "amount") || hasOwn(patch, "vat_applicable");
  return {
    ...next,
    vatAmount: taxInputsChanged
      ? calculateVAT(next.amount, next.vatApplicable)
      : hasOwn(patch, "vat_amount") ? Number(patch.vat_amount) : transaction.vatAmount,
  };
}

async function persistTransactionAcknowledgement(
  userId: string,
  transactionId: string,
  canonical: SMETransaction | undefined,
  revision: number,
  currentMutationId: string,
) {
  const queue = (await loadSMEQueue(userId)).items as SMEOutboxMutation[];
  const currentIndex = queue.findIndex((item) => item.id === currentMutationId);
  const laterForRow = queue.slice(currentIndex + 1).filter((item) =>
    item.kind.endsWith("transaction") && item.payload.id === transactionId,
  );
  for (const later of laterForRow) {
    if (later.kind === "sme_update_transaction" && (!later.payload.patch || typeof later.payload.patch !== "object")) {
      await updateSMEQueuedMutation(userId, later.id, {
        terminalOutcome: "conflict",
        lastError: "This saved correction predates field-level conflict recovery. Use the saved version, then re-enter the correction.",
      });
    }
  }
  let resolvedRow: SMETransaction | undefined;
  const { useSMELedgerStore } = await import("@/stores/smeLedgerStore");
  await updateSMEState(userId, (state) => {
    let row = canonical ?? state.transactions.find((transaction) => transaction.id === transactionId);
    if (row) row = { ...row, revision };
    for (const later of laterForRow) {
      if (later.kind === "sme_delete_transaction") {
        row = undefined;
      } else if (later.kind === "sme_update_transaction" && later.payload.patch && typeof later.payload.patch === "object" && row) {
        row = applySMETransactionPatch(row, later.payload.patch as Record<string, unknown>);
      }
    }
    resolvedRow = row;
    return {
      ...state,
      transactions: row
        ? state.transactions.some((transaction) => transaction.id === transactionId)
          ? state.transactions.map((transaction) => transaction.id === transactionId ? row! : transaction)
          : [row, ...state.transactions]
        : state.transactions.filter((transaction) => transaction.id !== transactionId),
    };
  }, () => {
    const live = useSMELedgerStore.getState();
    if (live.userId === userId) {
      useSMELedgerStore.setState({
        transactions: resolvedRow
          ? live.transactions.some((transaction) => transaction.id === transactionId)
            ? live.transactions.map((transaction) => transaction.id === transactionId ? resolvedRow! : transaction)
            : [resolvedRow, ...live.transactions]
          : live.transactions.filter((transaction) => transaction.id !== transactionId),
      });
    }
  });
}

export async function attemptSMEMutation(
  kind: BudgetMutationKind,
  payload: Record<string, unknown>
): Promise<AttemptResult> {
  const userId = payload.user_id;
  if (typeof userId !== "string" || !isUuid(userId)) {
    return { ok: false, error: "Invalid user_id for SME mutation." };
  }

  const expectedGeneration = smeAuthGeneration;
  return withSMEMutationLock(userId, async () => {
    const account = await checkSMEAccount(userId, expectedGeneration);
    if (account.status === "changed") {
      return accountChangedResult();
    }
    if (account.status === "unavailable") {
      return { ok: false, error: account.error, unavailable: true };
    }
    return sendSMEMutationToSupabase(kind, payload);
  });
}

const SME_MUTATION_DEPENDENCY_ORDER: Record<string, number> = {
  sme_upsert_profile: 0,
  sme_upsert_category: 1,
  sme_insert_transaction: 2,
  sme_update_transaction: 3,
  sme_delete_transaction: 4,
  sme_delete_category: 5,
};

type SMEOutboxMutation = BudgetMutation & OutboxMutation;

function mapSMETransactionRow(row: any): SMETransaction {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    amount: Number(row.amount),
    description: row.description,
    category: row.category,
    transactionDate: row.transaction_date,
    paymentMethod: row.payment_method,
    vatApplicable: row.vat_applicable,
    vatAmount: Number(row.vat_amount),
    auditReason: row.audit_reason ?? null,
    revision: Number(row.revision ?? 1),
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const smeOutboxPolicy: OutboxPolicy<SMEOutboxMutation> = {
  loadQueue: async (userId) => {
    const queue = (await loadSMEQueue(userId)).items as SMEOutboxMutation[];
    const firstForTransaction = new Set<string>();
    return {
      items: queue.filter((mutation) => {
        if (!mutation.kind.endsWith("transaction")) return true;
        const id = typeof mutation.payload.id === "string" ? mutation.payload.id : null;
        if (!id) return true;
        if (firstForTransaction.has(id)) return false;
        firstForTransaction.add(id);
        return !mutation.terminalOutcome;
      }),
    };
  },
  updateQueuedMutation: updateSMEQueuedMutation,
  removeQueuedMutation: removeSMEQueuedMutation,
  attemptMutation: (userId, mutation) => attemptSMEOutboxMutation(userId, mutation),
  onTerminalFailure: async (userId, mutation, error) => {
    const terminalOutcome = error.includes("changed on another device") ? "conflict" : "not_found";
    await updateSMEQueuedMutation(userId, mutation.id, {
      terminalOutcome,
      lastError: error,
    });
  },
  getCurrentUserId: async () => {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.auth.getSession();
      return error ? null : data.session?.user.id ?? null;
    } catch {
      return null;
    }
  },
  dependencyOrder: SME_MUTATION_DEPENDENCY_ORDER,
};

async function attemptSMEOutboxMutation(
  userId: string,
  mutation: SMEOutboxMutation,
  expectedGeneration = smeAuthGeneration,
): Promise<AttemptResult> {
  if (mutation.payload.user_id !== mutation.userId) {
    return { ok: false, error: "SME mutation user does not match its account queue." };
  }
  if (expectedGeneration !== smeAuthGeneration) {
    return accountChangedResult();
  }
  const latestQueue = (await loadSMEQueue(mutation.userId)).items as SMEOutboxMutation[];
  const latestMutation = latestQueue.find((item) => item.id === mutation.id);
  if (!latestMutation || latestMutation.terminalOutcome) {
    return { ok: false, error: latestMutation?.lastError ?? "This queued transaction change is no longer available." };
  }
  let payload = latestMutation.payload;
  if (mutation.kind === "sme_update_transaction" && (!payload.patch || typeof payload.patch !== "object")) {
    return {
      ok: false,
      terminal: true,
      error: "This transaction changed on another device or was edited by an older app. The correction cannot be safely replayed; use the saved version, then re-enter it.",
    };
  }
  if (!("id" in payload) && mutation.kind === "sme_insert_transaction") {
    payload = { ...payload, id: uuidv4() };
  }
  if (["sme_insert_transaction", "sme_update_transaction", "sme_delete_transaction"].includes(mutation.kind)) {
    payload = {
      ...payload,
      operation_id: isUuid(payload.operation_id) ? payload.operation_id : uuidv4(),
      ...(mutation.kind === "sme_insert_transaction" || payload.expected_revision !== undefined
        ? {}
        : { expected_revision: 1 }),
    };
    await updateSMEQueuedMutation(mutation.userId, mutation.id, { payload });
  }
  const currentAccount = await checkSMEAccount(userId, expectedGeneration);
  if (currentAccount.status !== "current") {
    return currentAccount.status === "changed"
      ? accountChangedResult()
      : { ok: false, error: currentAccount.error };
  }
  if (expectedGeneration !== smeAuthGeneration) {
    return accountChangedResult();
  }
  const result = await sendSMEMutationToSupabase(mutation.kind, payload);
  if (result.ok && result.revision !== undefined && mutation.kind !== "sme_delete_transaction") {
    await persistTransactionAcknowledgement(
      mutation.userId,
      String(payload.id),
      result.transaction,
      result.revision,
      mutation.id,
    );
  }
  if (result.ok && result.revision !== undefined && mutation.kind.endsWith("transaction")) {
    const queued = (await loadSMEQueue(mutation.userId)).items as SMEOutboxMutation[];
    const currentIndex = queued.findIndex((item) => item.id === mutation.id);
    const next = queued.slice(currentIndex + 1).find((item) =>
      item.kind.endsWith("transaction") && item.payload.id === payload.id,
    );
    if (next && next.kind !== "sme_insert_transaction") {
      await updateSMEQueuedMutation(mutation.userId, next.id, {
        payload: { ...next.payload, expected_revision: result.appliedRevision ?? result.revision },
      });
    }
  }
  return result;
}

export async function trySyncSMEMutation(
  userId: string,
  mutation: BudgetMutation,
): Promise<AttemptResult> {
  if (mutation.userId !== userId || mutation.payload.user_id !== userId) {
    return { ok: false, error: "SME mutation user does not match its account queue." };
  }
  const generation = smeAuthGeneration;
  let lastResult: FlushResult = { okCount: 0, failCount: 0 };
  for (let round = 0; round < 80; round += 1) {
    const queueItems = (await loadSMEQueue(userId)).items;
    const selectedIndex = queueItems.findIndex((item) => item.id === mutation.id);
    const pending = selectedIndex >= 0 ? queueItems[selectedIndex] : undefined;
    if (!pending) return { ok: true };
    if (pending.terminalOutcome) return { ok: false, error: pending.lastError ?? "This transaction change needs review." };
    const blocking = queueItems.slice(0, selectedIndex).find((item) =>
      item.kind.endsWith("transaction") && item.payload.id === mutation.payload.id && item.terminalOutcome,
    );
    if (blocking) return { ok: false, error: blocking.lastError ?? "An earlier transaction change needs review first." };
    lastResult = await flushSMEQueueAtGeneration(userId, 1, generation, [mutation.id]);
    if (lastResult.cancelled) return accountChangedResult();
    if (lastResult.failCount > 0) {
      const after = (await loadSMEQueue(userId)).items;
      const failed = after.find((item) => item.kind.endsWith("transaction") && item.payload.id === mutation.payload.id && item.lastError);
      return { ok: false, error: failed?.lastError ?? lastResult.error ?? "Could not sync yet." };
    }
  }
  return { ok: false, error: lastResult.error ?? "Transaction changes are still waiting to sync." };
}

async function flushSMEQueueWithOutbox(
  userId: string,
  limit: number,
  expectedGeneration: number,
  selectedMutationIds?: string[],
): Promise<FlushResult> {
  const queue = await loadSMEQueue(userId);
  const account = await checkSMEAccount(userId, expectedGeneration);
  if (account.status === "changed") {
    return { okCount: 0, failCount: 0, cancelled: true };
  }
  if (account.status === "unavailable") {
    return {
      okCount: 0,
      failCount: queue.items.length > 0 || account.error ? 1 : 0,
      error: account.error,
    };
  }
  const selectedIds = selectedMutationIds ? new Set(selectedMutationIds) : null;
  const policy: OutboxPolicy<SMEOutboxMutation> = {
    ...smeOutboxPolicy,
    attemptMutation: (accountId, mutation) => withSMEMutationLock(
      accountId,
      () => attemptSMEOutboxMutation(accountId, mutation, expectedGeneration),
    ),
    getCurrentUserId: async () => {
      if (expectedGeneration !== smeAuthGeneration) return null;
      return smeOutboxPolicy.getCurrentUserId();
    },
    loadQueue: async (accountId) => {
      const eligible = await smeOutboxPolicy.loadQueue(accountId);
      if (!selectedIds) return eligible;
      const queueItems = (await loadSMEQueue(accountId)).items as SMEOutboxMutation[];
      const targetIndexes = [...selectedIds]
        .map((id) => queueItems.findIndex((item) => item.id === id))
        .filter((index) => index >= 0);
      const allowed = new Set<string>(selectedIds);
      for (const targetIndex of targetIndexes) {
        const target = queueItems[targetIndex];
        if (!target) continue;
        for (const earlier of queueItems.slice(0, targetIndex)) {
          const sameTransaction = target.kind.endsWith("transaction") &&
            earlier.kind.endsWith("transaction") && earlier.payload.id === target.payload.id;
          const prerequisite = earlier.kind === "sme_upsert_profile" || earlier.kind === "sme_upsert_category";
          if (sameTransaction || prerequisite) allowed.add(earlier.id);
        }
      }
      return { items: eligible.items.filter((item) => allowed.has(item.id)) };
    },
  };
  const result = await flushOutbox(userId, policy, limit);
  return expectedGeneration !== smeAuthGeneration
    ? { ...result, cancelled: true }
    : result;
}

export async function flushSMEQueue(
  userId: string,
  limit = 25
): Promise<FlushResult> {
  const generation = smeAuthGeneration;
  let remaining = Math.max(0, Math.floor(limit));
  const total: FlushResult = { okCount: 0, failCount: 0 };
  for (let round = 0; round < FLUSH_UNTIL_MAX_ROUNDS && remaining > 0; round += 1) {
    const result = await flushSMEQueueAtGeneration(userId, remaining, generation);
    total.okCount += result.okCount;
    total.failCount += result.failCount;
    remaining -= result.okCount + result.failCount;
    if (result.cancelled || generation !== smeAuthGeneration) {
      return { ...total, cancelled: true };
    }
    if (result.failCount > 0 || result.okCount === 0) {
      total.error = result.error;
      break;
    }
  }
  return total;
}

export async function resolveSMETransactionConflict(
  userId: string,
  transactionId: string,
  resolution: "keep_local" | "use_server",
): Promise<{ ok: boolean; error?: string }> {
  if (!isUuid(userId) || !isUuid(transactionId) || !supabase) {
    return { ok: false, error: "Could not resolve this transaction conflict." };
  }
  const client = supabase;
  const expectedGeneration = smeAuthGeneration;
  const account = await checkSMEAccount(userId, expectedGeneration);
  if (account.status !== "current") {
    return { ok: false, error: account.status === "changed" ? SME_ACCOUNT_CHANGED_ERROR : account.error };
  }

  if (resolution === "keep_local") {
    const prepared = await withSMEMutationLock(userId, async () => {
      const pending = (await loadSMEQueue(userId)).items.filter((item) =>
        item.kind.endsWith("transaction") && item.payload.id === transactionId,
      );
      const conflict = pending.find((item) => item.terminalOutcome === "conflict" || item.terminalOutcome === "not_found");
      if (!conflict) return { ok: false as const, error: "This transaction has no pending correction conflict." };
      if (conflict.terminalOutcome !== "conflict") {
        return { ok: false as const, error: "The saved transaction is missing, so the local correction cannot be replayed." };
      }
      if (conflict.kind !== "sme_delete_transaction" &&
          (!conflict.payload.patch || typeof conflict.payload.patch !== "object")) {
        return { ok: false as const, error: "This older correction does not record which fields changed. Use the saved version, then re-enter the correction." };
      }
      const { data, error } = await client
        .from("sme_transactions")
        .select("revision")
        .eq("id", transactionId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) return { ok: false as const, error: error.message };
      if (!data) return { ok: false as const, error: "The transaction was removed. Choose the saved server version." };
      const stillCurrent = await checkSMEAccount(userId, expectedGeneration);
      if (stillCurrent.status !== "current") {
        return { ok: false as const, error: stillCurrent.status === "changed" ? SME_ACCOUNT_CHANGED_ERROR : stillCurrent.error };
      }
      await updateSMEQueuedMutation(userId, conflict.id, {
        payload: { ...conflict.payload, expected_revision: Number(data.revision ?? 1) },
        terminalOutcome: undefined,
        lastError: undefined,
      });
      return { ok: true as const, mutationId: conflict.id };
    });
    if (!prepared.ok) return prepared;
    const result = await flushSMEQueue(userId);
    const remaining = (await loadSMEQueue(userId)).items.find((item) => item.id === prepared.mutationId);
    if (remaining) return { ok: false, error: remaining.lastError ?? "Correction is still waiting to sync." };
    return result.failCount > 0
      ? { ok: false, error: result.error ?? "A later queued transaction change still needs review." }
      : { ok: true };
  }

  return withSMEMutationLock(userId, async () => {
    const pending = (await loadSMEQueue(userId)).items.filter((item) =>
      item.kind.endsWith("transaction") && item.payload.id === transactionId,
    );
    const conflict = pending.find((item) => item.terminalOutcome === "conflict" || item.terminalOutcome === "not_found");
    if (!conflict) return { ok: false, error: "This transaction has no pending correction conflict." };
    const { data: remoteRow, error: remoteError } = await client
      .from("sme_transactions")
      .select("*")
      .eq("id", transactionId)
      .eq("user_id", userId)
      .maybeSingle();
    if (remoteError) return { ok: false, error: remoteError.message };
    const afterRead = await checkSMEAccount(userId, expectedGeneration);
    if (afterRead.status !== "current") {
      return { ok: false, error: afterRead.status === "changed" ? SME_ACCOUNT_CHANGED_ERROR : afterRead.error };
    }
    const canonical = remoteRow ? mapSMETransactionRow(remoteRow) : undefined;
    const { useSMELedgerStore } = await import("@/stores/smeLedgerStore");
    let cacheApplied = true;
    await updateSMEState(userId, (state) => {
      if (smeAuthGeneration !== expectedGeneration) {
        cacheApplied = false;
        return state;
      }
      const transactions = canonical
        ? state.transactions.some((transaction) => transaction.id === transactionId)
          ? state.transactions.map((transaction) => transaction.id === transactionId ? canonical : transaction)
          : [canonical, ...state.transactions]
        : state.transactions.filter((transaction) => transaction.id !== transactionId);
      return { ...state, transactions };
    }, () => {
      const live = useSMELedgerStore.getState();
      if (cacheApplied && live.userId === userId && smeAuthGeneration === expectedGeneration) {
        useSMELedgerStore.setState({
          transactions: canonical
            ? live.transactions.some((transaction) => transaction.id === transactionId)
              ? live.transactions.map((transaction) => transaction.id === transactionId ? canonical : transaction)
              : [canonical, ...live.transactions]
            : live.transactions.filter((transaction) => transaction.id !== transactionId),
        });
      }
    });
    const stillCurrent = await checkSMEAccount(userId, expectedGeneration);
    if (!cacheApplied) return { ok: false, error: SME_ACCOUNT_CHANGED_ERROR };
    if (stillCurrent.status !== "current") {
      return { ok: false, error: stillCurrent.status === "changed" ? SME_ACCOUNT_CHANGED_ERROR : stillCurrent.error };
    }
    await removeSMEQueuedMutations(userId, pending.map((mutation) => mutation.id));
    return { ok: true };
  });
}

function flushSMEQueueAtGeneration(
  userId: string,
  limit: number,
  expectedGeneration: number,
  selectedMutationIds?: string[],
): Promise<FlushResult> {
  return flushSMEQueueWithOutbox(userId, limit, expectedGeneration, selectedMutationIds);
}

/**
 * Hydrate SME state from Supabase (remote → local).
 * Skips if there are pending local mutations (unless force: true).
 */
export async function hydrateSMEFromRemote(
  userId: string,
  options?: { force?: boolean }
): Promise<void> {
  if (!supabase) return;

  // `force` bypasses refresh freshness heuristics only; it never bypasses
  // local mutation or authenticated-account commit guards.
  void options;
  const expectedGeneration = smeAuthGeneration;
  const initialAccount = await checkSMEAccount(userId, expectedGeneration);
  if (initialAccount.status === "changed") return;
  if (initialAccount.status === "unavailable") throw new Error(initialAccount.error);
  const expectedStateRevision = getSMEStateRevision(userId);
  const expectedQueueRevision = getSMEQueueRevision(userId);
  const queueAtStart = await loadSMEQueue(userId);

  // Fetch profile
  const { data: profileRow, error: profileErr } = await supabase
    .from("sme_profiles")
    .select("*")
    .eq("user_id", userId)
    .single();

  if (profileErr && profileErr.code !== "PGRST116") {
    throw new Error(profileErr.message);
  }

  const remoteProfile = profileRow ? {
    id: profileRow.id,
    userId: profileRow.user_id,
    businessName: profileRow.business_name,
    businessType: profileRow.business_type,
    businessCategory: profileRow.business_category,
    currency: profileRow.currency,
    vatRegistered: profileRow.vat_registered,
    tin: profileRow.tin,
    fiscalYearStartMonth: profileRow.fiscal_year_start_month,
    createdAt: profileRow.created_at,
    updatedAt: profileRow.updated_at,
  } : null;

  const currentAccount = await checkSMEAccount(userId, expectedGeneration);
  if (currentAccount.status === "changed") return;
  if (currentAccount.status === "unavailable") throw new Error(currentAccount.error);

  // Resolve an absent identity separately, but do not hydrate rows against a
  // snapshot fetched while local work is pending (even if that work later drains).
  if (queueAtStart.items.length > 0) {
    await updateSMEProfileIfMissing(
      userId,
      expectedStateRevision,
      () => smeAuthGeneration === expectedGeneration &&
        (observedAuthUserId === undefined || observedAuthUserId === userId),
      remoteProfile,
    );
    return;
  }

  // Fetch categories and every transaction page only when there was no queued
  // local intent at the start of this remote snapshot.
  const { data: categoryRows, error: catErr } = await supabase
    .from("sme_categories")
    .select("*")
    .eq("user_id", userId);
  if (catErr) throw new Error(catErr.message);

  const transactionRows = await fetchAllCursorPages({
    pageSize: 500,
    fetchPage: async (cursor, pageSize) => {
      let query = supabase!
        .from("sme_transactions")
        .select("*")
        .eq("user_id", userId);
      if (cursor) query = query.or(buildCursorFilter("transaction_date", cursor));
      return await query
        .order("transaction_date", { ascending: false })
        .order("id", { ascending: true })
        .limit(pageSize);
    },
    getCursor: (row: any) => ({ value: String(row.transaction_date), id: String(row.id) }),
  });

  const afterFetchAccount = await checkSMEAccount(userId, expectedGeneration);
  if (afterFetchAccount.status === "changed") return;
  if (afterFetchAccount.status === "unavailable") throw new Error(afterFetchAccount.error);

  const remoteCategories = categoryRows ? categoryRows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.name,
    type: r.type,
    icon: r.icon,
    color: r.color,
    isDefault: r.is_default,
    createdAt: r.created_at,
    updatedAt: r.updated_at ?? r.created_at,
  })) : null;
  const remoteTransactions = transactionRows ? transactionRows.map(mapSMETransactionRow) : null;
  await updateSMEStateIfQueueEmpty(
    userId,
    expectedStateRevision,
    expectedQueueRevision,
    () => smeAuthGeneration === expectedGeneration &&
      (observedAuthUserId === undefined || observedAuthUserId === userId),
    (current) => ({
    ...current,
    profile: remoteProfile ?? current.profile,
    categories: remoteCategories ?? current.categories,
    transactions: remoteTransactions ?? current.transactions,
    }),
  );
}

const FLUSH_UNTIL_MAX_ROUNDS = 80;
const FLUSH_UNTIL_SLICE = 50;

/**
 * Runs `flushSMEQueue` in rounds until every listed mutation id is gone from the queue
 * (success) or any of them records `lastError` (failure).
 */
export async function flushSMEQueueUntilMutationIdsCleared(
  userId: string,
  mutationIds: string[],
  options?: { maxRounds?: number; slice?: number },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (mutationIds.length === 0) return { ok: true };
  const expectedGeneration = smeAuthGeneration;
  const maxRounds = options?.maxRounds ?? FLUSH_UNTIL_MAX_ROUNDS;
  const slice = options?.slice ?? FLUSH_UNTIL_SLICE;

  const pendingWithError = async (): Promise<string | null> => {
    const queue = await loadSMEQueue(userId);
    for (const mid of mutationIds) {
      const item = queue.items.find((it) => it.id === mid);
      if (item?.lastError) return item.lastError;
    }
    return null;
  };

  for (let round = 0; round < maxRounds; round++) {
    const queue = await loadSMEQueue(userId);
    const stillPending = mutationIds.filter((mid) =>
      queue.items.some((it) => it.id === mid),
    );
    if (stillPending.length === 0) return { ok: true };

    const errEarly = await pendingWithError();
    if (errEarly) return { ok: false, error: errEarly };

    const result = await flushSMEQueueAtGeneration(
      userId,
      slice,
      expectedGeneration,
      stillPending,
    );
    if (result.cancelled) {
      return {
        ok: false,
        error: SME_ACCOUNT_CHANGED_ERROR,
      };
    }
    if (result.error) {
      return { ok: false, error: result.error };
    }
  }

  const queue = await loadSMEQueue(userId);
  const stillPending = mutationIds.filter((mid) =>
    queue.items.some((it) => it.id === mid),
  );
  if (stillPending.length === 0) return { ok: true };

  const errMsg = await pendingWithError();
  if (errMsg) return { ok: false, error: errMsg };

  return {
    ok: false,
    error: "Could not sync yet. Check your connection and try again.",
  };
}

