import type { BudgetState } from "../types/budget";
import { isBudgetHistoryGenerationActive } from "./budgetHistoryGeneration";

/**
 * Key for the next automatic history rehydrate, or null when totals are already
 * current. Every local write bumps persistenceRevision and marks history stale,
 * so each stale episode gets one attempt and a failed attempt does not loop.
 *
 * A `partial` window with no live fill (an orphaned stage, e.g. the app was killed
 * mid-fill) also gets one attempt per revision. A live fill keeps its generation
 * active, so it is never superseded.
 */
export function budgetHydrationAttemptKey(
  userId: string,
  state: Pick<BudgetState, "historyCoverage" | "persistenceRevision" | "historyStage">,
): string | null {
  const coverage = state.historyCoverage;
  const orphanedPartial = coverage?.state === "partial" && !!state.historyStage &&
    !isBudgetHistoryGenerationActive(userId, state.historyStage.generation);
  if (coverage?.revision && coverage.state !== "stale" && coverage.state !== "unverified" && !orphanedPartial) return null;
  return `${userId}:${state.persistenceRevision ?? 0}`;
}
