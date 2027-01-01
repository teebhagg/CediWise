/**
 * QuizCard — single-question interactive component
 *
 * FR-QZ-010: immediate correct/incorrect feedback on answer selection
 * FR-QZ-002: explanation always shown after answering
 * FR-QZ-013: "Did you know?" shown only on correct first-attempt
 * FR-ACC-006: icon (✓/✗) accompanies colour — never colour alone
 */

import { PrimaryButton } from "@/components/PrimaryButton";
import { radius } from "@/constants/radius";
import type { QuizQuestion } from "@/types/literacy";
import * as Haptics from "expo-haptics";
import { CheckCircle2, XCircle } from "lucide-react-native";
import React, { memo, useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const OPTION_LETTERS = ["A", "B", "C", "D"];
/** One short fade tells the reader something new appeared; nothing slides or bounces. */
const appear = FadeIn.duration(180).easing(Easing.out(Easing.cubic));

type OptionState = "idle" | "selected" | "correct" | "wrong" | "reveal_correct";

type Props = {
  question: QuizQuestion;
  questionNumber: number;
  totalQuestions: number;
  onAnswered: (correct: boolean, firstAttempt: boolean) => void;
  onNext: () => void;
  isLastQuestion: boolean;
};

export const QuizCard = memo(function QuizCard({
  question,
  questionNumber,
  totalQuestions,
  onAnswered,
  onNext,
  isLastQuestion,
}: Props) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [wasFirstAttempt, setWasFirstAttempt] = useState(true);

  const shakeValue = useSharedValue(0);

  const handleOptionPress = useCallback(
    (idx: number) => {
      if (isAnswered) return;

      const isCorrect = idx === question.correctIndex;

      if (isCorrect) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setSelectedIndex(idx);
        setIsAnswered(true);
        onAnswered(true, wasFirstAttempt);
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        // Shake animation for wrong answer
        shakeValue.value = withSequence(
          withTiming(-6, { duration: 60 }),
          withTiming(6, { duration: 60 }),
          withTiming(-6, { duration: 60 }),
          withTiming(0, { duration: 60 })
        );
        setSelectedIndex(idx);
        setIsAnswered(true);
        setWasFirstAttempt(false);
        onAnswered(false, wasFirstAttempt);
      }
    },
    [isAnswered, question.correctIndex, onAnswered, wasFirstAttempt, shakeValue]
  );

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeValue.value }],
  }));

  const isCorrectAnswer = isAnswered && selectedIndex === question.correctIndex;
  const showDyk =
    isAnswered && isCorrectAnswer && wasFirstAttempt && question.did_you_know;

  function getOptionState(idx: number): OptionState {
    if (!isAnswered) {
      return selectedIndex === idx ? "selected" : "idle";
    }
    if (idx === question.correctIndex) return "correct";
    if (idx === selectedIndex) return "wrong";
    return "idle";
  }

  return (
    <Animated.View entering={appear} style={styles.card}>
      {/* Progress pip row */}
      <View style={styles.progressRow}>
        {Array.from({ length: totalQuestions }).map((_, i) => (
          <View
            key={i}
            style={[styles.pip, i < questionNumber && styles.pipDone]}
          />
        ))}
      </View>

      {/* Question number */}
      <Text style={styles.questionMeta}>
        Question {questionNumber} of {totalQuestions}
      </Text>

      {/* Question text */}
      <Animated.View style={shakeStyle}>
        <Text style={styles.questionText}>{question.question}</Text>
      </Animated.View>

      {/* Options */}
      <View style={styles.optionsContainer}>
        {question.options.map((opt, idx) => {
          const state = getOptionState(idx);
          return (
            <OptionRow
              key={idx}
              letter={OPTION_LETTERS[idx]}
              text={opt}
              state={state}
              onPress={() => handleOptionPress(idx)}
              isUserSelected={selectedIndex === idx}
              isAnswered={isAnswered}
            />
          );
        })}
      </View>

      {/* Explanation — shown after answering */}
      {isAnswered && (
        <Animated.View
          entering={appear}
          style={styles.explanationCard}
        >
          <View style={styles.explanationHeader}>
            {isCorrectAnswer ? (
              <CheckCircle2 size={18} color="#34D399" />
            ) : (
              <XCircle size={18} color="#FCA5A5" />
            )}
            <Text
              style={[
                styles.explanationLabel,
                { color: isCorrectAnswer ? "#34D399" : "#FCA5A5" },
              ]}
            >
              {isCorrectAnswer ? "Correct" : "Not quite"}
            </Text>
          </View>
          <Text style={styles.explanationText}>{question.explanation}</Text>
          {question.source && (
            <Text style={styles.sourceText}>Source: {question.source.label}</Text>
          )}
        </Animated.View>
      )}

      {/* Did You Know — only on correct first-attempt */}
      {showDyk && (
        <Animated.View
          entering={appear}
          style={styles.dykCard}
        >
          <Text style={styles.dykLabel}>Did you know?</Text>
          <Text style={styles.dykText}>{question.did_you_know}</Text>
        </Animated.View>
      )}

      {/* Next / See Results button — appears after answering */}
      {isAnswered && (
        <Animated.View entering={appear}>
          <PrimaryButton
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onNext();
            }}
          >
            {isLastQuestion ? "See my score" : "Next question"}
          </PrimaryButton>
        </Animated.View>
      )}
    </Animated.View>
  );
});

