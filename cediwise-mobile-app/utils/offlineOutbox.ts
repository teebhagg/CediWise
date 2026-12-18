import AsyncStorage from "@react-native-async-storage/async-storage";
import { quarantineCorruptValue } from "./quarantine";
import { isUuid, uuidv4 } from "./uuid";

export type OutboxMutation = {
  id: string;
  userId: string;
  domain?: string;
  coalesceKey?: string;
  createdAt: string;
  kind: string;
  payload?: unknown;
  terminalOutcome?: "not_found" | "conflict";
  retryCount: number;
  lastAttemptAt?: string;
  lastError?: string;
};

export type OutboxAttemptResult =
  | { ok: true }
  | { ok: false; error: string; terminal?: boolean; cancelled?: boolean };

export type OutboxFlushResult = {
  okCount: number;
  failCount: number;
  cancelled?: boolean;
};

export type OutboxPolicy<T extends OutboxMutation> = {
  loadQueue(userId: string): Promise<{ items: T[] }>;
  updateQueuedMutation(
    userId: string,
    mutationId: string,
    patch: Partial<Pick<T, "retryCount" | "lastAttemptAt" | "lastError" | "terminalOutcome">>,
  ): Promise<void>;
  removeQueuedMutation(userId: string, mutationId: string): Promise<void>;
  /** Must persist create operations with an upsert on the stable client record ID. */
  attemptMutation(userId: string, mutation: T): Promise<OutboxAttemptResult>;
  /** Persist acknowledged local state before the durable intent is removed. */
  beforeRemoveMutation?(userId: string, mutation: T): Promise<void>;
  /** Reconcile a definitive rejection and remove its intent without retrying it. */
  onTerminalFailure?(userId: string, mutation: T, error: string): Promise<readonly string[] | void>;
  /** Use append order as the source of truth when timestamps can move backward. */
  preserveQueueOrder?: boolean;
  /** Reads the currently authenticated account, not the account that started the flush. */
  getCurrentUserId(): Promise<string | null>;
  dependencyOrder?: Readonly<Record<string, number>>;
};

type SupabaseUpsertClient = {
  from(table: string): {
    upsert(
      row: Record<string, unknown>,
      options: { onConflict: "id" },
    ): PromiseLike<{ error: { message: string } | null }>;
  };
};

const flushTailsByUser = new Map<string, Promise<unknown>>();
const OUTBOX_KEY_PREFIX = "@cediwise_shared_outbox:";
const queueWriteTails = new Map<string, Promise<unknown>>();

export type OutboxQueue = {
  version: 1;
  userId: string;
  items: OutboxMutation[];
  updatedAt: string;
};

function outboxKey(userId: string): string {
  return `${OUTBOX_KEY_PREFIX}${userId}`;
}

function emptyOutboxQueue(userId: string): OutboxQueue {
  return { version: 1, userId, items: [], updatedAt: new Date().toISOString() };
}

function withQueueLock<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = queueWriteTails.get(userId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(action);
  queueWriteTails.set(userId, run);
  return run;
}

export async function loadOutboxQueue(userId: string): Promise<OutboxQueue> {
  const key = outboxKey(userId);
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return emptyOutboxQueue(userId);
  let parsed: Partial<OutboxQueue> | null = null;
  try {
    parsed = JSON.parse(raw) as Partial<OutboxQueue>;
  } catch {
    // Unreadable: handled with the invalid shapes below.
  }
  if (parsed?.version !== 1 || parsed.userId !== userId || !Array.isArray(parsed.items)) {
    await quarantineCorruptValue(userId, key, raw);
    return emptyOutboxQueue(userId);
  }
  const items = parsed.items.filter((item) => item && item.userId === userId && typeof item.id === "string");
  if (items.length !== parsed.items.length) await quarantineCorruptValue(userId, key, raw);
  return {
    version: 1,
    userId,
    items,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
  };
}

const outboxGenerations = new Map<string, number>();

/** Changes whenever the account's outbox is about to be, or has been, rewritten. */
export function outboxGeneration(userId: string): number {
  return outboxGenerations.get(userId) ?? 0;
}

