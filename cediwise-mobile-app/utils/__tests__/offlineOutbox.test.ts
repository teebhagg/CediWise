import {
  createOutboxMutation,
  flushOutbox,
  withOutboxFlushLock,
  upsertOutboxRecord,
  type OutboxMutation,
  type OutboxPolicy,
} from "../offlineOutbox";

type TestMutation = OutboxMutation & { payload: { id: string } };

function makeMutation(id: string, kind = "insert", createdAt = "2026-11-28T00:00:00.000Z"): TestMutation {
  return {
    id,
    userId: "user-a",
    kind,
    payload: { id },
    createdAt,
    retryCount: 0,
  };
}

function makePolicy(items: TestMutation[], activeUser = "user-a") {
  let currentUser = activeUser;
  const attempted: string[] = [];
  const removed: string[] = [];
  const updates: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const policy: OutboxPolicy<TestMutation> = {
    loadQueue: jest.fn(async () => ({ items })),
    updateQueuedMutation: jest.fn(async (_userId, id, patch) => {
      updates.push({ id, patch });
    }),
    removeQueuedMutation: jest.fn(async (_userId, id) => {
      removed.push(id);
    }),
    attemptMutation: jest.fn(async (_userId, mutation) => {
      attempted.push(mutation.id);
      return { ok: true as const };
    }),
    getCurrentUserId: jest.fn(async () => currentUser),
    dependencyOrder: { profile: 0, insert: 1 },
  };
  return {
    policy,
    attempted,
    removed,
    updates,
    switchUser: (userId: string) => {
      currentUser = userId;
    },
  };
}

describe("shared offline outbox engine", () => {
  it("creates UUID mutation IDs with retry count zero", () => {
    const mutation = createOutboxMutation({
      userId: "user-a",
      kind: "insert",
      payload: { id: "record-a" },
      now: "2026-11-28T00:00:00.000Z",
    });

    expect(mutation.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(mutation).toMatchObject({
      userId: "user-a",
      retryCount: 0,
      createdAt: "2026-11-28T00:00:00.000Z",
    });
  });

  it("upserts client-created rows by their stable UUID primary key", async () => {
    const row = { id: "00000000-0000-4000-8000-000000000099", user_id: "user-a" };
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const client = { from: jest.fn(() => ({ upsert })) };

    expect(await upsertOutboxRecord(client, "budget_transactions", row)).toEqual({ ok: true });
    expect(client.from).toHaveBeenCalledWith("budget_transactions");
    expect(upsert).toHaveBeenCalledWith(row, { onConflict: "id" });
  });

  it("rejects a row without a UUID before contacting Supabase", async () => {
    const from = jest.fn();

    expect(await upsertOutboxRecord({ from }, "budget_transactions", { id: "legacy-id" })).toEqual({
      ok: false,
      error: "Outbox record requires a client-generated UUID id.",
    });
    expect(from).not.toHaveBeenCalled();
  });

  it("sorts by creation time then domain dependency and records retries", async () => {
    const { policy, attempted, removed, updates } = makePolicy([
      makeMutation("later", "insert", "2026-11-28T00:00:01.000Z"),
      makeMutation("same-time-insert"),
      makeMutation("same-time-profile", "profile"),
    ]);

    const result = await flushOutbox("user-a", policy);

    expect(result).toEqual({ okCount: 3, failCount: 0 });
    expect(attempted).toEqual(["same-time-profile", "same-time-insert", "later"]);
    expect(removed).toEqual(attempted);
    expect(updates.map(({ id, patch }) => [id, patch.retryCount])).toEqual([
      ["same-time-profile", 1],
      ["same-time-insert", 1],
      ["later", 1],
    ]);
  });

  it("keeps failed work queued and records the error", async () => {
    const { policy, removed, updates } = makePolicy([makeMutation("will-fail")]);
    (policy.attemptMutation as jest.Mock).mockResolvedValue({ ok: false, error: "offline" });

    const result = await flushOutbox("user-a", policy);

    expect(result).toEqual({ okCount: 0, failCount: 1 });
    expect(removed).toEqual([]);
    expect(updates).toEqual([
      expect.objectContaining({ id: "will-fail", patch: expect.objectContaining({ retryCount: 1 }) }),
      expect.objectContaining({ id: "will-fail", patch: { lastError: "offline" } }),
    ]);
  });

  it("does not start work for an account that is no longer active", async () => {
    const { policy, attempted } = makePolicy([makeMutation("user-a-item")], "user-b");

    const result = await flushOutbox("user-a", policy);

    expect(result).toEqual({ okCount: 0, failCount: 0, cancelled: true });
    expect(attempted).toEqual([]);
    expect(policy.loadQueue).not.toHaveBeenCalled();
  });

  it("stops dispatching remaining work after the account changes", async () => {
    const { policy, attempted, switchUser } = makePolicy([
      makeMutation("first"),
      makeMutation("second", "insert", "2026-11-28T00:00:01.000Z"),
    ]);
    (policy.attemptMutation as jest.Mock).mockImplementation(async (_userId, mutation) => {
      attempted.push(mutation.id);
      if (mutation.id === "first") switchUser("user-b");
      return { ok: true as const };
    });

    const result = await flushOutbox("user-a", policy);

    expect(result).toEqual({ okCount: 1, failCount: 0, cancelled: true });
    expect(attempted).toEqual(["first"]);
  });

  it("serializes flushes for the same user across domain policies", async () => {
    const first = makePolicy([makeMutation("first")]);
    const second = makePolicy([makeMutation("second")]);
    let active = 0;
    let maximumActive = 0;
    let releaseFirst: (() => void) | undefined;
    let signalStarted: (() => void) | undefined;
    const firstStarted = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    (first.policy.attemptMutation as jest.Mock).mockImplementation(async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      signalStarted?.();
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      active -= 1;
      return { ok: true as const };
    });
    (second.policy.attemptMutation as jest.Mock).mockImplementation(async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      active -= 1;
      return { ok: true };
    });

    const firstRun = flushOutbox("user-a", first.policy);
    await firstStarted;
    const secondRun = flushOutbox("user-a", second.policy);
    expect(second.policy.loadQueue).not.toHaveBeenCalled();

    releaseFirst?.();
    await Promise.all([firstRun, secondRun]);

    expect(maximumActive).toBe(1);
    expect(second.policy.loadQueue).toHaveBeenCalledTimes(1);
  });

  it("holds the shared flush lock through reconciliation before allowing a new flush", async () => {
    const queued = makePolicy([makeMutation("after-reconcile")]);
    let releaseReconciliation: (() => void) | undefined;
    let signalReconciliationStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { signalReconciliationStarted = resolve; });
    const reconciliation = withOutboxFlushLock("user-a", async () => {
      signalReconciliationStarted?.();
      await new Promise<void>((resolve) => { releaseReconciliation = resolve; });
    });
    await started;

    const flush = flushOutbox("user-a", queued.policy);
    await Promise.resolve();
    expect(queued.policy.loadQueue).not.toHaveBeenCalled();

    releaseReconciliation?.();
    await Promise.all([reconciliation, flush]);
    expect(queued.policy.loadQueue).toHaveBeenCalledTimes(1);
    expect(queued.attempted).toEqual(["after-reconcile"]);
  });
});
