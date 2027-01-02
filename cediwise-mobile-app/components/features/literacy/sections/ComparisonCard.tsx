import { Card } from "@/components/Card";
import type { LessonSection } from "@/types/literacy";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { BulletRow } from "./LessonText";

type ComparisonSection = Extract<LessonSection, { type: "comparison" }>;

/** Stacked, because two columns of sentences are too narrow to read on a phone. */
export function ComparisonCard({ section }: { section: ComparisonSection }) {
  return (
    <Card style={styles.card}>
      {[section.left, section.right].map((side, index) => (
        <View key={side.label} style={index > 0 && styles.second}>
          <Text style={styles.label}>{side.label}</Text>
          {side.points.map((point) => (
            <BulletRow key={point} style={styles.point}>{point}</BulletRow>
          ))}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginVertical: 10 },
  second: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: "rgba(148,163,184,0.14)" },
  label: { marginBottom: 6, color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 16, lineHeight: 23 },
  point: { color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 15, lineHeight: 22 },
});
