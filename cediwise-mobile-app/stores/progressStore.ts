import { LESSON_MAP } from "@/constants/lessons";
import { useLessonsStore } from "@/stores/lessonsStore";
import type { UserLessonProgress } from "@/types/literacy";
import {
  clearLiteracyProgressQueueForDeletedAccount,
  enqueueLiteracyProgress,
  loadLiteracyProgressQueue,
  removeLiteracyProgressMutation,
  updateLiteracyProgressMutation,
  type LiteracyProgressMutation,
  type LiteracyProgressPayload,
} from "@/utils/literacyProgressQueue";
import { flushOutbox, type OutboxPolicy } from "@/utils/offlineOutbox";
import { clearLiteracyQuizAttemptQueueForDeletedAccount, flushLiteracyQuizAttempts } from "@/utils/literacyQuizAttemptQueue";
import { supabase } from "@/utils/supabase";
import { create } from "zustand";

export type ProgressStoreState = {
  userId: string | null;
  progress: Record<string, UserLessonProgress>;
  loading: boolean;
  loadStatus: "idle" | "loading" | "loaded" | "error";
  loadError: string | null;
  lastLoadedAt: number | null;
};
export type ProgressStoreActions = {
  initForUser: (userId: string | null) => Promise<void>;
  loadProgress: () => Promise<void>;
  flushPendingProgress: () => Promise<{ okCount: number; failCount: number; cancelled?: boolean }>;
  saveProgress: (lessonId: string, completed: boolean, quizScore?: number, quizVersion?: string) => Promise<boolean>;
};
export type ProgressStore = ProgressStoreState & ProgressStoreActions;

function currentLessonVersion(lessonId: string): string | null {
  return useLessonsStore.getState().lessons.find((lesson) => lesson.id === lessonId)?.version ?? LESSON_MAP[lessonId]?.version ?? null;
}
function toUserLessonProgress(row: Record<string, unknown>, fallbackId?: string): UserLessonProgress {
  const lessonId = String(row.lesson_id ?? "");
  const rawScore = typeof row.quiz_score === "number" ? row.quiz_score : null;
  const scoreVersion = typeof row.quiz_score_version === "string" ? row.quiz_score_version : null;
  const activeVersion = currentLessonVersion(lessonId);
  const quizScoreStale = rawScore !== null && (!activeVersion || !scoreVersion || scoreVersion !== activeVersion);
  return {
    id: String(row.id ?? fallbackId ?? ""), userId: String(row.user_id ?? ""), lessonId,
    completedAt: (row.completed_at as string | null) ?? null,
    quizScore: quizScoreStale ? null : rawScore,
    staleQuizScore: quizScoreStale ? rawScore : null,
    quizAttemptedAt: (row.quiz_attempted_at as string | null) ?? null,
    lessonVersion: typeof row.lesson_version === "string" ? row.lesson_version : null,
    quizScoreVersion: scoreVersion, quizScoreStale,
    createdAt: String(row.created_at ?? ""), updatedAt: String(row.updated_at ?? ""),
  };
}
function toPendingProgress(item: LiteracyProgressMutation): UserLessonProgress {
  return toUserLessonProgress({
    id: item.id, user_id: item.userId, lesson_id: item.payload.lessonId,
    completed_at: item.payload.completedAt, quiz_score: item.payload.quizScore,
    quiz_attempted_at: item.payload.quizAttemptedAt, lesson_version: item.payload.lessonVersion,
    quiz_score_version: item.payload.quizScoreVersion, created_at: item.createdAt, updated_at: item.createdAt,
  }, item.id);
}
function mergePendingProgress(base: Record<string, UserLessonProgress>, items: LiteracyProgressMutation[]) {
  const merged = { ...base };
  for (const item of items) merged[item.payload.lessonId] = toPendingProgress(item);
  return merged;
}

