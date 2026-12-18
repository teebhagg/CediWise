import AsyncStorage from "@react-native-async-storage/async-storage";

import type { BudgetBucket, BudgetMutation } from "../types/budget";
import { readBudgetHistoryRows } from "./budgetHistoryApi";
import {
  loadBudgetQueue,
  recordBudgetMutationTerminalFailure,
  removeQueuedMutation,
  updateBudgetState,
} from "./budgetStorage";

/** Receipt error for an edit or delete refused because the expense changed elsewhere. */
export const EDIT_CONFLICT_ERROR = "This expense changed elsewhere. Choose which version to keep.";

export type EditConflictVersion = { bucket: BudgetBucket; categoryId: string | null; amount: number; note?: string; occurredAt: string };

export type EditConflict =
  | { recordId: string; deleted?: false; mine: EditConflictVersion }
  /** The user deleted it; nothing of theirs to compare. */
  | { recordId: string; deleted: true; mine?: undefined };

const key = (userId: string) => `@cediwise_edit_conflicts:${userId}`;
const listeners = new Set<() => void>();

export function subscribeEditConflicts(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export async function loadEditConflicts(userId: string): Promise<EditConflict[]> {
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(key(userId))) ?? "[]");
    return Array.isArray(parsed) ? (parsed as EditConflict[]) : [];
  } catch {
    return [];
  }
}

/** Strict variant for irreversible rollover gating: storage failures must block the snapshot. */
export async function readEditConflictsForRollover(userId: string): Promise<EditConflict[]> {
  const raw = await AsyncStorage.getItem(key(userId));
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved expense conflict data is invalid.");
  return parsed as EditConflict[];
}

async function save(userId: string, conflicts: EditConflict[]): Promise<void> {
  await AsyncStorage.setItem(key(userId), JSON.stringify(conflicts));
  listeners.forEach((listener) => listener());
}

export async function dropEditConflict(userId: string, recordId: string): Promise<void> {
  await save(userId, (await loadEditConflicts(userId)).filter((item) => item.recordId !== recordId));
}

/**
 * Sets a refused edit or delete aside for the user to decide. Later queued writes of
 * the same expense were built on it, so they are folded in rather than sent: a
 * queued delete's expected version could otherwise match another device's change.
 */
const SERVER_REFRESH_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server refresh timed out")), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

export async function keepEditConflict(userId: string, refused: BudgetMutation): Promise<readonly string[]> {
  const recordId = String(refused.payload.id);
  const queuedForRecord = (await loadBudgetQueue(userId)).items.filter(
    (item) => (item.kind === "update_transaction" || item.kind === "delete_transaction") && item.payload.id === recordId,
  );
  const queued = queuedForRecord.filter((item) =>
    item.kind !== "delete_transaction" || (item.payload as Record<string, unknown>).cancel_requested !== true);
  const deleted = refused.kind === "delete_transaction" || queued.some((item) => item.kind === "delete_transaction");
  const latest = (queued[0] ?? refused).payload; // newest first
  const conflict: EditConflict = deleted
    ? { recordId, deleted: true }
    : {
      recordId,
      mine: {
        bucket: latest.bucket as BudgetBucket,
        categoryId: latest.category_id == null ? null : String(latest.category_id),
        amount: Number(latest.amount),
        note: latest.note == null ? undefined : String(latest.note),
        occurredAt: String(latest.occurred_at),
      },
    };
  // Save the user's edit before removing it from the queue.
  await save(userId, [...(await loadEditConflicts(userId)).filter((item) => item.recordId !== recordId), conflict]);
  // Keep a canceled delete durable until its receipt is checked by budgetSync.
  // It may have reached the server before the earlier edit hit this conflict.
  const removedMutations = queued.length ? queued : [refused];
  for (const item of removedMutations) {
    await recordBudgetMutationTerminalFailure(userId, item.id, EDIT_CONFLICT_ERROR);
    await removeQueuedMutation(userId, item.id);
  }

  // Show the server's row again. Offline, the stale coverage makes the next load replace it.
  // Bounded: a stalled network read must not keep the refused edit's caller waiting.
  // The conflict is already saved above; without the row the next load replaces it.
  const server = await withTimeout(
    readBudgetHistoryRows(userId, [recordId]).then((rows) => rows[0]),
    SERVER_REFRESH_TIMEOUT_MS,
  ).catch(() => undefined);
  await updateBudgetState(userId, (current) => ({
    ...current,
    // A refused delete already removed the row locally, so put it back.
    transactions: !server
      ? current.transactions
      : current.transactions.some((row) => row.id === recordId)
        ? current.transactions.map((row) => (row.id === recordId ? server : row))
        : [server, ...current.transactions],
    historyCoverage: { ...(current.historyCoverage ?? { windowStart: "", windowEnd: "" }), state: "stale" },
  }));
  return removedMutations.map((item) => item.id);
}
