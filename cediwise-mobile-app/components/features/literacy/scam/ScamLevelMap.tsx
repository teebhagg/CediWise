import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { isLevelUnlocked, SCAM_PASS_SCORE, starsFor, type ScamBest, type ScamLevel } from "@/constants/scamGame";
import * as Haptics from "expo-haptics";
import { Check, ChevronRight, Lock, PhoneIncoming } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";

import { SignalBars } from "./SignalBars";
import { c, card, font } from "./theme";

type Props = { levels: ScamLevel[]; best: ScamBest; onPick: (level: ScamLevel) => void; onCall: () => void };

export function ScamLevelMap({ levels, best, onPick, onCall }: Props) {
  const open = levels.filter((level) => isLevelUnlocked(level.id, best));
  // The furthest open level that is still unpassed; once all are passed, the last one.
  const current = open.find((level) => (best[level.id] ?? 0) < SCAM_PASS_SCORE) ?? open[open.length - 1];
  const bars = levels.reduce((sum, level) => sum + starsFor(best[level.id] ?? 0), 0);

  return (
    <View style={styles.stack}>
      <View style={styles.intro}>
        <Text style={styles.title} accessibilityRole="header">Catch the trick before it reaches you</Text>
        <Text style={styles.sub}>{bars} of {levels.length * 3} signal bars earned</Text>
      </View>

      <View style={styles.path}>
        {levels.map((level, index) => {
          const unlocked = isLevelUnlocked(level.id, best);
          const score = best[level.id];
          const passed = (score ?? 0) >= SCAM_PASS_SCORE;
          const isCurrent = level.id === current.id;
          const previous = levels[index - 1]?.name;
          return (
            <Pressable
              key={level.id}
              accessibilityRole="button"
              accessibilityState={{ disabled: !unlocked }}
              accessibilityLabel={unlocked ? `Level ${level.id}, ${level.name}` : `${level.name}, locked. Pass ${previous} to open it.`}
              disabled={!unlocked}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                onPick(level);
              }}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
              <View style={styles.rail}>
                <View style={[styles.link, index === 0 && styles.hidden, unlocked && styles.linkOn]} />
                <View style={[styles.node, passed && styles.nodePassed, isCurrent && !passed && styles.nodeCurrent]}>
                  {passed ? (
                    <Check size={18} color={c.onAccent} strokeWidth={3} />
                  ) : unlocked ? (
                    <Text style={styles.nodeText}>{level.id}</Text>
                  ) : (
                    <Lock size={14} color={c.muted} />
                  )}
                </View>
                <View style={[styles.link, index === levels.length - 1 && styles.hidden, passed && styles.linkOn]} />
              </View>
              <View style={styles.text}>
                <Text style={[styles.name, !unlocked && styles.dim]}>{level.name}</Text>
                <Text style={styles.tagline}>{level.tagline}</Text>
              </View>
              {score !== undefined ? (
                <View style={styles.result}>
                  <SignalBars count={starsFor(score)} />
                  <Text style={styles.score}>{score}/10</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <PrimaryButton onPress={() => onPick(current)}>{`Play ${current.name}`}</PrimaryButton>

      {/* Its own card, off the path: always open, never scored. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="The Call: ten warning signs on a phone call"
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onCall();
        }}
        style={({ pressed }) => [styles.call, pressed && styles.rowPressed]}>
        <View style={styles.callIcon}>
          <PhoneIncoming size={22} color={c.accent} />
        </View>
        <View style={styles.text}>
          <Text style={styles.name}>The Call</Text>
          <Text style={styles.tagline}>10 tricks a stranger on the phone may try</Text>
        </View>
        <ChevronRight size={20} color={c.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 24 },
  intro: { gap: 8, paddingHorizontal: 4 },
  title: { color: c.ink, fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontFamily: font.bold },
  sub: { color: c.muted, fontSize: 15, fontFamily: font.regular },
  path: { ...card, paddingVertical: 10, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18, minHeight: 76 },
  rowPressed: { backgroundColor: c.raised },
  rail: { width: 36, alignSelf: "stretch", alignItems: "center" },
  link: { flex: 1, width: 2, backgroundColor: c.line },
  linkOn: { backgroundColor: c.accent },
  hidden: { opacity: 0 },
  node: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.raised },
  nodePassed: { backgroundColor: c.accent },
  nodeCurrent: { borderWidth: 2, borderColor: c.accent },
  nodeText: { color: c.ink, fontSize: 15, fontFamily: font.bold },
  text: { flex: 1, gap: 2, paddingVertical: 12 },
  name: { color: c.ink, fontSize: 18, fontFamily: font.bold },
  dim: { color: c.muted },
  tagline: { color: c.muted, fontSize: 13, lineHeight: 18, fontFamily: font.regular },
  call: { ...card, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18, paddingVertical: 6 },
  callIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.raised },
  result: { alignItems: "flex-end", gap: 4 },
  score: { color: c.muted, fontSize: 12, fontFamily: font.medium, fontVariant: ["tabular-nums"] },
});
