const storage = new Map<string, string>();

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { storage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { storage.delete(key); }),
  },
}));

import {
  createOutboxMutation,
  enqueueOutboxMutation,
  loadOutboxQueue,
} from "../offlineOutbox";

describe("shared outbox storage", () => {
  beforeEach(() => storage.clear());

  it("stores different domains together while partitioning by account", async () => {
    const literacy = createOutboxMutation({
      userId: "account-a", domain: "literacy", kind: "save_progress", payload: { lessonId: "one" },
    });
    const budget = createOutboxMutation({
      userId: "account-a", domain: "budget", kind: "insert_transaction", payload: { id: "record" },
    });
    const otherAccount = createOutboxMutation({
      userId: "account-b", domain: "literacy", kind: "save_progress", payload: { lessonId: "one" },
    });

    await enqueueOutboxMutation("account-a", literacy);
    await enqueueOutboxMutation("account-a", budget);
    await enqueueOutboxMutation("account-b", otherAccount);

    expect((await loadOutboxQueue("account-a")).items.map((item) => item.domain)).toEqual(["literacy", "budget"]);
    expect((await loadOutboxQueue("account-b")).items.map((item) => item.domain)).toEqual(["literacy"]);
  });

  it("coalesces by domain and key without colliding with another domain", async () => {
    const first = createOutboxMutation({
      userId: "account-a", domain: "literacy", coalesceKey: "lesson:1", kind: "save_progress", payload: { score: 0.5 },
    });
    const replacement = createOutboxMutation({
      userId: "account-a", domain: "literacy", coalesceKey: "lesson:1", kind: "save_progress", payload: { score: 0.8 },
    });
    const sameKeyOtherDomain = createOutboxMutation({
      userId: "account-a", domain: "budget", coalesceKey: "lesson:1", kind: "other", payload: {},
    });

    await enqueueOutboxMutation("account-a", first);
    await enqueueOutboxMutation("account-a", replacement, (_old, next) => next);
    await enqueueOutboxMutation("account-a", sameKeyOtherDomain);

    const queue = await loadOutboxQueue("account-a");
    expect(queue.items).toHaveLength(2);
    expect(queue.items.find((item) => item.domain === "literacy")?.id).toBe(replacement.id);
    expect(queue.items.find((item) => item.domain === "literacy")?.payload).toEqual({ score: 0.8 });
  });

  it("rejects a mutation from another account", async () => {
    const item = createOutboxMutation({
      userId: "account-b", domain: "literacy", kind: "save_progress", payload: {},
    });

    await expect(enqueueOutboxMutation("account-a", item)).rejects.toThrow(/does not match/i);
    expect((await loadOutboxQueue("account-a")).items).toEqual([]);
  });
});
