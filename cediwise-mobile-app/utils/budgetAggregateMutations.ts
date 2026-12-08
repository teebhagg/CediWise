import { useBudgetStore } from "../stores/budgetStore";
import type { BudgetMutation } from "../types/budget";

/** Queued writes that make server-side cycle totals out of date. */
export const BUDGET_AGGREGATE_MUTATION_KINDS = new Set([
  "insert_transaction", "update_transaction", "delete_transaction",
  "upsert_category", "archive_category", "update_category_limit", "delete_category",
  "record_debt_payment", "void_debt_payment",
]);

export function hasPendingBudgetAggregateMutation(): boolean {
  return (useBudgetStore.getState().queue?.items ?? []).some((item) =>
    BUDGET_AGGREGATE_MUTATION_KINDS.has(item.kind),
  );
}

export function hasBudgetAggregateMutation(items: readonly BudgetMutation[]): boolean {
  return items.some((item) => BUDGET_AGGREGATE_MUTATION_KINDS.has(item.kind));
}
