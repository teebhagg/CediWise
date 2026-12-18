import type { BudgetTransaction } from "../types/budget";
import { readBudgetHistoryRows } from "./budgetHistoryApi";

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
  throw new Error("This expense is no longer available. Refresh the ledger and try again.");
}
