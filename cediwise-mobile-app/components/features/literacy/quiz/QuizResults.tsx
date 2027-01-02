/**
 * QuizResults — end-of-quiz score panel
 *
 * FR-QZ-021: score display with tier-based message (Excellent / Good / Review)
 * FR-QZ-022: the under-60% message suggests a second read, without forcing it
 */

import { Kwadwo } from "@/components/mascot/Kwadwo";
import type { KwadwoMood } from "@/components/mascot/kwadwoPoses";
import { useKwadwoReaction } from "@/components/mascot/useKwadwoReaction";
import { SCORE_TIERS, getScoreTier, type ScoreTierKey } from "@/constants/quizzes";
import * as Haptics from "expo-haptics";
import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";

const TIER_MOOD: Record<ScoreTierKey, KwadwoMood> = {
  excellent: "happy",
  good: "happy",
  review: "encourage",
};
/** Kwadwo reacts as the score bar finishes filling. */
const REVEAL_MS = 1100;

type Props = {
  correctCount: number;
  totalCount: number;
  onRetry: () => void;
  onContinue: () => void;
};

export function QuizResults({ correctCount, totalCount, onRetry, onContinue }: Props) {
  const score = totalCount > 0 ? correctCount / totalCount : 0;
  const tier = getScoreTier(score);
  const tierInfo = SCORE_TIERS[tier];

  const mood = useKwadwoReaction("thinking", TIER_MOOD[tier], REVEAL_MS);

  const barProgress = useSharedValue(0);
  useEffect(() => {
    Haptics.notificationAsync(
      score >= 0.8
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Warning
    );
    barProgress.value = withDelay(
      300,
      withTiming(score, { duration: 900, easing: Easing.out(Easing.quad) })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- animation runs once on mount
  }, []);

  const barStyle = useAnimatedStyle(() => ({
    width: `${barProgress.value * 100}%`,
  }));

  const scorePercent = Math.round(score * 100);

  return (
    <Card style={styles.card}>
      <Kwadwo mood={mood} size={128} />

      <View style={styles.summary}>
        <Text style={styles.title}>{tierInfo.label}</Text>
        <Text style={styles.score}>
          {correctCount} of {totalCount} correct ({scorePercent}%)
        </Text>
      </View>

      <View style={styles.progressTrack}>
        <Animated.View style={[styles.progressFill, { backgroundColor: tierInfo.color }, barStyle]} />
      </View>

      <Text style={styles.message}>{tierInfo.message}</Text>

      <View style={styles.actions}>
        <PrimaryButton
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onContinue();
          }}
        >
          Continue
        </PrimaryButton>
        <SecondaryButton
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onRetry();
          }}
        >
          Try again
        </SecondaryButton>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: "center", gap: 16 },
  summary: { alignItems: "center", gap: 2 },
  title: { color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 22, lineHeight: 29 },
  score: { color: "#CBD5E1", fontFamily: "Figtree-Medium", fontSize: 16, lineHeight: 23 },
  progressTrack: { width: "100%", height: 6, borderRadius: 3, backgroundColor: "#334155", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 3 },
  message: { color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 15, lineHeight: 22, textAlign: "center" },
  actions: { width: "100%", gap: 10, marginTop: 4 },
});
