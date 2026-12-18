import type { BudgetState } from "../types/budget";

/**
 * Picks the base state a budget mutation is built on.
 *
 * The in-memory store reloads asynchronously after a persisted change (for
 * example a refused edit restoring the server row). If a mutation starts
 * before that reload finishes, its base revision lags the disk and
 * commitBudgetMutations refuses it ("Budget state changed while saving").
 * The persisted state is always the authoritative base in that case.
 */
export function selectMutationBase(store: BudgetState | null, persisted: BudgetState): BudgetState {
  if (!store || store.userId !== persisted.userId) return persisted;
  return (store.persistenceRevision ?? 0) === (persisted.persistenceRevision ?? 0) ? store : persisted;
}

const STATE_CHANGED_MESSAGE = "Budget state changed while saving";

/**
 * Re-runs a budget mutation when the persisted state revision moved between
 * reading the base and committing it. The commit guard throws before anything
 * is enqueued, so a retry re-reads the latest persisted state safely.
 */
export async function retryOnStateRevisionChange<T>(
  run: () => Promise<T>,
  attempts = 3,
  onChanged?: () => Promise<unknown> | unknown,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const changed = error instanceof Error && error.message.startsWith(STATE_CHANGED_MESSAGE);
      if (!changed || attempt >= attempts) throw error;
      // Re-running with the same in-memory snapshot fails again; refresh it first.
      await onChanged?.();
    }
  }
}
