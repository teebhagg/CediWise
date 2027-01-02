import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import type { ScamChannel, ScamLevel, ScamVerdict } from "@/constants/scamGame";
import type { ScamAnswerRecord } from "@/utils/scamGameRuns";
import * as Haptics from "expo-haptics";
import { Mail, MessageCircle, MessageSquareText, Phone, ShieldAlert, ShieldCheck, Users } from "lucide-react-native";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, useReducedMotion, ZoomIn } from "react-native-reanimated";

import { MessageStory } from "./MessageStory";
import { storyFor } from "./messageStories";
import { c, capsule, card, easeOut, font } from "./theme";
import { VerdictMark } from "./VerdictMark";

const CHANNELS: Record<ScamChannel, { label: string; Icon: typeof Phone }> = {
  sms: { label: "Text message", Icon: MessageSquareText },
  call: { label: "Phone call", Icon: Phone },
  chat: { label: "Chat", Icon: MessageCircle },
  email: { label: "Email", Icon: Mail },
  social: { label: "Social media", Icon: Users },
};

type Props = {
  level: ScamLevel;
  topInset: number;
  bottomInset: number;
  onFinish: (answers: ScamAnswerRecord[], durationMs: number) => void;
};

export function ScamPlay({ level, topInset, bottomInset, onFinish }: Props) {
  const reduceMotion = useReducedMotion();
  const [answers, setAnswers] = useState<ScamAnswerRecord[]>([]);
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<ScamVerdict | null>(null);
  const [startedAt] = useState(() => Date.now());
  const shownAt = useRef(Date.now());

  const item = level.scenarios[index];
  const correct = choice === item.verdict;
  const scam = item.verdict === "scam";
  const tint = scam ? c.danger : c.accent;
  const { Icon, label } = CHANNELS[item.channel];
  const story = storyFor(item.id, item.message);
  const last = index === level.scenarios.length - 1;

  const choose = (next: ScamVerdict) => {
    if (choice) return;
    const right = next === item.verdict;
    setChoice(next);
    setAnswers((list) => [...list, { q: item.id, label: item.label, correct: right, ms: Date.now() - shownAt.current }]);
    Haptics.notificationAsync(
      right ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
  };

  const advance = () => {
    if (last) {
      onFinish(answers, Date.now() - startedAt);
      return;
    }
    setChoice(null);
    setIndex((value) => value + 1);
    shownAt.current = Date.now();
  };

  return (
    <View style={[styles.screen, { paddingTop: topInset }]}>
      <View style={styles.progress} accessible accessibilityLabel={`Question ${index + 1} of ${level.scenarios.length}`}>
        {level.scenarios.map((scenario, i) => (
          <View
            key={scenario.id}
            style={[
              styles.segment,
              answers[i] ? { backgroundColor: answers[i].correct ? c.accent : c.danger } : i === index && styles.segmentNow,
            ]}
          />
        ))}
      </View>

      <ScrollView contentContainerStyle={[styles.thread, story && styles.storyThread]} showsVerticalScrollIndicator={false}>
        <Animated.View key={item.id} entering={FadeInDown.duration(240).easing(easeOut)} style={[styles.message, story && styles.storyMessage]}>
          {story ? <MessageStory story={story} channel={item.channel} revealed={choice !== null} scam={scam} correct={correct} /> : null}
          <View style={story ? styles.storySender : styles.sender}>
            {/* The story takes the avatar's place, so the stamp still fits above the answer. */}
            {story ? null : (
              <View style={styles.avatar}>
                <Icon size={22} color={c.body} />
              </View>
            )}
            <Text style={styles.senderName}>{item.sender}</Text>
            <Text style={styles.channel}>{label}</Text>
          </View>
          {/* A story is tall, so its context makes room for the answer. */}
          {item.context && !(story && choice) ? <Text style={styles.context}>{item.context}</Text> : null}
          <View>
            <View style={[styles.bubble, story && styles.storyBubble]}>
              <Text style={[styles.bubbleText, story && styles.storyText]}>{item.message}</Text>
            </View>
            {choice ? (
              // The answer lands on the message itself, like a rubber stamp.
              <Animated.View
                entering={reduceMotion ? FadeIn.duration(150) : ZoomIn.springify().damping(20).stiffness(220)}
                style={styles.stampSlot}
                pointerEvents="none">
                <View style={[styles.stamp, { borderColor: tint }]}>
                  <Text style={[styles.stampText, { color: tint }]}>{scam ? "SCAM" : "REAL"}</Text>
                </View>
              </Animated.View>
            ) : null}
          </View>
        </Animated.View>
      </ScrollView>

      <View style={{ paddingBottom: bottomInset + 12 }}>
        {choice === null ? (
          <View style={styles.choices}>
            <Choice label="Real" tint={c.accent} Icon={ShieldCheck} onPress={() => choose("genuine")} />
            <Choice label="Scam" tint={c.danger} Icon={ShieldAlert} onPress={() => choose("scam")} />
          </View>
        ) : (
          <Animated.View entering={FadeInDown.duration(220).easing(easeOut)} accessibilityLiveRegion="polite" style={styles.answer}>
            <View style={styles.verdict}>
              <VerdictMark key={item.id} correct={correct} />
              <Text style={[styles.answerTitle, { color: correct ? c.accent : c.danger }]}>
                {correct ? "Spot on" : "Caught out"}. {scam ? "It is a scam." : "It is real."}
              </Text>
            </View>
            <Text style={styles.clue}>{item.clue}</Text>
            <PrimaryButton onPress={advance}>{last ? "See my score" : "Next message"}</PrimaryButton>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

function Choice({ label, tint, Icon, onPress }: { label: string; tint: string; Icon: typeof Phone; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.choicePressed]}>
      <Icon size={22} color={tint} />
      <Text style={styles.choiceText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  progress: { flexDirection: "row", gap: 4 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: c.line },
  segmentNow: { backgroundColor: c.muted },
  thread: { flexGrow: 1, justifyContent: "center", paddingVertical: 24 },
  message: { gap: 16 },
  sender: { alignItems: "center", gap: 2 },
  storyBubble: { paddingVertical: 14 },
  storyText: { fontSize: 17, lineHeight: 24 },
  storyThread: { paddingTop: 12, paddingBottom: 36 },
  storyMessage: { gap: 10 },
  storySender: { flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 8 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.raised, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  senderName: { color: c.ink, fontSize: 17, fontFamily: font.bold },
  channel: { color: c.muted, fontSize: 13, fontFamily: font.regular },
  context: { color: c.muted, fontSize: 14, lineHeight: 20, textAlign: "center", fontFamily: font.regular, paddingHorizontal: 16 },
  bubble: { backgroundColor: c.raised, borderRadius: 26, borderBottomLeftRadius: 8, borderCurve: "continuous", paddingHorizontal: 20, paddingVertical: 18, marginRight: 24 },
  bubbleText: { color: c.ink, fontSize: 19, lineHeight: 28, fontFamily: font.regular },
  stampSlot: { position: "absolute", right: 4, bottom: -28 },
  stamp: { transform: [{ rotate: "-8deg" }], borderWidth: 3, borderRadius: 12, borderCurve: "continuous", paddingHorizontal: 14, paddingVertical: 4, backgroundColor: "#000000" },
  stampText: { fontSize: 22, letterSpacing: 2, fontFamily: font.bold },
  choices: { flexDirection: "row", gap: 12 },
  choice: { ...capsule, flex: 1, height: 60, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: c.surface },
  choicePressed: { backgroundColor: c.raised, transform: [{ scale: 0.97 }] },
  choiceText: { color: c.ink, fontSize: 18, fontFamily: font.bold },
  answer: { ...card, padding: 20, gap: 10 },
  verdict: { flexDirection: "row", alignItems: "center", gap: 8 },
  answerTitle: { flex: 1, fontSize: 18, fontFamily: font.bold },
  clue: { color: c.body, fontSize: 15, lineHeight: 22, fontFamily: font.regular, marginBottom: 6 },
});
