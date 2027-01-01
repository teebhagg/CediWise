import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { getQuizTrend } from "@/utils/quizTrend";
import { supabase } from "@/utils/supabase";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { loadPreviousAttemptState } from "@/utils/literacyAttemptQueryState";

export function QuizAttemptInsights({ lessonId, quizVersion, score, attemptedAt, userId }: { lessonId: string; quizVersion: string; score: number; attemptedAt: string; userId: string | null }) {
  const [previous, setPrevious] = useState<number | null>(null);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "loaded" | "unavailable">("loading");
  useEffect(() => {
    let active = true;
    setHistoryStatus("loading");
    setPrevious(null);
    if (!supabase || !userId) { setHistoryStatus("unavailable"); return () => { active = false; }; }
    const client = supabase;
    void loadPreviousAttemptState(() => client.from("user_lesson_quiz_attempts").select("score,attempted_at")
      .eq("user_id", userId).eq("lesson_id", lessonId).eq("quiz_version", quizVersion).lt("attempted_at", attemptedAt)
      .order("attempted_at", { ascending: false }).limit(1))
      .then(({ previousScore, status }) => { if (active) { setPrevious(previousScore); setHistoryStatus(status); } });
    return () => { active = false; };
  }, [lessonId, quizVersion, userId, score, attemptedAt]);
  const trend = previous === null ? null : getQuizTrend(previous, score);
  const message = trend
    ? trend.direction === "same" ? "The same as your last attempt." : `${trend.points} points ${trend.direction} than your last attempt.`
    : historyStatus === "loading" ? "Checking your last attempt…"
    : historyStatus === "unavailable" ? "We couldn’t load your last attempt."
    : "Take this quiz again to see how your score changes.";
  return (
    <View style={{ marginTop: 12 }}>
      <Text accessibilityLiveRegion="polite" style={projectStyles.small}>{message}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/literacy/scoreboard?lessonId=${lessonId}&version=${quizVersion}`)}
        style={projectStyles.linkRow}
      >
        <Text style={projectStyles.link}>Compare with other learners</Text>
      </Pressable>
    </View>
  );
}
