import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SCAM_PASS_SCORE, starsFor, type ScamLevel } from "@/constants/scamGame";
import type { ScamAnswerRecord } from "@/utils/scamGameRuns";
import { ShieldAlert, ShieldCheck } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { ScoreStory } from "./ScoreStory";
import { SignalBars } from "./SignalBars";
import { c, card, easeOut, font } from "./theme";

type Props = {
  level: ScamLevel;
  levels: ScamLevel[];
  answers: ScamAnswerRecord[];
  onReplay: () => void;
  onNext: (level: ScamLevel) => void;
  onLevels: () => void;
};

export function ScamResults({ level, levels, answers, onReplay, onNext, onLevels }: Props) {
  const score = answers.filter((answer) => answer.correct).length;
  const passed = score >= SCAM_PASS_SCORE;
  const next = levels.find((candidate) => candidate.id === level.id + 1);
  const missed = level.scenarios.filter((scenario) => answers.some((a) => a.q === scenario.id && !a.correct));

  return (
    <View style={styles.stack}>
      <ScoreStory score={score} passed={passed} />
      <Animated.View entering={FadeInDown.duration(260).easing(easeOut)} style={styles.summary}>
        <Text style={styles.score} accessibilityLabel={`${score} out of 10`}>
          {score}
          <Text style={styles.outOf}>/10</Text>
        </Text>
        <View style={styles.answers} importantForAccessibility="no-hide-descendants">
          {answers.map((answer) => (
            <View key={answer.q} style={[styles.dot, { backgroundColor: answer.correct ? c.accent : c.danger }]} />
          ))}
        </View>
        <View style={styles.headlineRow}>
          <SignalBars count={starsFor(score)} size={22} />
          <Text style={styles.headline}>{score === 10 ? "Flawless" : passed ? "Level passed" : "Not yet"}</Text>
        </View>
        <Text style={styles.sub}>
          {passed
            ? next ? `${next.name} is now open.` : "You finished every level. Stay woke."
            : `You need ${SCAM_PASS_SCORE} to pass ${level.name}. See what slipped through below.`}
        </Text>
      </Animated.View>

      <View style={styles.actions}>
        {passed && next ? (
          <PrimaryButton onPress={() => onNext(next)}>{`Play ${next.name}`}</PrimaryButton>
        ) : (
          <PrimaryButton onPress={onReplay}>Play again</PrimaryButton>
        )}
        <SecondaryButton onPress={onLevels}>All levels</SecondaryButton>
      </View>

      {missed.length ? (
        <View style={styles.missedBlock}>
          <Text style={styles.missedTitle}>What slipped through</Text>
          <View style={styles.missed}>
            {missed.map((scenario, index) => {
              const Icon = scenario.verdict === "scam" ? ShieldAlert : ShieldCheck;
              return (
                <View key={scenario.id} style={[styles.miss, index > 0 && styles.divider]}>
                  <Icon size={20} color={scenario.verdict === "scam" ? c.danger : c.accent} />
                  <View style={styles.missText}>
                    <Text style={styles.missLabel}>{scenario.label}: {scenario.verdict === "scam" ? "a scam" : "real"}</Text>
                    <Text style={styles.missClue}>{scenario.clue}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
      <Text style={styles.footer}>When unsure, do not pay, tap or share. Check your own balance and contact your provider.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 24 },
  summary: { ...card, padding: 24, alignItems: "center", gap: 14 },
  score: { color: c.ink, fontSize: 88, lineHeight: 94, letterSpacing: -3, fontFamily: font.bold, fontVariant: ["tabular-nums"] },
  outOf: { color: c.muted, fontSize: 28, letterSpacing: 0, fontFamily: font.medium },
  answers: { flexDirection: "row", gap: 7 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  headlineRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 },
  headline: { color: c.ink, fontSize: 22, fontFamily: font.bold },
  sub: { color: c.muted, fontSize: 15, lineHeight: 21, textAlign: "center", fontFamily: font.regular },
  actions: { gap: 10 },
  missedBlock: { gap: 10 },
  missedTitle: { color: c.ink, fontSize: 18, fontFamily: font.bold, paddingHorizontal: 4 },
  missed: { ...card, paddingHorizontal: 20, paddingVertical: 4 },
  miss: { flexDirection: "row", gap: 14, paddingVertical: 16 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  missText: { flex: 1, gap: 4 },
  missLabel: { color: c.ink, fontSize: 15, fontFamily: font.bold },
  missClue: { color: c.body, fontSize: 14, lineHeight: 20, fontFamily: font.regular },
  footer: { color: c.muted, fontSize: 13, lineHeight: 19, textAlign: "center", fontFamily: font.regular, paddingHorizontal: 12 },
});
