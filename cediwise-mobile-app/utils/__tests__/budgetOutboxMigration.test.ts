const storage = new Map<string, string>();

jest.mock("react-native", () => ({
  DeviceEventEmitter: { emit: jest.fn() },
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      storage.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      storage.delete(key);
    }),
    multiRemove: jest.fn(async (keys: string[]) => {
      keys.forEach((key) => storage.delete(key));
    }),
  },
}));

import { clearBudgetLocal, loadBudgetQueue } from "../budgetStorage";
import {
  createOutboxMutation,
  enqueueOutboxMutation,
  loadOutboxQueue,
} from "../offlineOutbox";

describe("budget shared outbox migration", () => {
  beforeEach(() => storage.clear());

  it("imports legacy work once, keeps retry state, and leaves other domains intact", async () => {
    const literacy = createOutboxMutation({
      userId: "account-a",
      domain: "literacy_progress",
      kind: "save_lesson_progress",
      payload: { lessonId: "lesson-1" },
    });
    await enqueueOutboxMutation("account-a", literacy);

    const legacyQueue = {
      version: 1,
      userId: "account-a",
      updatedAt: "2026-11-28T00:00:00.000Z",
      // The legacy format stores newest items first.
      items: [
        {
          id: "budget-newer",
          userId: "account-a",
          createdAt: "2026-11-28T00:00:02.000Z",
          kind: "insert_transaction",
          payload: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
          retryCount: 2,
          lastError: "offline",
        },
        {
          id: "budget-older",
          userId: "account-a",
          createdAt: "2026-11-28T00:00:01.000Z",
          kind: "insert_transaction",
          payload: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
          retryCount: 1,
        },
      ],
    };
    storage.set("@cediwise_budget_queue:account-a", JSON.stringify(legacyQueue));

    const migrated = await loadBudgetQueue("account-a");
    expect(migrated.items.map((item) => item.id)).toEqual([
      "budget-newer",
      "budget-older",
    ]);
    expect(migrated.items[0]).toMatchObject({ retryCount: 2, lastError: "offline" });
    const stableIntentId = (migrated.items[0].payload as Record<string, unknown>).intent_uuid;
    expect(stableIntentId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(storage.has("@cediwise_budget_queue:account-a")).toBe(false);

    // A second read must not duplicate the imported mutations.
    const reread = await loadBudgetQueue("account-a");
    expect((reread.items[0].payload as Record<string, unknown>).intent_uuid).toBe(stableIntentId);
    const shared = await loadOutboxQueue("account-a");
    expect(shared.items.map((item) => item.id)).toEqual([
      literacy.id,
      "budget-older",
      "budget-newer",
    ]);
  });

  it("clears budget work without deleting another domain's queue", async () => {
    const literacy = createOutboxMutation({
      userId: "account-a",
      domain: "literacy_progress",
      kind: "save_lesson_progress",
      payload: { lessonId: "lesson-1" },
    });
    await enqueueOutboxMutation("account-a", literacy);
    storage.set(
      "@cediwise_budget_queue:account-a",
      JSON.stringify({
        version: 1,
        userId: "account-a",
        updatedAt: "2026-11-28T00:00:00.000Z",
        items: [
          {
            id: "budget-pending",
            userId: "account-a",
            createdAt: "2026-11-28T00:00:00.000Z",
            kind: "insert_transaction",
            payload: { id: "transaction-1" },
            retryCount: 0,
          },
        ],
      }),
    );

    await clearBudgetLocal("account-a");

    expect((await loadBudgetQueue("account-a")).items).toEqual([]);
    expect((await loadOutboxQueue("account-a")).items.map((item) => item.id)).toEqual([
      literacy.id,
    ]);
  });
});
