/**
 * Caps concurrent HTTP requests. The local PostgREST pool is small (default 10),
 * so an unbounded startup burst makes the excess requests time out (PGRST003).
 * Queued requests run in FIFO order; a slot is released even when a request fails.
 */
export function createLimitedFetch(base: typeof fetch, limit: number): typeof fetch {
  const max = Math.max(1, Math.floor(limit));
  let active = 0;
  const queue: Array<() => void> = [];

  const acquire = (): Promise<void> => {
    if (active < max) {
      active += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => queue.push(() => {
      active += 1;
      resolve();
    }));
  };
  const release = () => {
    active -= 1;
    const next = queue.shift();
    if (next) next();
  };

  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    await acquire();
    try {
      return await base(input, init);
    } finally {
      release();
    }
  }) as typeof fetch;
}

function requestKey(input: RequestInfo | URL, init?: RequestInit): string | null {
  const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
  if (method !== "GET") return null;
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const headers = new Headers(init?.headers ?? (typeof input === "object" && "headers" in input ? input.headers : undefined));
  // Auth is part of the key so two accounts never share a response.
  return `${url}\n${headers.get("authorization") ?? ""}\n${headers.get("apikey") ?? ""}`;
}

/**
 * Shares one in-flight GET with identical URL and credentials. Separate stores
 * often ask for the same row during startup; this sends one request for them.
 * Only requests still in flight are shared, so every later read is fresh.
 */
export function coalesceIdenticalGets(base: typeof fetch): typeof fetch {
  const inFlight = new Map<string, Promise<{ status: number; statusText: string; headers: [string, string][]; body: string }>>();
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = requestKey(input, init);
    if (!key) return base(input, init);
    let pending = inFlight.get(key);
    if (!pending) {
      pending = (async () => {
        const res = await base(input, init);
        const body = await res.text();
        return { status: res.status, statusText: res.statusText, headers: [...res.headers.entries()], body };
      })();
      inFlight.set(key, pending);
      void pending.finally(() => inFlight.delete(key));
    }
    const shared = await pending;
    return new Response(shared.body, { status: shared.status, statusText: shared.statusText, headers: shared.headers });
  }) as typeof fetch;
}
