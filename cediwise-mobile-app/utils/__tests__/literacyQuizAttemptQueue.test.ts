import AsyncStorage from "@react-native-async-storage/async-storage";
import { enqueueLiteracyQuizAttempt } from "@/utils/literacyQuizAttemptQueue";
import { loadOutboxQueue } from "@/utils/offlineOutbox";

describe("literacy quiz attempt outbox", () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it("persists each retake as a separate stable account-scoped event", async () => {
    const first = await enqueueLiteracyQuizAttempt("learner-a", { lessonId: "lesson-a", quizVersion: "1.0.0", score: 0.6, attemptedAt: "2026-11-28T10:00:00.000Z" });
    const second = await enqueueLiteracyQuizAttempt("learner-a", { lessonId: "lesson-a", quizVersion: "1.0.0", score: 0.8, attemptedAt: "2026-11-28T10:05:00.000Z" });
    const ownQueue = await loadOutboxQueue("learner-a");
    const otherQueue = await loadOutboxQueue("learner-b");
    expect(ownQueue.items.map((item) => item.id)).toEqual([first.id, second.id]);
    expect(ownQueue.items.every((item) => item.domain === "literacy_quiz_attempt")).toBe(true);
    expect(otherQueue.items).toHaveLength(0);
  });

  it("rejects impossible scores", async () => {
    await expect(enqueueLiteracyQuizAttempt("learner-a", { lessonId: "lesson-a", quizVersion: "1.0.0", score: 1.2, attemptedAt: "2026-11-28T10:00:00.000Z" })).rejects.toThrow("Invalid literacy quiz attempt");
  });
});
