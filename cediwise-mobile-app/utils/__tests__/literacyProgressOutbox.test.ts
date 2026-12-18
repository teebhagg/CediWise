const storage = new Map<string, string>();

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
  },
}));

import {
  clearLiteracyProgressQueueForDeletedAccount,
  enqueueLiteracyProgress,
  loadLiteracyProgressQueue,
} from "../literacyProgressQueue";
import { createOutboxMutation, enqueueOutboxMutation, loadOutboxQueue } from "../offlineOutbox";

describe("literacy progress outbox persistence", () => {
  beforeEach(() => storage.clear());

  const payload = (lessonVersion: string, overrides = {}) => ({
    lessonId: "lesson-1",
    lessonVersion,
    completedAt: "2026-11-28T10:00:00.000Z",
    quizScore: 0.8,
    quizAttemptedAt: "2026-11-28T10:00:00.000Z",
    quizScoreVersion: lessonVersion,
    ...overrides,
  });

  it("persists queued progress by account and restores it when that account returns", async () => {
    const item = await enqueueLiteracyProgress("account-a", payload("1.0.0"));
    await enqueueLiteracyProgress("account-b", {
      ...payload("1.0.0"),
      lessonId: "lesson-2",
    });

    expect((await loadLiteracyProgressQueue("account-a")).items).toEqual([item]);
    expect((await loadLiteracyProgressQueue("account-b")).items.map((entry) => entry.payload.lessonId)).toEqual(["lesson-2"]);
    expect((await loadLiteracyProgressQueue("account-a")).items[0].id).toBe(item.id);
    expect((await loadOutboxQueue("account-a")).items).toHaveLength(1);
  });

  it("coalesces duplicate same-version saves under one UUID queue entry", async () => {
    const first = await enqueueLiteracyProgress("account-a", payload("1.0.0"));
    const next = await enqueueLiteracyProgress(
      "account-a",
      payload("1.0.0", {
        completedAt: null,
        quizScore: null,
        quizAttemptedAt: null,
        quizScoreVersion: null,
      }),
    );
    const queue = await loadLiteracyProgressQueue("account-a");

    expect(next.id).not.toBe(first.id);
    expect(next.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(queue.items).toHaveLength(1);
    expect(queue.items[0].payload.quizScore).toBe(0.8);
  });

  it("keeps the old score tagged to its old version after lesson content changes", async () => {
    const first = await enqueueLiteracyProgress("account-a", payload("1.0.0"));
    const revised = await enqueueLiteracyProgress(
      "account-a",
      payload("2.0.0", {
        quizScore: 0.8,
        quizAttemptedAt: "2026-11-28T10:00:00.000Z",
        quizScoreVersion: "1.0.0",
      }),
    );

    expect(revised.id).not.toBe(first.id);
    expect(revised.payload).toMatchObject({
      lessonVersion: "2.0.0",
      quizScore: 0.8,
      quizScoreVersion: "1.0.0",
    });
  });

  it("deletes only literacy mutations for the selected account", async () => {
    await enqueueLiteracyProgress("account-a", payload("1.0.0"));
    await enqueueLiteracyProgress("account-b", payload("1.0.0"));
    const otherDomain = createOutboxMutation({
      userId: "account-a",
      domain: "budget",
      kind: "upsert_profile",
      payload: { id: "account-a" },
    });
    await enqueueOutboxMutation("account-a", otherDomain);

    await clearLiteracyProgressQueueForDeletedAccount("account-a");

    expect((await loadLiteracyProgressQueue("account-a")).items).toEqual([]);
    expect((await loadLiteracyProgressQueue("account-b")).items).toHaveLength(1);
    expect((await loadOutboxQueue("account-a")).items.map((item) => item.domain)).toEqual(["budget"]);
  });
});
