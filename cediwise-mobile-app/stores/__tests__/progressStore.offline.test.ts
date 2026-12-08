/** @jest-environment node */

const mockEq = jest.fn();
const mockUpsert = jest.fn();
const mockFrom = jest.fn();
const mockGetSession = jest.fn();

jest.mock("@/utils/supabase", () => ({
  supabase: {
    auth: { getSession: (...args: unknown[]) => mockGetSession(...args) },
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLessonsStore } from "@/stores/lessonsStore";
import { useProgressStore } from "../progressStore";
import { loadLiteracyProgressQueue } from "@/utils/literacyProgressQueue";

describe("progressStore offline writes and lesson versions", () => {
  const userId = "user-A";
  const lessonId = "lesson-1";
  const activeVersion = "2.0.0";

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: userId } } }, error: null });
    mockEq.mockResolvedValue({ data: [], error: null });
    mockUpsert.mockResolvedValue({ error: null });
    mockFrom.mockImplementation(() => ({
      select: jest.fn(() => ({ eq: mockEq })),
      upsert: mockUpsert,
    }));
    useLessonsStore.setState({ lessons: [{ id: lessonId, version: activeVersion }] as never[] });
    useProgressStore.setState({
      userId,
      progress: {},
      loading: false,
      loadStatus: "loaded",
      loadError: null,
      lastLoadedAt: Date.now(),
    });
  });

  it("records a completion locally when remote sync fails and keeps it queued", async () => {
    mockUpsert.mockRejectedValueOnce(new Error("offline"));

    const saved = await useProgressStore.getState().saveProgress(lessonId, true);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(saved).toBe(true);
    expect(useProgressStore.getState().progress[lessonId].completedAt).toBeTruthy();
    expect((await loadLiteracyProgressQueue(userId)).items).toHaveLength(1);
  });

  it("restores an offline completion after store restart and a failed remote read", async () => {
    mockUpsert.mockRejectedValueOnce(new Error("offline"));
    await useProgressStore.getState().saveProgress(lessonId, true);
    await new Promise((resolve) => setTimeout(resolve, 0));

    useProgressStore.setState({ userId: null, progress: {}, loading: false, loadStatus: "idle" });
    mockEq.mockResolvedValueOnce({ data: null, error: new Error("offline") });
    await useProgressStore.getState().initForUser(userId);

    expect(useProgressStore.getState().progress[lessonId].completedAt).toBeTruthy();
    expect(useProgressStore.getState().loadStatus).toBe("error");
    expect((await loadLiteracyProgressQueue(userId)).items).toHaveLength(1);
  });

  it("restores queued completion after restart and syncs it after connectivity returns", async () => {
    mockUpsert.mockRejectedValueOnce(new Error("offline"));
    await expect(useProgressStore.getState().saveProgress(lessonId, true)).resolves.toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const pendingBeforeRestart = (await loadLiteracyProgressQueue(userId)).items[0];

    useProgressStore.setState({ userId: null, progress: {}, loading: false, loadStatus: "idle" });
    mockEq.mockResolvedValueOnce({ data: null, error: new Error("offline") });
    await useProgressStore.getState().initForUser(userId);
    const pendingAfterRestart = (await loadLiteracyProgressQueue(userId)).items[0];
    expect(pendingAfterRestart.id).toBe(pendingBeforeRestart.id);
    expect(useProgressStore.getState().progress[lessonId].completedAt).toBe(pendingBeforeRestart.payload.completedAt);

    const remoteRow = {
      id: "remote-progress-id", user_id: userId, lesson_id: lessonId,
      completed_at: pendingBeforeRestart.payload.completedAt, quiz_score: null,
      quiz_attempted_at: null, lesson_version: activeVersion, quiz_score_version: null,
      created_at: pendingBeforeRestart.createdAt, updated_at: pendingBeforeRestart.createdAt,
    };
    mockUpsert.mockResolvedValue({ error: null });
    mockEq.mockResolvedValue({ data: [remoteRow], error: null });

    const result = await useProgressStore.getState().flushPendingProgress();

    expect(result.okCount).toBe(1);
    expect((await loadLiteracyProgressQueue(userId)).items).toEqual([]);
    expect(useProgressStore.getState().progress[lessonId].completedAt).toBe(remoteRow.completed_at);
  });

  it("retries queued progress with the same idempotent composite-key upsert", async () => {
    mockUpsert.mockRejectedValueOnce(new Error("temporary network failure"));

    await useProgressStore.getState().saveProgress(lessonId, true, 0.8);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const queuedBeforeRetry = (await loadLiteracyProgressQueue(userId)).items[0];

    const remoteRow = {
      id: "remote-progress-id",
      user_id: userId,
      lesson_id: lessonId,
      completed_at: queuedBeforeRetry.payload.completedAt,
      quiz_score: 0.8,
      quiz_attempted_at: queuedBeforeRetry.payload.quizAttemptedAt,
      lesson_version: activeVersion,
      quiz_score_version: activeVersion,
      created_at: queuedBeforeRetry.createdAt,
      updated_at: queuedBeforeRetry.createdAt,
    };
    mockUpsert.mockResolvedValue({ error: null });
    mockEq.mockResolvedValue({ data: [remoteRow], error: null });

    const result = await useProgressStore.getState().flushPendingProgress();

    expect(result.okCount).toBe(1);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ lesson_id: lessonId, lesson_version: activeVersion }),
      { onConflict: "user_id,lesson_id" },
    );
    expect((await loadLiteracyProgressQueue(userId)).items).toEqual([]);
  });

  it("keeps completion but marks a score from an older lesson version stale", async () => {
    mockEq.mockResolvedValue({
      data: [{
        id: "remote-progress-id",
        user_id: userId,
        lesson_id: lessonId,
        completed_at: "2026-11-27T10:00:00.000Z",
        quiz_score: 0.8,
        quiz_attempted_at: "2026-11-27T10:00:00.000Z",
        lesson_version: "1.0.0",
        quiz_score_version: "1.0.0",
        created_at: "2026-11-27T10:00:00.000Z",
        updated_at: "2026-11-27T10:00:00.000Z",
      }],
      error: null,
    });

    await useProgressStore.getState().loadProgress();
    const progress = useProgressStore.getState().progress[lessonId];

    expect(progress.completedAt).toBe("2026-11-27T10:00:00.000Z");
    expect(progress.quizScore).toBeNull();
    expect(progress.staleQuizScore).toBe(0.8);
    expect(progress.quizScoreStale).toBe(true);
  });

  it("preserves legacy completion and hides a score with no recorded version", async () => {
    mockEq.mockResolvedValue({
      data: [{
        id: "legacy-progress-id",
        user_id: userId,
        lesson_id: lessonId,
        completed_at: "2025-04-01T10:00:00.000Z",
        quiz_score: 0.7,
        quiz_attempted_at: "2025-04-01T10:00:00.000Z",
        created_at: "2025-04-01T10:00:00.000Z",
        updated_at: "2025-04-01T10:00:00.000Z",
      }],
      error: null,
    });

    await useProgressStore.getState().loadProgress();
    const progress = useProgressStore.getState().progress[lessonId];

    expect(progress.completedAt).toBe("2025-04-01T10:00:00.000Z");
    expect(progress.quizScore).toBeNull();
    expect(progress.staleQuizScore).toBe(0.7);
    expect(progress.quizScoreStale).toBe(true);
  });
});
