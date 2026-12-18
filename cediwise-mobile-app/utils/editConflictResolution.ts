import { EDIT_CONFLICT_ERROR } from "./editConflicts";

export type ConflictResolutionResult = {
  syncError?: string;
  retryable?: boolean;
  saved?: true;
} | void;

export type ConflictResolutionOutcome =
  | { kind: "resolved" }
  | { kind: "conflict" }
  | { kind: "queued"; message: string }
  | { kind: "failed"; message: string };

/** Keeps failed choices visible while distinguishing a queued offline write. */
export function getConflictResolutionOutcome(
  result: ConflictResolutionResult,
): ConflictResolutionOutcome {
  if (!result?.syncError) return { kind: "resolved" };
  if (result.syncError === EDIT_CONFLICT_ERROR) return { kind: "conflict" };
  return result.retryable
    ? { kind: "queued", message: result.syncError }
    : { kind: "failed", message: result.syncError };
}

/** Runs a conflict choice and applies the saved-conflict retention rule. */
export async function runConflictResolutionAction(
  action: () => Promise<ConflictResolutionResult>,
  dropSavedConflict: () => Promise<void>,
  onResolved: () => void,
  beforeAction?: () => Promise<void>,
): Promise<ConflictResolutionOutcome> {
  await beforeAction?.();
  const outcome = getConflictResolutionOutcome(await action());
  if (outcome.kind === "resolved" || outcome.kind === "queued") {
    await dropSavedConflict();
  }
  onResolved();
  return outcome;
}

/** Result of a write that was actually accepted or queued for sync. */
export type ConflictWriteResult = { saved: true } | { syncError: string; retryable?: boolean };

/**
 * A "Use mine" write must report what happened. An empty result means the write
 * never ran, so it must not be treated as saved (that would clear the user's edit).
 */
export function confirmConflictWriteSaved(result: ConflictWriteResult | void | undefined): ConflictWriteResult {
  if (!result) throw new Error("Your change was not saved. Try again.");
  return result;
}
