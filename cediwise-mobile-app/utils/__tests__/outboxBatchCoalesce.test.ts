/**
 * Repeated upserts of the same row queued as one batch were all sent, one
 * request each. A later upsert of the same coalesceKey must replace the queued
 * one in place (last write wins), while distinct keys are kept.
 */
const storage = new Map<string, string>();

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { storage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { storage.delete(key); }),
  },
}));

import { createOutboxMutation, enqueueOutboxMutations, loadOutboxQueue } from "../offlineOutbox";

const mk = (id: string, key: string, amount: number) =>
  createOutboxMutation({
    userId: "u1", domain: "budget", kind: "upsert_income_source", coalesceKey: key,
    payload: { id, amount },
  });

describe("enqueueOutboxMutations coalescing", () => {
  beforeEach(() => storage.clear());

  it("replaces a queued item with the same coalesceKey, keeping one entry", async () => {
    await enqueueOutboxMutations("u1", [mk("a", "income:1", 1000)]);
    await enqueueOutboxMutations("u1", [mk("b", "income:1", 2000)]);
    const queue = await loadOutboxQueue("u1");
    expect(queue.items).toHaveLength(1);
    expect(queue.items[0].payload).toEqual({ id: "b", amount: 2000 });
  });

  it("keeps items with different keys", async () => {
    await enqueueOutboxMutations("u1", [mk("a", "income:1", 1), mk("c", "income:2", 3)]);
    expect((await loadOutboxQueue("u1")).items).toHaveLength(2);
  });

  it("does not coalesce mutations without a key", async () => {
    const plain = (id: string) => createOutboxMutation({ userId: "u1", domain: "budget", kind: "delete_income_source", payload: { id } });
    await enqueueOutboxMutations("u1", [plain("x")]);
    await enqueueOutboxMutations("u1", [plain("x")]);
    expect((await loadOutboxQueue("u1")).items).toHaveLength(2);
  });
});
