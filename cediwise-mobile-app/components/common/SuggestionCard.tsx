import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { Sparkles } from "lucide-react-native";
import { useCallback, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

export type SuggestionCardProps = {
  question: string;
  actionLabel: string;
  onAct: () => void;
  onDismiss: () => void;
  dismissLabel?: string;
  dismissHint?: string;
};

/** Springs a control slightly smaller while it is pressed, so taps feel acknowledged. */
function PressSpring({ children, style, onPress, accessibilityLabel, accessibilityHint }: {
  children: ReactNode;
  style: object;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
}) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const press = useCallback(
    (to: number) => () => {
      scale.value = withSpring(to, { damping: 18, stiffness: 320 });
    },
    [scale],
  );
  return (
    <Pressable
      onPress={onPress}
      onPressIn={press(0.96)}
      onPressOut={press(1)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={{ flexShrink: 1 }}
    >
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}

/** A single suggested task: a question, one action, and a way to hide it. Used by every suggestion surface. */
export function SuggestionCard({ question, actionLabel, onAct, onDismiss, dismissLabel = "Not now", dismissHint = "Hides this suggestion for 30 days" }: SuggestionCardProps) {
  return (
    <Card tone="accent" padding="md" accessibilityRole="summary" style={[styles.card, solid]}>
      <View style={styles.row}>
        <View style={styles.glyph}>
          <Sparkles size={15} color="#6EE7B7" strokeWidth={2.2} />
        </View>
        <Text style={styles.question}>{question}</Text>
      </View>
      <View style={styles.actions}>
        <PressSpring onPress={onAct} accessibilityLabel={actionLabel} style={styles.primary}>
          <Text style={styles.primaryText}>{actionLabel}</Text>
        </PressSpring>
        <PressSpring onPress={onDismiss} accessibilityLabel={dismissLabel} accessibilityHint={dismissHint} style={styles.secondary}>
          <Text style={styles.secondaryText}>{dismissLabel}</Text>
        </PressSpring>
      </View>
    </Card>
  );
}

/** Solid surface so content behind the card never shows through. */
const solid = { backgroundColor: "#0D1F1B", borderColor: "rgba(110, 231, 183, 0.25)" };

const styles = StyleSheet.create({
  card: {
    gap: 16,
    borderRadius: 24,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  glyph: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(110, 231, 183, 0.12)",
  },
  question: {
    flex: 1,
    paddingTop: 4,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "400",
    color: "#E2E8F0",
  },
  actions: {
    gap: 10,
  },
  primary: {
    alignSelf: "stretch",
    height: 48,
    borderRadius: 999,
    backgroundColor: "#10B981",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    fontSize: 14,
    fontWeight: "400",
    color: "#020617",
  },
  secondary: {
    alignSelf: "stretch",
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.4)",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: "400",
    color: "#E2E8F0",
  },
});