// ─── Option Row ───────────────────────────────────────────────────────────────

type OptionRowProps = {
  letter: string;
  text: string;
  state: OptionState;
  onPress: () => void;
  isUserSelected: boolean;
  isAnswered: boolean;
};

const OptionRow = memo(function OptionRow({
  letter,
  text,
  state,
  onPress,
  isUserSelected,
  isAnswered,
}: OptionRowProps) {
  const a11yLabel = useMemo(() => {
    const base = `Option ${letter}. ${text}`;
    if (!isAnswered || (state !== "correct" && state !== "wrong")) {
      return base;
    }
    if (state === "wrong") return `${base}. Incorrect.`;
    return `${base}. ${isUserSelected ? "Correct." : "Correct answer."}`;
  }, [letter, text, isAnswered, state, isUserSelected]);
  return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityState={{
          selected: isUserSelected,
        }}
        hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
        style={({ pressed }) => [
          styles.option,
          state === "correct" && styles.optionCorrect,
          state === "wrong" && styles.optionWrong,
          state === "selected" && styles.optionSelected,
          pressed && styles.optionPressed,
        ]}
      >
        <View style={styles.letterBadge}>
          {state === "correct" ? (
            <CheckCircle2 size={24} color="#34D399" />
          ) : state === "wrong" ? (
            <XCircle size={24} color="#FCA5A5" />
          ) : (
            <Text style={styles.optionLetter}>{letter}</Text>
          )}
        </View>

        {/* Option text */}
        <Text
          style={[
            styles.optionText,
            state === "correct" && styles.optionTextCorrect,
            state === "wrong" && styles.optionTextWrong,
          ]}
        >
          {text}
        </Text>
      </Pressable>
  );
});

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  card: { gap: 16 },

  progressRow: { flexDirection: "row", gap: 6 },
  pip: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "#334155" },
  pipDone: { backgroundColor: "#10B981" },

  questionMeta: { color: "#94A3B8", fontFamily: "Figtree-Regular", fontSize: 14, lineHeight: 20 },
  questionText: { marginTop: -10, color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 20, lineHeight: 27 },

  optionsContainer: { gap: 10 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  optionPressed: { transform: [{ scale: 0.98 }] },
  optionSelected: { borderColor: "rgba(16,185,129,0.5)" },
  optionCorrect: { borderColor: "rgba(16,185,129,0.5)", backgroundColor: "rgba(16,185,129,0.15)" },
  optionWrong: { borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.1)" },
  letterBadge: { width: 24, height: 24, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  optionLetter: { color: "#94A3B8", fontFamily: "Figtree-Bold", fontSize: 15 },
  optionText: { flex: 1, minWidth: 0, color: "#E2E8F0", fontFamily: "Figtree-Regular", fontSize: 16, lineHeight: 23 },
  optionTextCorrect: { fontFamily: "Figtree-Medium" },
  optionTextWrong: { color: "#CBD5E1" },

  explanationCard: { gap: 6 },
  explanationHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  explanationLabel: { fontFamily: "Figtree-Bold", fontSize: 16, lineHeight: 23 },
  explanationText: { color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 15, lineHeight: 23 },
  sourceText: { marginTop: 2, color: "#94A3B8", fontFamily: "Figtree-Regular", fontSize: 13, lineHeight: 18 },

  dykCard: { gap: 4 },
  dykLabel: { color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 15, lineHeight: 22 },
  dykText: { color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 15, lineHeight: 23 },
});
