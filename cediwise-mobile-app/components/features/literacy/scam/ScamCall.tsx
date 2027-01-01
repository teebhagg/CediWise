import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import * as Haptics from "expo-haptics";
import type { CallSign } from "@/constants/scamCalls";
import type { ReportLine } from "@/utils/scamContent";
import { Phone } from "lucide-react-native";
import { useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, useReducedMotion, ZoomIn } from "react-native-reanimated";

import { MessageStory } from "./MessageStory";
import { storyFor } from "./messageStories";
import { c, card, easeOut, font } from "./theme";

type Props = {
  topInset: number;
  bottomInset: number;
  onDone: () => void;
  callSigns: CallSign[];
  reportLines: ReportLine[];
};

/** A walkthrough rather than a quiz: nothing is scored or locked. */
export function ScamCall({ topInset, bottomInset, onDone, callSigns, reportLines }: Props) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const summary = index >= callSigns.length;
  const item = callSigns[Math.min(index, callSigns.length - 1)];
  const story = storyFor(item.id, item.heard);

  if (summary) {
    return (
      <ScrollView
        contentContainerStyle={[styles.summary, { paddingTop: topInset, paddingBottom: bottomInset + 32 }]}
        showsVerticalScrollIndicator={false}>
        <Text style={styles.title} accessibilityRole="header">Hang up, then check</Text>
        <View style={styles.list}>
          {callSigns.map((sign, i) => (
            <View key={sign.id} style={[styles.row, i > 0 && styles.divider]}>
              <Text style={styles.number}>{i + 1}</Text>
              <Text style={styles.rowText}>{sign.sign}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.section}>Report a suspicious call</Text>
        <View style={styles.list}>
          {reportLines.map((line, i) => (
            <Pressable
              key={line.number}
              accessibilityRole="button"
              accessibilityLabel={`Call ${line.name} on ${line.number}`}
              onPress={() => void Linking.openURL(`tel:${line.number}`).catch(() => {})}
              style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { opacity: 0.6 }]}>
              <Phone size={20} color={c.accent} />
              <Text style={styles.rowText}>{line.name}</Text>
              <Text style={styles.dial}>{line.number}</Text>
            </Pressable>
          ))}
        </View>
        <PrimaryButton onPress={onDone}>Done</PrimaryButton>
      </ScrollView>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: topInset }]}>
      <View style={styles.progress} accessible accessibilityLabel={`Sign ${index + 1} of ${callSigns.length}`}>
        {callSigns.map((sign, i) => (
          <View key={sign.id} style={[styles.segment, (i < index || (i === index && revealed)) && { backgroundColor: c.accent }, i === index && !revealed && { backgroundColor: c.muted }]} />
        ))}
      </View>

      <ScrollView contentContainerStyle={[styles.thread, story && styles.storyThread]} showsVerticalScrollIndicator={false}>
        <Animated.View key={item.id} entering={FadeInDown.duration(240).easing(easeOut)} style={[styles.message, story && styles.storyMessage]}>
          {story ? <MessageStory story={story} channel="call" revealed={revealed} scam correct /> : null}
          <View style={story ? styles.storyCaller : styles.caller}>
            {story ? null : (
              <View style={styles.avatar}>
                <Phone size={22} color={c.body} />
              </View>
            )}
            <Text style={styles.callerName}>Unknown number</Text>
            <Text style={styles.channel}>Sign {index + 1} of {callSigns.length}</Text>
          </View>
          <View>
            <View style={[styles.bubble, story && styles.storyBubble]}>
              <Text style={[styles.bubbleText, story && styles.storyText]}>{item.heard}</Text>
            </View>
            {revealed ? (
              <Animated.View
                entering={reduceMotion ? FadeIn.duration(150) : ZoomIn.springify().damping(20).stiffness(220)}
                style={styles.stampSlot}
                pointerEvents="none">
                <View style={styles.stamp}>
                  <Text style={styles.stampText}>RED FLAG</Text>
                </View>
              </Animated.View>
            ) : null}
          </View>
        </Animated.View>

        {revealed ? (
          <Animated.View entering={FadeInDown.duration(220).easing(easeOut)} accessibilityLiveRegion="polite" style={styles.answer}>
            <Text style={styles.sign}>{item.sign}</Text>
            <Text style={styles.why}>{item.why}</Text>
            <Text style={styles.action}>{item.action}</Text>
          </Animated.View>
        ) : null}
      </ScrollView>

      <View style={{ paddingBottom: bottomInset + 12 }}>
        <PrimaryButton
          onPress={() => {
            if (!revealed) {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
              setRevealed(true);
              return;
            }
            setRevealed(false);
            setIndex((value) => value + 1);
          }}>
          {!revealed ? "Show the red flag" : index === callSigns.length - 1 ? "See all ten" : "Next sign"}
        </PrimaryButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  progress: { flexDirection: "row", gap: 4 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: c.line },
  thread: { flexGrow: 1, justifyContent: "center", paddingVertical: 24, gap: 36 },
  message: { gap: 16 },
  storyBubble: { paddingVertical: 14 },
  storyText: { fontSize: 17, lineHeight: 24 },
  storyThread: { paddingVertical: 12, gap: 38 },
  storyMessage: { gap: 10 },
  storyCaller: { flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 8 },
  caller: { alignItems: "center", gap: 2 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.raised, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  callerName: { color: c.ink, fontSize: 17, fontFamily: font.bold },
  channel: { color: c.muted, fontSize: 13, fontFamily: font.regular },
  bubble: { backgroundColor: c.raised, borderRadius: 26, borderBottomLeftRadius: 8, borderCurve: "continuous", paddingHorizontal: 20, paddingVertical: 18, marginRight: 24 },
  bubbleText: { color: c.ink, fontSize: 19, lineHeight: 28, fontFamily: font.regular },
  stampSlot: { position: "absolute", right: 4, bottom: -28 },
  stamp: { transform: [{ rotate: "-8deg" }], borderWidth: 3, borderColor: c.danger, borderRadius: 12, borderCurve: "continuous", paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "#000000" },
  stampText: { color: c.danger, fontSize: 18, letterSpacing: 1.5, fontFamily: font.bold },
  answer: { ...card, padding: 20, gap: 10 },
  sign: { color: c.ink, fontSize: 19, lineHeight: 25, fontFamily: font.bold },
  why: { color: c.body, fontSize: 15, lineHeight: 22, fontFamily: font.regular },
  action: { color: c.accent, fontSize: 15, lineHeight: 22, fontFamily: font.bold },
  summary: { paddingHorizontal: 20, gap: 16 },
  title: { color: c.ink, fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontFamily: font.bold, paddingHorizontal: 4 },
  section: { color: c.ink, fontSize: 18, fontFamily: font.bold, paddingHorizontal: 4, marginTop: 8 },
  list: { ...card, paddingHorizontal: 20, paddingVertical: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingVertical: 12 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  number: { color: c.muted, width: 20, fontSize: 15, fontFamily: font.bold, fontVariant: ["tabular-nums"] },
  rowText: { flex: 1, color: c.ink, fontSize: 15, lineHeight: 21, fontFamily: font.medium },
  dial: { color: c.accent, fontSize: 17, fontFamily: font.bold, fontVariant: ["tabular-nums"] },
});
