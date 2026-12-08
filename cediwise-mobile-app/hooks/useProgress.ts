import { useAuth } from "@/hooks/useAuth";
import { useConnectivity } from "@/hooks/useConnectivity";
import { LESSON_MAP } from "@/constants/lessons";
import { useLessonsStore } from "@/stores/lessonsStore";
import { useProgressStore } from "@/stores/progressStore";
import { useLiteracyContent } from "@/hooks/useLiteracyContent";
import { useCallback, useEffect } from "react";

export function useProgress() {
  const { user } = useAuth();
  const {
    progress,
    loading,
    loadStatus,
    loadError,
    lastLoadedAt,
    saveProgress,
  } = useProgressStore();
  const lessons = useLessonsStore((state) => state.lessons);
  const { quizVersions } = useLiteracyContent();
  const { isConnected } = useConnectivity();

  useEffect(() => {
    void useProgressStore.getState().initForUser(user?.id ?? null);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || isConnected !== true) return;
    void useProgressStore.getState().flushPendingProgress();
  }, [user?.id, isConnected]);

  const isCompleted = useCallback(
    (lessonId: string) => progress[lessonId]?.completedAt != null,
    [progress]
  );

  const getQuizScore = useCallback(
    (lessonId: string) => {
      const entry = progress[lessonId];
      if (!entry) return null;
      const lessonVersion =
        quizVersions[lessonId] ??
        lessons.find((lesson) => lesson.id === lessonId)?.version ??
        LESSON_MAP[lessonId]?.version ??
        null;
      const score = entry.quizScore ?? entry.staleQuizScore ?? null;
      return score !== null && lessonVersion && entry.quizScoreVersion === lessonVersion
        ? score
        : null;
    },
    [lessons, progress, quizVersions],
  );

  const isQuizScoreStale = useCallback(
    (lessonId: string) => {
      const entry = progress[lessonId];
      const score = entry?.quizScore ?? entry?.staleQuizScore ?? null;
      if (!entry || score === null) return false;
      const lessonVersion =
        quizVersions[lessonId] ??
        lessons.find((lesson) => lesson.id === lessonId)?.version ??
        LESSON_MAP[lessonId]?.version ??
        null;
      return !lessonVersion || entry.quizScoreVersion !== lessonVersion;
    },
    [lessons, progress, quizVersions],
  );

  const refetch = useCallback(() => {
    return useProgressStore.getState().loadProgress();
  }, []);

  return {
    progress,
    loading,
    loadStatus,
    loadError,
    lastLoadedAt,
    saveProgress,
    isCompleted,
    getQuizScore,
    isQuizScoreStale,
    refetch,
  };
}
