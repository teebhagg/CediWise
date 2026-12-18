const activeGenerations = new Map<string, number>();
let generationSequence = 0;

/** Reserve a strictly newer token before any asynchronous hydration work starts. */
export function beginBudgetHistoryGeneration(userId: string): number {
  generationSequence = Math.max(generationSequence, activeGenerations.get(userId) ?? 0) + 1;
  activeGenerations.set(userId, generationSequence);
  return generationSequence;
}

export function activateBudgetHistoryGeneration(userId: string, generation: number): void {
  activeGenerations.set(userId, generation);
}

export function isBudgetHistoryGenerationActive(userId: string, generation: number): boolean {
  return activeGenerations.get(userId) === generation;
}

export function invalidateBudgetHistoryGeneration(userId?: string | null): void {
  if (userId) {
    activeGenerations.set(userId, (activeGenerations.get(userId) ?? 0) + 1);
  } else {
    activeGenerations.clear();
  }
}
