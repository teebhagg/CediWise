import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { Sparkles, X } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

export type SuggestionStripProps = {
  title: string;
  subtitle?: string;
  actionLabel: string;
  onAct: () => void;
  onDismiss: () => void;
};

/**
 * A compact suggestion that lives in a screen header. One line of intent, one action,
 * and a quiet dismiss. The full evidence is available on the screen body when needed.
 */
export function SuggestionStrip({ title, subtitle, actionLabel, onAct, onDismiss }: SuggestionStripProps) {
  return (
    <Animated.View
      entering={FadeIn.duration(300)}
      exiting={FadeOut.duration(160)}
      layout={LinearTransition.duration(260)}
    >
      <Card tone="accent" padding="sm" style={[styles.wrap, solid]}>
      <View style={styles.glyph}>
        <Sparkles size={15} color="#6EE7B7" strokeWidth={2.2} />
      </View>
      <View style={styles.copy} accessibilityRole="text">
        <Text numberOfLines={1} style={styles.title}>{title}</Text>
        {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      <Pressable
        onPress={onAct}
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
      >
        <Text numberOfLines={1} style={styles.actionText}>{actionLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Hide this suggestion for 30 days"
        hitSlop={10}
        style={styles.dismiss}
      >
        <X size={15} color="#64748B" strokeWidth={2.2} />
      </Pressable>
      </Card>
    </Animated.View>
  );
}

/** Solid surface so content behind the card never shows through. */
const solid = { backgroundColor: "#0D1F1B", borderColor: "rgba(110, 231, 183, 0.25)" };

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 20,
  },
  glyph: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(110, 231, 183, 0.12)",
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 14,
    fontWeight: "600",
    color: "#F1F5F9",
  },
  subtitle: {
    marginTop: 1,
    fontSize: 12,
    color: "#94A3B8",
  },
  action: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "#10B981",
    alignItems: "center",
    justifyContent: "center",
    maxWidth: 170,
  },
  actionPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  actionText: {
    fontSize: 13,
    fontWeight: "400",
    color: "#020617",
  },
  dismiss: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
});
