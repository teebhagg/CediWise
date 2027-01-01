/**
 * LessonQuiz — orchestrator for the end-of-lesson quiz
 *
 * FR-QZ-020: presents 3–5 questions at the end of every lesson
 * FR-QZ-021: score + tier message after all questions
 * FR-QZ-022: review nudge for <60% (non-forced)
 * FR-QZ-023: records best score and most recent score
 *
 * Flow:
 *   IDLE → (user taps "Start Quiz") → QUESTION[0..n-1] → RESULTS
 *   RESULTS → retry → QUESTION[0]  (reset state)
 *   RESULTS → continue → parent onComplete()
 */

import { QuizCard } from "@/components/features/literacy/quiz/QuizCard";
import { QuizResults } from "@/components/features/literacy/quiz/QuizResults";
import type { QuizQuestion } from "@/types/literacy";
import * as Haptics from "expo-haptics";
import React, { useCallback, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";

type QuizState = "idle" | "active" | "results";

type Props = {
  lessonId: string;
  questions: QuizQuestion[];
  onComplete: (score: number, correctCount: number) => void;
  onStartQuiz?: () => void;
};

function shuffleOptions(q: QuizQuestion): QuizQuestion {
  const correct = q.options[q.correctIndex];
  const shuffled = [...q.options].sort(() => Math.random() - 0.5);
  const newIndex = shuffled.indexOf(correct);
  return { ...q, options: shuffled, correctIndex: newIndex };
}

export function LessonQuiz({ lessonId, questions, onComplete, onStartQuiz }: Props) {
  const [quizState, setQuizState] = useState<QuizState>("idle");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [shuffled, setShuffled] = useState<QuizQuestion[] | null>(null);

  const activeQuestions = shuffled ?? questions;

  const handleAnswered = useCallback((_correct: boolean, _firstAttempt: boolean) => {
    if (_correct) {
      setCorrectCount((c) => c + 1);
    }
  }, []);

  const handleNext = useCallback(() => {
    if (currentIndex < activeQuestions.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      setQuizState("results");
    }
  }, [currentIndex, activeQuestions.length]);

  const handleRetry = useCallback(() => {
    setShuffled(questions.map(shuffleOptions));
    setCurrentIndex(0);
    setCorrectCount(0);
    setQuizState("active");
  }, [questions]);

  const handleContinue = useCallback(() => {
    const score = activeQuestions.length > 0 ? correctCount / activeQuestions.length : 0;
    onComplete(score, correctCount);
  }, [correctCount, activeQuestions.length, onComplete]);

  const startQuiz = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setShuffled(questions.map(shuffleOptions));
    setCurrentIndex(0);
    setCorrectCount(0);
    setQuizState("active");
    onStartQuiz?.();
  }, [questions, onStartQuiz]);

  // ── IDLE STATE ──────────────────────────────────────────────────────────────
  if (quizState === "idle") {
    return (
      <Card style={styles.idleCard}>
        <Text style={styles.idleTitle}>Lesson quiz</Text>
        <Text style={styles.idleSubtitle}>
          {questions.length} question{questions.length !== 1 ? "s" : ""} on what you just read. You can try as many times as you like.
        </Text>
        <PrimaryButton onPress={startQuiz}>Start quiz</PrimaryButton>
      </Card>
    );
  }

  // ── RESULTS STATE ───────────────────────────────────────────────────────────
  if (quizState === "results") {
    return (
      <QuizResults
        correctCount={correctCount}
        totalCount={activeQuestions.length}
        onRetry={handleRetry}
        onContinue={handleContinue}
      />
    );
  }

  // ── ACTIVE STATE ────────────────────────────────────────────────────────────
  const currentQuestion = activeQuestions[currentIndex];
  if (!currentQuestion) return null;

  return (
    <QuizCard
      key={`${lessonId}-q${currentIndex}-${shuffled ? "s" : "u"}`}
      question={currentQuestion}
      questionNumber={currentIndex + 1}
      totalQuestions={activeQuestions.length}
      onAnswered={handleAnswered}
      onNext={handleNext}
      isLastQuestion={currentIndex === activeQuestions.length - 1}
    />
  );
}

const styles = StyleSheet.create({
  idleCard: { gap: 8 },
  idleTitle: { color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 20, lineHeight: 27 },
  idleSubtitle: { marginBottom: 12, color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 15, lineHeight: 22 },
});
