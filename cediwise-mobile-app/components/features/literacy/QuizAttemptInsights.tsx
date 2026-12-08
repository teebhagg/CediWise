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
  return <View className="mt-3 gap-2">
    <Text accessibilityLiveRegion="polite" className="text-slate-300 text-sm">{trend ? `Compared with your previous attempt on this quiz version: ${trend.direction} by ${trend.points} percentage points.` : historyStatus === "loading" ? "Checking your previous attempts…" : historyStatus === "unavailable" ? "Your previous quiz attempts are unavailable right now." : "Take this quiz again to see how your score changes. Results from different quiz versions are not compared."}</Text>
    <Pressable accessibilityRole="button" onPress={() => router.push(`/literacy/scoreboard?lessonId=${lessonId}&version=${quizVersion}`)}><Text className="text-amber-300 text-sm">See anonymous cohort percentile</Text></Pressable>
  </View>;
}
