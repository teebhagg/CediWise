import { beginBudgetHistoryGeneration, isBudgetHistoryGenerationActive } from "./budgetHistoryGeneration";

let hydratedThisSession = false;

/** "unavailable": the remote could not be read (offline / no client), so local setup may proceed. */
export type BudgetHydrationStatus = "idle" | "loading" | "partial" | "complete" | "error" | "unavailable";

export function beginBudgetHydrationSession(userId: string): number {
  return beginBudgetHistoryGeneration(userId);
}

export function isBudgetHydrationSessionActive(userId: string, generation: number): boolean {
  return isBudgetHistoryGenerationActive(userId, generation);
}

export function hasHydratedThisSession(): boolean {
  return hydratedThisSession;
}

export function setHydratedThisSession(): void {
  hydratedThisSession = true;
}

/** Clears session hydrate flag (e.g. on logout) so the next login re-pulls remote. */
export function resetHydratedThisSession(): void {
  hydratedThisSession = false;
}
