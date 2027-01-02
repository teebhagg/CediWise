import type { BudgetMutation, BudgetTransaction } from "../types/budget";
import { readBudgetHistoryRows } from "./budgetHistoryApi";

/** The server answered, and this expense is not there. A failed lookup is never reported this way. */
export class ExpenseGoneError extends Error {
  constructor() {
    super("This expense is no longer available. Refresh the ledger and try again.");
    this.name = "ExpenseGoneError";
  }
}

/** Deletes an expense that may not be on this phone. One that is already deleted, or about to be, counts as done. */
export async function ensureTransactionDeleted(
  id: string,
  queued: readonly Pick<BudgetMutation, "kind" | "payload">[],
  deleteTransaction: (id: string) => Promise<unknown>,
): Promise<void> {
  if (queued.some((item) => item.kind === "delete_transaction" && (item.payload as { id?: string } | null)?.id === id)) return;
  try {
    await deleteTransaction(id);
  } catch (error) {
    if (!(error instanceof ExpenseGoneError)) throw error;
  }
}

/** Find local rows first, then revision-bind a lookup for older ledger-only rows. */
export async function resolveBudgetTransactionForMutation(
  userId: string,
  transactionId: string,
  localRows: readonly BudgetTransaction[],
  seenRow?: BudgetTransaction,
): Promise<BudgetTransaction> {
  const local = localRows.find((row) => row.id === transactionId && row.userId === userId);
  if (local) return local;
  // The row the user is acting on (from the list) is the version they saw. Use it
  // directly so an offline edit or delete still queues, instead of a lookup that fails.
  if (seenRow && seenRow.id === transactionId && seenRow.userId === userId) return seenRow;
  const [remote] = await readBudgetHistoryRows(userId, [transactionId]);
  if (remote) return remote;
  throw new ExpenseGoneError();
}
