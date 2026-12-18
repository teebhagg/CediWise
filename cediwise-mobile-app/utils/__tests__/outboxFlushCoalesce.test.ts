/**
 * Queues persisted before coalescing existed can hold several upserts of one
 * row. Flushing them sends each one. The flush must drop superseded upserts and
 * send only the latest for each coalesceKey.
 */
import { flushOutbox, createOutboxMutation, type OutboxMutation, type OutboxPolicy } from "../offlineOutbox";

type M = OutboxMutation & { payload: { id: string } };
const up = (id: string, amount: number, key = "upsert_income_source:r1"): M => ({
  ...createOutboxMutation({ userId: "u1", domain: "budget", kind: "upsert_income_source", coalesceKey: key, payload: { id: "r1", amount } } as never),
  id,
} as M);

function policyFor(items: M[]) {
  const attempted: unknown[] = [];
  const removed: string[] = [];
  const policy: OutboxPolicy<M> = {
    loadQueue: jest.fn(async () => ({ items })),
    updateQueuedMutation: jest.fn(async () => undefined),
    removeQueuedMutation: jest.fn(async (_u, id) => { removed.push(id); }),
    attemptMutation: jest.fn(async (_u, m) => { attempted.push((m.payload as { amount: number }).amount); return { ok: true as const }; }),
    getCurrentUserId: jest.fn(async () => "u1"),
  } as unknown as OutboxPolicy<M>;
  return { policy, attempted, removed };
}

describe("flushOutbox coalescing", () => {
  it("sends only the latest upsert of a row and drops the superseded ones", async () => {
    const { policy, attempted, removed } = policyFor([up("a", 1000), up("b", 2000), up("c", 3000)]);
    await flushOutbox("u1", policy);
    expect(attempted).toEqual([3000]);
    expect(removed.sort()).toEqual(["a", "b", "c"]);
  });

  it("keeps upserts of different rows", async () => {
    const other = (id: string, amount: number): M => ({ ...up(id, amount, "upsert_income_source:r2"), payload: { id: "r2", amount } } as M);
    const { policy, attempted } = policyFor([up("a", 1), other("b", 2)]);
    await flushOutbox("u1", policy);
    expect(attempted.sort()).toEqual([1, 2]);
  });

  it("also supersedes older upserts persisted without a coalesceKey", async () => {
    const plain = (id: string, amount: number): M => ({
      id, userId: "u1", domain: "budget", kind: "upsert_income_source", createdAt: "2026-12-09T00:00:00.000Z",
      retryCount: 0, payload: { id: "r1", amount },
    } as M);
    const { policy, attempted } = policyFor([plain("a", 1), plain("b", 2)]);
    await flushOutbox("u1", policy);
    expect(attempted).toEqual([2]);
  });

  it("never supersedes partial profile writes that share the profile row", async () => {
    const profile = (id: string, patch: Record<string, unknown>): M => ({
      id, userId: "u1", domain: "budget", kind: "upsert_profile", createdAt: "2026-12-09T00:00:00.000Z",
      retryCount: 0, payload: { id: "u1", ...patch },
    } as M);
    const { policy, attempted } = policyFor([
      profile("savings", { initial_savings_balance: 500 }),
      profile("cash", { cash_flow_balance: 900 }),
    ]);
    await flushOutbox("u1", policy);
    expect(attempted).toHaveLength(2);
  });

  it("runs beforeRemoveMutation for each superseded item before dropping it", async () => {
    const { policy } = policyFor([up("a", 1000), up("b", 2000)]);
    const before = jest.fn(async (_userId: string, _item: M) => undefined);
    (policy as unknown as { beforeRemoveMutation: unknown }).beforeRemoveMutation = before;
    await flushOutbox("u1", policy);
    expect(before.mock.calls.map((c) => (c as unknown as [string, M])[1].id)).toContain("a");
  });
});
