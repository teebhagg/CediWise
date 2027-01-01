import { Card } from "@/components/Card";
import { SourceLink } from "@/components/features/literacy/SourceLink";
import type { LessonSection } from "@/types/literacy";
import { Lightbulb, Scale, TriangleAlert } from "lucide-react-native";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { LessonText } from "./LessonText";

type CalloutType = "callout_stat" | "callout_tip" | "callout_warning" | "callout_law";
type CalloutSection = Extract<LessonSection, { type: CalloutType }>;

/** Only a warning or a law gets a coloured card, so a box always means "stop and read this". */
export function CalloutCard({ section }: { section: CalloutSection }) {
  if (section.type === "callout_stat") {
    return (
      <View style={styles.stat}>
        <Text style={styles.statText}>{section.content}</Text>
        <SourceLink source={section.source} />
      </View>
    );
  }

  if (section.type === "callout_tip") {
    return (
      <View style={styles.tip}>
        <View style={styles.tipIcon}>
          <Lightbulb size={20} color="#34D399" accessibilityLabel="Tip" />
        </View>
        <View style={styles.tipBody}>
          <LessonText style={styles.text}>{section.content}</LessonText>
          <SourceLink source={section.source} />
        </View>
      </View>
    );
  }

  const isWarning = section.type === "callout_warning";
  const Icon = isWarning ? TriangleAlert : Scale;
  const color = isWarning ? "#FCD34D" : "#7DD3FC";
  return (
    <Card tone={isWarning ? "warning" : "info"} style={styles.card}>
      <View style={styles.cardHeader}>
        <Icon size={18} color={color} />
        <Text style={[styles.cardLabel, { color }]}>{isWarning ? "Watch out" : "The law"}</Text>
      </View>
      <LessonText style={styles.text}>{section.content}</LessonText>
      <SourceLink source={section.source} />
    </Card>
  );
}

const styles = StyleSheet.create({
  stat: { marginVertical: 8 },
  statText: { color: "#F8FAFC", fontFamily: "Figtree-Medium", fontSize: 19, lineHeight: 28 },
  tip: { flexDirection: "row", gap: 12, marginVertical: 8 },
  tipIcon: { paddingTop: 3 },
  tipBody: { flex: 1 },
  card: { marginVertical: 10 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  cardLabel: { fontFamily: "Figtree-Bold", fontSize: 15 },
  text: { color: "#E2E8F0", fontFamily: "Figtree-Regular", fontSize: 16, lineHeight: 25 },
});
