import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { ProgressLoadNotice } from "@/components/features/literacy/ProgressLoadNotice";
import { StandardHeader } from "@/components/CediWiseHeader";
import {
  DEFAULT_EXPANDED_HEIGHT,
  DEFAULT_STANDARD_HEIGHT,
} from "@/components/CediWiseHeader";
import { LessonContentRenderer } from "@/components/features/literacy/LessonContentRenderer";
import { LessonFeedbackModal } from "@/components/features/literacy/LessonFeedbackModal";
import { LessonQuiz } from "@/components/features/literacy/quiz/LessonQuiz";
import { PrimaryButton } from "@/components/PrimaryButton";
import { MODULES } from "@/constants/literacy";
import { useLiteracyContent } from "@/hooks/useLiteracyContent";
import { useTriggerContext } from "@/contexts/TriggerContext";
import { useAppToast } from "@/hooks/useAppToast";
import { getBundledContent, useLessons } from "@/hooks/useLessons";
import { useLiteracyAnalytics } from "@/hooks/useLiteracyAnalytics";
import { useProgress } from "@/hooks/useProgress";
import { enqueueLiteracyQuizAttempt } from "@/utils/literacyQuizAttemptQueue";
import { supabase } from "@/utils/supabase";
import { useProgressStore } from "@/stores/progressStore";
import { QuizAttemptInsights } from "@/components/features/literacy/QuizAttemptInsights";
import type { LessonContent } from "@/types/literacy";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { CheckCircle2, MessageCircle } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  usesIOS26NativeHeader,
} from "@/utils/screenHeaderInsets";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

/** Keyed by lesson so per-screen state (quiz results, completion, last attempt) cannot leak into the next lesson. */
export default function LessonRoute() {
  const { lessonId } = useLocalSearchParams<{ lessonId: string }>();
  return <LessonScreen key={lessonId} />;
}

function LessonScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { lessonId } = useLocalSearchParams<{ lessonId: string }>();
  const { lessons } = useLessons();
  const { quizzes, quizVersions } = useLiteracyContent();
  const {
    saveProgress,
    isCompleted,
    isQuizScoreStale,
    loadStatus,
    loadError,
    lastLoadedAt,
    refetch,
  } = useProgress();
  const { showSuccess, showError } = useAppToast();
  const { setViewedModuleId } = useTriggerContext();
  const { trackLessonView, trackLessonComplete, trackQuizAttempt } =
    useLiteracyAnalytics();

  const lessonStartTime = useRef<number>(Date.now());
  const moduleNavTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [lessonMarkedComplete, setLessonMarkedComplete] = useState(false);
  const [latestQuizAttempt, setLatestQuizAttempt] = useState<{ score: number; attemptedAt: string } | null>(null);
  const pendingSync = useProgressStore((state) => state.pendingLessonIds.includes(lessonId ?? ""));
  const pendingScore = useProgressStore((state) => state.progress[lessonId ?? ""]?.quizScore ?? null);
  const insets = useSafeAreaInsets();
  const { scrollY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll();
  const scrollRef = useRef<any>(null);

  const scrollToQuiz = useCallback(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
  }, []);

  // ── Data ────────────────────────────────────────────────────────────────────
  const lesson = lessons.find((l) => l.id === lessonId);
  // Prefer content from DB (Supabase); fallback to bundled for offline / legacy
  const rawContent = lesson?.content ?? getBundledContent(lessonId ?? "");

  const content: LessonContent | null = (() => {
    if (!rawContent) return null;
    if (typeof rawContent !== "string") return rawContent as LessonContent;
    try {
      const parsed = JSON.parse(rawContent);
      if (parsed?.schema_version) return parsed as LessonContent;
    } catch {
      // not JSON — treat as Markdown
    }
    return rawContent;
  })();

  const quizQuestions = lessonId ? (quizzes[lessonId] ?? []) : [];
  const quizVersion = lessonId ? (quizVersions[lessonId] ?? lesson?.version ?? "1") : "1";
  const hasQuiz = quizQuestions.length > 0;

  // Already completed before this session?
  const alreadyCompleted = isCompleted(lessonId ?? "");
  const quizScoreStale = isQuizScoreStale(lessonId ?? "");

  // ── Side effects ────────────────────────────────────────────────────────────

  useEffect(() => {
    if (lesson?.module) setViewedModuleId(lesson.module);
    return () => setViewedModuleId(undefined);
  }, [lesson?.module, setViewedModuleId]);

  useEffect(() => {
    if (lesson?.id && lesson?.module) {
      trackLessonView(lesson.id, lesson.module);
    }
  }, [lesson?.id, lesson?.module, trackLessonView]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (moduleNavTimerRef.current) {
        clearTimeout(moduleNavTimerRef.current);
        moduleNavTimerRef.current = null;
      }
    };
  }, []);

  // ── Helpers ─────────────────────────────────────────────────────────────────

  /** After saving progress, check if this was the last lesson in the module */
  const checkModuleComplete = useCallback(
    (completedLessonId: string) => {
      if (!lesson?.module) return;
      const mod = MODULES.find((m) => m.id === lesson.module);
      if (!mod) return;
      const allDone = mod.lessonIds.every(
        (id) => id === completedLessonId || isCompleted(id),
      );
      if (allDone) {
        if (moduleNavTimerRef.current) {
          clearTimeout(moduleNavTimerRef.current);
        }
        moduleNavTimerRef.current = setTimeout(() => {
          moduleNavTimerRef.current = null;
          if (mountedRef.current) {
            router.replace(`/literacy/module-complete?moduleId=${mod.id}`);
          }
        }, 800);
      }
    },
    [lesson?.module, isCompleted],
  );

  /** Called by LessonQuiz when the user finishes the quiz */
  const handleQuizComplete = useCallback(
    async (score: number, correctCount: number) => {
      if (!lessonId || !lesson?.module) return;

      const passed = score >= 0.5;
      const saved = await saveProgress(lessonId, passed, score, quizVersion);
      if (!saved) {
        showError(
          "Couldn't save progress",
          "Check your connection and try again.",
        );
        return;
      }
      const attemptedAt = new Date().toISOString();
      setLatestQuizAttempt({ score, attemptedAt });
      const userId = useProgressStore.getState().userId;
      if (userId && supabase) {
        await enqueueLiteracyQuizAttempt(userId, { lessonId, quizVersion, score, attemptedAt });
        void useProgressStore.getState().flushPendingProgress();
      }
      trackQuizAttempt(
        lessonId,
        lesson.module,
        correctCount,
        quizQuestions.length,
      );

      if (passed) {
        setLessonMarkedComplete(true);
        showSuccess(
          "Lesson completed!",
          `Quiz score: ${Math.round(score * 100)}%`,
        );
        checkModuleComplete(lessonId);
      } else {
        showError(
          "Not quite there yet",
          "You can review the lesson and try the quiz again.",
        );
      }
    },
    [
      lessonId,
      lesson?.module,
      quizQuestions.length,
      saveProgress,
      trackQuizAttempt,
      quizVersion,
      showSuccess,
      showError,
      checkModuleComplete,
    ],
  );

  /** Called by "Mark as Complete" button (lessons with no quiz) */
  const handleMarkComplete = useCallback(async () => {
    if (!lessonId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const saved = await saveProgress(lessonId, true);
    if (!saved) {
      showError(
        "Couldn't save progress",
        "Check your connection and try again.",
      );
      return;
    }

    if (lesson?.id && lesson?.module) {
      const timeSpentSeconds = Math.floor(
        (Date.now() - lessonStartTime.current) / 1000,
      );
      trackLessonComplete(lesson.id, lesson.module, timeSpentSeconds);
    }

    setLessonMarkedComplete(true);
    showSuccess("Lesson completed!", "Great progress.");
    checkModuleComplete(lessonId);
  }, [
    lessonId,
    lesson?.id,
    lesson?.module,
    saveProgress,
    trackLessonComplete,
    showSuccess,
    showError,
    checkModuleComplete,
  ]);

  // ── Render guards ───────────────────────────────────────────────────────────

  if (!lesson) {
    return (
      <View
        collapsable={usesIOS26NativeHeader() ? false : undefined}
        style={styles.root}>
        {Platform.OS === "ios" ? <StandardHeader title="Lesson not found" leading={<BackButton />} /> : null}
        <View style={styles.notFound}>
          <Text style={styles.notFoundText}>Lesson not found</Text>
          {Platform.OS !== "ios" ? <BackButton /> : null}
        </View>
      </View>
    );
  }

  const isDone = alreadyCompleted || lessonMarkedComplete;

  // ── UI ──────────────────────────────────────────────────────────────────────

  const screenContent = (
    <>
      <StandardHeader centered
        // The full lesson title is the first thing on the page, so the bar names the topic instead.
        title={MODULES.find((m) => m.id === lesson.module)?.title ?? "Lesson"}
        leading={<BackButton />}
        actions={[
          <Pressable
            key="feedback"
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setShowFeedbackModal(true);
            }}
            className="w-10 h-10 rounded-full justify-center items-center bg-emerald-500/10 border border-emerald-500/20 active:bg-emerald-500/20">
            <MessageCircle size={20} color="#10b981" />
          </Pressable>,
        ]}
      />

      <Animated.ScrollView
        ref={scrollRef}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        snapToEnd={false}
        decelerationRate="fast"
        {...getNativeExpandedHeaderSnapProps(expandedHeight)}
        style={[styles.scroll, usesIOS26NativeHeader() ? styles.root : undefined]}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: getStandardHeaderBodyOffsetTop(headerInsetTop),
          },
        ]}
        contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
        <ProgressLoadNotice
          loadStatus={loadStatus}
          loadError={loadError}
          lastLoadedAt={lastLoadedAt}
          onRetry={() => void refetch()}
        />

        {pendingSync ? (
          <Card padding="sm" className="w-full" accessibilityRole="text">
            <Text className="text-slate-300 text-sm">
              {pendingScore != null
                ? `Your quiz result (${Math.round(pendingScore * 100)}%) is saved on this device and will sync when you're back online.`
                : "Your progress is saved on this device and will sync when you're back online."}
            </Text>
          </Card>
        ) : null}

        {/* Lesson header */}
        <View style={styles.lessonHeader}>
          <Text style={styles.lessonTitle}>{lesson.title}</Text>
          <View style={styles.lessonMeta}>
            <Text style={styles.lessonMetaText}>
              {lesson.duration_minutes} min read, {lesson.difficulty.toLowerCase()}
            </Text>
            {isDone && (
              <>
                <CheckCircle2 size={16} color="#34D399" style={styles.doneIcon} />
                <Text style={[styles.lessonMetaText, styles.doneText]}>
                  Completed
                </Text>
              </>
            )}
          </View>
        </View>

        {/* Lesson content */}
        <View style={styles.contentWrap}>
          <LessonContentRenderer content={content} />
        </View>

        {/* Quiz section */}
        <View style={styles.quizSection}>
          {hasQuiz ? (
            isDone ? (
              // Already completed — show a compact "retake" option
              <Text style={styles.quizNote}>
                {quizScoreStale
                  ? "This lesson has changed since you took the quiz. Retake it to update your score."
                  : "You have completed this quiz. You can retake it any time."}
              </Text>
            ) : null
          ) : null}

          {hasQuiz && (
            <LessonQuiz
              lessonId={lessonId ?? ""}
              questions={quizQuestions}
              onComplete={handleQuizComplete}
              onStartQuiz={scrollToQuiz}
            />
          )}
          {latestQuizAttempt && lesson && <QuizAttemptInsights lessonId={lessonId ?? ""} quizVersion={quizVersion} score={latestQuizAttempt.score} attemptedAt={latestQuizAttempt.attemptedAt} userId={useProgressStore.getState().userId} />}

          {!hasQuiz && !isDone && (
            <PrimaryButton onPress={handleMarkComplete}>
              Mark as complete
            </PrimaryButton>
          )}

          {!hasQuiz && isDone && (
            <View style={styles.completed}>
              <CheckCircle2 size={20} color="#34D399" />
              <Text style={styles.completedText}>Lesson completed</Text>
            </View>
          )}
        </View>
      </Animated.ScrollView>

      {/* Feedback modal */}
      <LessonFeedbackModal
        lessonId={lesson.id}
        lessonTitle={lesson.title}
        visible={showFeedbackModal}
        onClose={() => setShowFeedbackModal(false)}
      />
    </>
  );

  return usesIOS26NativeHeader()
    ? screenContent
    : <View style={styles.root}>{screenContent}</View>;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000000",
  },
  nav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
  },
  feedbackBtn: {
    padding: 8,
    borderRadius: 30,
    backgroundColor: "rgba(30,41,59,0.6)",
  },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 60,
  },

  lessonHeader: { gap: 6, marginBottom: 20 },
  lessonTitle: { color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 28, lineHeight: 35 },
  lessonMeta: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  lessonMetaText: { color: "#94A3B8", fontFamily: "Figtree-Regular", fontSize: 15, lineHeight: 21 },
  doneIcon: { marginLeft: 8 },
  doneText: { color: "#34D399", fontFamily: "Figtree-Medium" },

  // Content
  contentWrap: {
    marginBottom: 8,
  },

  quizSection: { marginTop: 24, gap: 16 },
  quizNote: { color: "#94A3B8", fontFamily: "Figtree-Regular", fontSize: 15, lineHeight: 22 },
  completed: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 12 },
  completedText: { color: "#34D399", fontFamily: "Figtree-Medium", fontSize: 16 },

  // Not found
  notFound: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  notFoundText: {
    fontSize: 15,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
  },
});