async function saveOutboxQueue(queue: OutboxQueue): Promise<void> {
  // Bump before and after the write so a read started during it is never shared.
  outboxGenerations.set(queue.userId, outboxGeneration(queue.userId) + 1);
  try {
    await AsyncStorage.setItem(outboxKey(queue.userId), JSON.stringify({ ...queue, updatedAt: new Date().toISOString() }));
  } finally {
    outboxGenerations.set(queue.userId, outboxGeneration(queue.userId) + 1);
  }
}

/** Persist a mutation in the account-owned shared queue. */
export async function enqueueOutboxMutation<T extends OutboxMutation>(
  userId: string,
  mutation: Omit<T, "retryCount">,
  mergeExisting?: (existing: T, incoming: T) => T,
): Promise<T> {
  if (mutation.userId !== userId) {
    throw new Error("Outbox mutation user does not match its account queue.");
  }
  return withQueueLock(userId, async () => {
    const queue = await loadOutboxQueue(userId);
    const incoming = { ...mutation, retryCount: 0 } as T;
    const index = incoming.coalesceKey
      ? queue.items.findIndex((item) => item.domain === incoming.domain && item.coalesceKey === incoming.coalesceKey)
      : -1;
    const merged = index >= 0 && mergeExisting
      ? mergeExisting(queue.items[index] as T, incoming)
      : incoming;
    const item = {
      ...merged,
      id: incoming.id,
      userId,
      domain: incoming.domain,
      coalesceKey: incoming.coalesceKey,
      retryCount: 0,
      lastError: undefined,
    } as T;
    if (index >= 0) queue.items[index] = item;
    else queue.items.push(item);
    await saveOutboxQueue(queue);
    return item;
  });
}

/** Append a related batch atomically so callers never retry a partially queued write set. */
export async function enqueueOutboxMutations<T extends OutboxMutation>(
  userId: string,
  mutations: readonly T[],
): Promise<T[]> {
  for (const mutation of mutations) {
    if (mutation.userId !== userId) throw new Error("Outbox mutation user does not match its account queue.");
  }
  if (mutations.length === 0) return [];
  return withQueueLock(userId, async () => {
    const queue = await loadOutboxQueue(userId);
    const appended: T[] = [];
    for (const mutation of mutations) {
      const copy = { ...mutation } as T;
      // Last write wins for the same coalesceKey: replace the queued entry in place.
      const index = copy.coalesceKey
        ? queue.items.findIndex((item) => item.domain === copy.domain && item.coalesceKey === copy.coalesceKey)
        : -1;
      if (index >= 0) queue.items[index] = copy;
      else queue.items.push(copy);
      appended.push(copy);
    }
    await saveOutboxQueue(queue);
    return appended;
  });
}

/** Import existing domain-owned mutations without resetting retry metadata. */
export async function importOutboxMutations(
  userId: string,
  domain: string,
  mutations: readonly OutboxMutation[],
): Promise<void> {
  for (const mutation of mutations) {
    if (mutation.userId !== userId) {
      throw new Error("Outbox mutation user does not match its account queue.");
    }
  }

  await withQueueLock(userId, async () => {
    const queue = await loadOutboxQueue(userId);
    const existingById = new Map(queue.items.map((item) => [item.id, item]));
    const imported: OutboxMutation[] = [];
    for (const mutation of mutations) {
      const existing = existingById.get(mutation.id);
      if (existing) {
        if (existing.domain !== domain) {
          throw new Error("Outbox mutation ID is already owned by another domain.");
        }
        continue;
      }
      existingById.set(mutation.id, mutation);
      imported.push({ ...mutation, domain });
    }
    if (imported.length === 0) return;
    queue.items.push(...imported);
    await saveOutboxQueue(queue);
  });
}

/** Replace only one domain's queue entries while preserving every other domain. */
export async function replaceOutboxDomain(
  userId: string,
  domain: string,
  mutations: readonly OutboxMutation[],
): Promise<void> {
  for (const mutation of mutations) {
    if (mutation.userId !== userId) {
      throw new Error("Outbox mutation user does not match its account queue.");
    }
  }

  await withQueueLock(userId, async () => {
    const queue = await loadOutboxQueue(userId);
    queue.items = [
      ...queue.items.filter((item) => item.domain !== domain),
      ...mutations.map((mutation) => ({ ...mutation, domain })),
    ];
    await saveOutboxQueue(queue);
  });
}

