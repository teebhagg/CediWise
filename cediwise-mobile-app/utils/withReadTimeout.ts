/** A read that never answers (gateway paused, auth lock held by a stalled refresh) must reject, not hang the UI. */
export function withReadTimeout<T>(request: PromiseLike<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Read timed out")), timeoutMs);
  });
  return Promise.race([Promise.resolve(request), timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