const progressOutboxPolicy: OutboxPolicy<LiteracyProgressMutation> = {
  loadQueue: loadLiteracyProgressQueue,
  updateQueuedMutation: updateLiteracyProgressMutation,
  removeQueuedMutation: removeLiteracyProgressMutation,
  dependencyOrder: { save_lesson_progress: 0 },
  getCurrentUserId: async () => {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getSession();
    return error ? null : data.session?.user.id ?? null;
  },
  attemptMutation: async (userId, item) => {
    if (!supabase) return { ok: false, error: "Supabase not configured" };
    if (item.userId !== userId || !item.payload.lessonId) return { ok: false, error: "Invalid lesson progress mutation." };
    const row = {
      user_id: userId, lesson_id: item.payload.lessonId,
      completed_at: item.payload.completedAt, quiz_score: item.payload.quizScore,
      quiz_attempted_at: item.payload.quizAttemptedAt, lesson_version: item.payload.lessonVersion,
      quiz_score_version: item.payload.quizScoreVersion, updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("user_lesson_progress").upsert(row, { onConflict: "user_id,lesson_id" });
    return error ? { ok: false, error: error.message } : { ok: true };
  },
};

/** A read that never answers (gateway paused, dropped connection) must become an error, not an endless loading state. */
const PROGRESS_READ_TIMEOUT_MS = 10_000;

export function withReadTimeout<T>(request: PromiseLike<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Learning progress read timed out")), timeoutMs);
  });
  return Promise.race([Promise.resolve(request), timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export const useProgressStore = create<ProgressStore>((set, get) => ({
  userId: null, progress: {}, loading: false, loadStatus: "idle", loadError: null, lastLoadedAt: null,
  initForUser: async (userId) => {
    const current = get();
    const sameUser = current.userId === userId;
    set({ userId, progress: sameUser ? current.progress : {}, lastLoadedAt: sameUser ? current.lastLoadedAt : null,
      loading: Boolean(userId), loadStatus: userId ? "loading" : "idle", loadError: null });
    if (userId) await get().loadProgress();
  },
  loadProgress: async () => {
    const { userId } = get();
    if (!userId) {
      set({ progress: {}, loading: false, loadStatus: "idle", loadError: null, lastLoadedAt: null });
      return;
    }
    const startUserId = userId;
    set({ loading: true, loadStatus: "loading", loadError: null });
    let pendingItems: LiteracyProgressMutation[] = [];
    try { pendingItems = (await loadLiteracyProgressQueue(startUserId)).items; } catch { /* retain memory state */ }
    if (get().userId !== startUserId) return;
    if (!supabase) {
      set((state) => ({ progress: mergePendingProgress(state.progress, pendingItems), loading: false,
        loadStatus: "error", loadError: "Couldn't load your learning progress. Check your connection and retry." }));
      return;
    }
    try {
      const { data, error } = await withReadTimeout(
        supabase.from("user_lesson_progress").select("*").eq("user_id", startUserId),
        PROGRESS_READ_TIMEOUT_MS,
      );
      if (error) throw error;
      if (get().userId !== startUserId) return;
      const byLesson: Record<string, UserLessonProgress> = {};
      for (const row of data ?? []) {
        const mapped = toUserLessonProgress(row as Record<string, unknown>);
        byLesson[mapped.lessonId] = mapped;
      }
      set({ progress: mergePendingProgress(byLesson, pendingItems), lastLoadedAt: Date.now(), loadStatus: "loaded", loadError: null });
    } catch {
      if (get().userId !== startUserId) return;
      set((state) => ({ progress: mergePendingProgress(state.progress, pendingItems), loadStatus: "error",
        loadError: "Couldn't load your learning progress. Check your connection and retry." }));
    } finally {
      if (get().userId === startUserId) set({ loading: false });
    }
  },
  flushPendingProgress: async () => {
    const { userId } = get();
    if (!userId) return { okCount: 0, failCount: 0, cancelled: true };
    const result = await flushOutbox(userId, progressOutboxPolicy);
    const attempts = await flushLiteracyQuizAttempts(userId);
    if (get().userId === userId && result.okCount > 0) await get().loadProgress();
    return { okCount: result.okCount + attempts.okCount, failCount: result.failCount + attempts.failCount, cancelled: result.cancelled || attempts.cancelled };
  },
  saveProgress: async (lessonId, completed, quizScore, quizVersion) => {
    const { userId } = get();
    if (!userId || !lessonId) return false;
    const existing = get().progress[lessonId];
    const version = currentLessonVersion(lessonId);
    const now = new Date().toISOString();
    const retainedScore = existing?.quizScore ?? existing?.staleQuizScore ?? null;
    const payload: LiteracyProgressPayload = {
      lessonId, lessonVersion: version,
      completedAt: completed ? now : existing?.completedAt ?? null,
      quizScore: quizScore == null ? retainedScore : quizScore,
      quizAttemptedAt: quizScore == null ? existing?.quizAttemptedAt ?? null : now,
      quizScoreVersion: quizScore == null ? existing?.quizScoreVersion ?? null : quizVersion ?? version,
    };
    try {
      const item = await enqueueLiteracyProgress(userId, payload);
      if (get().userId === userId) {
        set((state) => ({ progress: { ...state.progress, [lessonId]: toPendingProgress(item) } }));
        void get().flushPendingProgress().catch(() => undefined);
      }
      return true;
    } catch { return false; }
  },
}));

export async function clearProgressQueueForDeletedAccount(userId: string): Promise<void> {
  await Promise.all([clearLiteracyProgressQueueForDeletedAccount(userId), clearLiteracyQuizAttemptQueueForDeletedAccount(userId)]);
}