/** Remove only one domain's work from a user's shared queue. */
export async function removeOutboxDomain(
  userId: string,
  domain: string,
): Promise<void> {
  await withQueueLock(userId, async () => {
    const queue = await loadOutboxQueue(userId);
    const remaining = queue.items.filter((item) => item.domain !== domain);
    if (remaining.length === queue.items.length) return;
    queue.items = remaining;
    await saveOutboxQueue(queue);
  });
}

export async function updateOutboxMutation(
  userId: string,
  mutationId: string,
  patch: Partial<Pick<OutboxMutation, "retryCount" | "lastAttemptAt" | "lastError" | "terminalOutcome" | "payload">>,
): Promise<void> {
  await withQueueLock(userId, async () => {
    const queue = await loadOutboxQueue(userId);
    queue.items = queue.items.map((item) => item.id === mutationId ? { ...item, ...patch } : item);
    await saveOutboxQueue(queue);
  });
}

export async function removeOutboxMutation(userId: string, mutationId: string): Promise<void> {
  await withQueueLock(userId, async () => {
    const queue = await loadOutboxQueue(userId);
    queue.items = queue.items.filter((item) => item.id !== mutationId);
    await saveOutboxQueue(queue);
  });
}

export async function clearOutboxQueueForUser(userId: string): Promise<void> {
  await AsyncStorage.removeItem(outboxKey(userId));
}

/**
 * Create an outbox item with a stable client UUID. Reuse the returned item when
 * retrying the same logical write; never regenerate its ID for a retry.
 */
export function createOutboxMutation<K extends string, P>(input: {
  userId: string;
  domain?: string;
  coalesceKey?: string;
  kind: K;
  payload: P;
  now?: string;
}): OutboxMutation & { kind: K; payload: P } {
  return {
    id: uuidv4(),
    userId: input.userId,
    domain: input.domain,
    coalesceKey: input.coalesceKey,
    createdAt: input.now ?? new Date().toISOString(),
    kind: input.kind,
    payload: input.payload,
    retryCount: 0,
  };
}

/** A foreign-key violation (e.g. lesson missing on the server) will never succeed on retry. */
export function isTerminalWriteError(error: { code?: string } | null | undefined): boolean {
  return error?.code === "23503";
}

