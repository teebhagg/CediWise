/**
 * Reject if `promise` does not settle within `ms`. Used for network reads that must not hold
 * the UI in a loading state on a dead connection (for example a dropped TCP connection).
 */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number, message = "Request timed out"): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}
