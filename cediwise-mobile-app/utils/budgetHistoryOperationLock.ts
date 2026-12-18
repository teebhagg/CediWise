const operationTails = new Map<string, Promise<unknown>>();

/** Serializes history start/finalization with budget outbox commit and clear operations. */
export function withBudgetHistoryOperationLock<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = operationTails.get(userId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(action);
  operationTails.set(userId, run);
  return run;
}
