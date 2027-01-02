import { Card } from "@/components/Card";
import type { LessonSection } from "@/types/literacy";
import React from "react";
import { StyleSheet, Text } from "react-native";
import { LessonText } from "./LessonText";

type ExampleSection = Extract<LessonSection, { type: "example" }>;

/** `labelled` is false when the heading just above already says "Example". */
export function ExampleCard({ section, labelled = true }: { section: ExampleSection; labelled?: boolean }) {
  return (
    <Card style={styles.card}>
      {labelled ? <Text style={styles.label}>Example</Text> : null}
      <Text style={styles.title}>{section.title}</Text>
      <LessonText style={styles.content}>{section.content}</LessonText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginVertical: 10 },
  label: { color: "#94A3B8", fontFamily: "Figtree-Regular", fontSize: 14, lineHeight: 20 },
  title: { marginTop: 2, marginBottom: 8, color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 17, lineHeight: 24 },
  content: { color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 16, lineHeight: 25 },
});
