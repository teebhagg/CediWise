import bundledContent from "@/content/bundledLessons.json";
import { LESSON_DEFS } from "@/constants/lessons";
import { useLessonsStore } from "@/stores/lessonsStore";
import { useCallback, useEffect } from "react";

type BundledContentMap = Record<string, unknown>;

export function useLessons() {
  const { lessons, loading, error, loadLessons } = useLessonsStore();

  useEffect(() => {
    void loadLessons();
  }, [loadLessons]);

  const refetch = useCallback(() => {
    return useLessonsStore.getState().loadLessons();
  }, []);

  return { lessons, loading, error, refetch };
}

export function getBundledContent(lessonId: string): unknown | null {
  const content = bundledContent as BundledContentMap;
  return content[lessonId] ?? null;
}

/** Most recent editorial update among locally bundled lessons, not a claim of review. */
export function getBundledContentUpdatedAt(): string | null {
  return LESSON_DEFS.map((lesson) => lesson.last_updated).sort().at(-1) ?? null;
}