/** Persist a client-created row idempotently using its stable UUID primary key. */
export async function upsertOutboxRecord(
  client: unknown,
  table: string,
  row: Record<string, unknown>,
): Promise<OutboxAttemptResult> {
  if (!isUuid(row.id)) {
    return { ok: false, error: "Outbox record requires a client-generated UUID id." };
  }

  try {
    const { error } = await (client as SupabaseUpsertClient)
      .from(table)
      .upsert(row, { onConflict: "id" });
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function isCurrentAccount<T extends OutboxMutation>(
  userId: string,
  policy: OutboxPolicy<T>,
): Promise<boolean> {
  return (await policy.getCurrentUserId()) === userId;
}

async function flushOutboxInner<T extends OutboxMutation>(
  userId: string,
  policy: OutboxPolicy<T>,
  limit: number,
): Promise<OutboxFlushResult> {
  if (!(await isCurrentAccount(userId, policy))) {
    return { okCount: 0, failCount: 0, cancelled: true };
  }

  const loaded = await policy.loadQueue(userId);
  // Upserts are full-row writes: a later upsert of the same row supersedes earlier queued ones,
  // including queues persisted before enqueue-time coalescing existed.
  const rowKey = (item: T): string | null => {
    // Profile upserts are partial payloads (vault, cash-flow and setup writes share one row), so they never supersede each other.
    if (!item.kind.startsWith("upsert_") || item.kind === "upsert_profile") return null;
    const payload = item.payload && typeof item.payload === "object" ? item.payload as Record<string, unknown> : {};
    return typeof payload.id === "string" ? `${item.domain ?? ""}|${item.kind}|${payload.id}` : null;
  };
  const latestByRow = new Map<string, string>();
  for (const item of loaded.items) {
    const key = rowKey(item);
    if (key) latestByRow.set(key, item.id);
  }
  const superseded = new Set(
    loaded.items.filter((item) => {
      const key = rowKey(item);
      return key !== null && latestByRow.get(key) !== item.id;
    }).map((item) => item.id),
  );
  for (const item of loaded.items) {
    if (!superseded.has(item.id)) continue;
    await policy.beforeRemoveMutation?.(userId, item);
    await policy.removeQueuedMutation(userId, item.id);
  }
  const items = loaded.items.filter((item) => !superseded.has(item.id));
  const dependencyOrder = policy.dependencyOrder ?? {};
  const ordered = policy.preserveQueueOrder
    ? [...items]
    : [...items].sort((a, b) => {
        const byTime = Date.parse(a.createdAt) - Date.parse(b.createdAt);
        if (byTime !== 0) return byTime;
        return (dependencyOrder[a.kind] ?? 99) - (dependencyOrder[b.kind] ?? 99);
      });

  let okCount = 0;
  let failCount = 0;
  const removedByTerminalFailure = new Set<string>();

  for (const mutation of ordered.slice(0, limit)) {
    if (removedByTerminalFailure.has(mutation.id)) continue;
    // A user switch invalidates the rest of this run. Per-user storage keeps
    // existing mutations safe for that account to retry after they return.
    if (!(await isCurrentAccount(userId, policy))) {
      return { okCount, failCount, cancelled: true };
    }

    const now = new Date().toISOString();
    await policy.updateQueuedMutation(userId, mutation.id, {
      lastAttemptAt: now,
      retryCount: mutation.retryCount + 1,
    });

    if (!(await isCurrentAccount(userId, policy))) {
      return { okCount, failCount, cancelled: true };
    }

    let result: OutboxAttemptResult;
    try {
      result = await policy.attemptMutation(userId, mutation);
    } catch (error) {
      result = {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    if (!result.ok && result.cancelled) {
      return { okCount, failCount, cancelled: true };
    }

    if (result.ok) {
      try {
        await policy.beforeRemoveMutation?.(userId, mutation);
        await policy.removeQueuedMutation(userId, mutation.id);
        okCount += 1;
      } catch (error) {
        await policy.updateQueuedMutation(userId, mutation.id, {
          lastError: error instanceof Error ? error.message : String(error),
        });
        failCount += 1;
      }
    } else if (result.terminal && policy.onTerminalFailure) {
      try {
        const removed = await policy.onTerminalFailure(userId, mutation, result.error);
        for (const mutationId of removed ?? []) removedByTerminalFailure.add(mutationId);
      } catch (error) {
        await policy.updateQueuedMutation(userId, mutation.id, {
          lastError: error instanceof Error ? error.message : String(error),
        });
      }
      failCount += 1;
    } else {
      await policy.updateQueuedMutation(userId, mutation.id, {
        lastError: result.error,
      });
      failCount += 1;
    }
  }

  return { okCount, failCount };
}

/**
 * Serialize queue flushes across all domain policies for the same account.
 * This prevents parallel budget, SME or literacy flushes from replaying work
 * while retaining separate per-domain queue storage and ordering rules.
 */
export function flushOutbox<T extends OutboxMutation>(
  userId: string,
  policy: OutboxPolicy<T>,
  limit = 25,
): Promise<OutboxFlushResult> {
  const normalizedLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 25;
  return withOutboxFlushLock(userId, () => flushOutboxInner(userId, policy, normalizedLimit));
}

/** Serialize a queue reconciliation operation against every flush for this account. */
export function withOutboxFlushLock<T>(userId: string, action: () => Promise<T>): Promise<T> {
  const previous = flushTailsByUser.get(userId) ?? Promise.resolve({
    okCount: 0,
    failCount: 0,
  });
  const run = previous
    .catch(() => undefined)
    .then(action);
  const tracked = run.then(() => undefined, () => undefined);
  flushTailsByUser.set(userId, tracked);

  return run.finally(() => {
    if (flushTailsByUser.get(userId) === tracked) {
      flushTailsByUser.delete(userId);
    }
  });
}
