import { GlossaryDefinitionSheet } from "@/components/features/literacy/GlossaryDefinitionSheet";
import type { LessonSection } from "@/types/literacy";
import * as Haptics from "expo-haptics";
import { ChevronRight } from "lucide-react-native";
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";

type GlossarySection = Extract<LessonSection, { type: "glossary_term" }>;

type GlossaryTermInlineProps = {
  section: GlossarySection;
};

export function GlossaryTermInline({ section }: GlossaryTermInlineProps) {
  const [open, setOpen] = useState(false);

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setOpen(true);
  };

  return (
    <>
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`What does ${section.term} mean?`}
        style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      >
        <View style={styles.textWrap}>
          <Text style={styles.term}>{section.term}</Text>
          <Text style={styles.hint}>See what it means</Text>
        </View>
        <ChevronRight size={20} color="#94A3B8" />
      </Pressable>

      <GlossaryDefinitionSheet
        term={section.term}
        definition={section.definition}
        source={section.source}
        visible={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8 },
  pressed: { opacity: 0.7 },
  textWrap: { flex: 1 },
  hint: { color: "#94A3B8", fontFamily: "Figtree-Regular", fontSize: 14, lineHeight: 20 },
  term: { color: "#34D399", fontFamily: "Figtree-Medium", fontSize: 16, lineHeight: 23 },
});
