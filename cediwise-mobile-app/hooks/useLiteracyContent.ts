import { useCallback, useEffect, useState } from "react";
import { loadPublishedLiteracyContent } from "@/utils/literacyContent";
import { GLOSSARY } from "@/constants/glossary";
import { LESSON_QUIZZES } from "@/constants/quizzes";
import type { QuizQuestion } from "@/types/literacy";

const bundled = {
  quizzes: LESSON_QUIZZES as Record<string, QuizQuestion[]>,
  quizVersions: {} as Record<string, string>,
  glossary: GLOSSARY,
};

export function useLiteracyContent() {
  const [content, setContent] = useState(bundled);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setContent(await loadPublishedLiteracyContent());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { ...content, refreshing, refresh };
}
