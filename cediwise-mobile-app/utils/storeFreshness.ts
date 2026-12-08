/** How long a store's remote load counts as fresh, so remounting screens do not reload it. */
export const STORE_FRESH_MS = 30_000;

/** Tracks the last successful load per store. */
export function createFreshness(ttlMs: number = STORE_FRESH_MS) {
  let loadedFor: string | null = null;
  let loadedAt = 0;
  return {
    mark(userId: string) {
      loadedFor = userId;
      loadedAt = Date.now();
    },
    isFresh(userId: string) {
      return loadedFor === userId && Date.now() - loadedAt < ttlMs;
    },
    clear() {
      loadedFor = null;
      loadedAt = 0;
    },
  };
}

/** Keeps the previous array when the new one holds the same data, so subscribers do not re-render. */
export function keepIfSame<T>(previous: T[], next: T[]): T[] {
  return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}
