import { X } from "lucide-react-native";
import { useLayoutEffect, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";

import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { radius, smoothCorners } from "@/constants/radius";
import { frontPosition } from "@/utils/cardStack";

type StackAction = { label: string; onPress: () => void; disabled?: boolean; accessibilityLabel?: string };

export type StackItem = {
  id: string;
  title: string;
  /** Shown beside the title. */
  amount?: string;
  body: string;
  note?: string | null;
  primary: StackAction;
  secondary?: StackAction;
  /** The cross in the corner. */
  dismiss?: StackAction;
};

/** How far each card behind the front one sits back. */
const STEP_UP = 14;
const STEP_SCALE = 0.07;
const MAX_BEHIND = 3;
/** Darker with distance. Solid, so the cards behind never show through. */
const FRONT = "#121621";
const BEHIND = ["#0F131D", "#0B0E16", "#080A10"];
const EASE = Easing.bezier(0.23, 1, 0.32, 1);

function Behind({ depth, last, step }: { depth: number; last: boolean; step: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const at = depth + step.get();
    return {
      opacity: last ? interpolate(step.get(), [0, 1], [1, 0]) : 1,
      transform: [{ translateY: -STEP_UP * at }, { scale: 1 - STEP_SCALE * at }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.behind, { backgroundColor: BEHIND[depth - 1] }, style]} />;
}

/** One card in front, the rest receding behind it. Swipe or press Next to bring the next one forward. */
export function CardStack({ items }: { items: readonly StackItem[] }) {
  /** turn counts every move, so the front card always returns to its place, even when the same one is shown again. */
  const [shown, setShown] = useState<{ id: string | null; at: number; turn: number }>({ id: null, at: 0, turn: 0 });
  const { fontScale, width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  /** 1: one place further back. 0: settled. */
  const step = useSharedValue(0);
  const drag = useSharedValue(0);
  const count = items.length;
  // The card in front stays there when others arrive, so a tap never lands on one that just jumped in.
  const position = frontPosition(items.map((card) => card.id), shown);
  const item = items[position];
  const id = item?.id ?? null;
  const { turn } = shown;
  if (id !== shown.id || position !== shown.at) setShown({ id, at: position, turn });

  useLayoutEffect(() => {
    drag.set(0);
    step.set(reduceMotion ? 0 : 1);
    step.set(withTiming(0, { duration: reduceMotion ? 0 : 260, easing: EASE }));
  }, [id, turn, drag, step, reduceMotion]);

  const frontStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(drag.get()), [0, width], [1, 0]),
    transform: [{ translateX: drag.get() }, { translateY: -STEP_UP * step.get() }, { scale: 1 - STEP_SCALE * step.get() }],
  }));

  if (!item) return null;

  const show = (change: 1 | -1) => {
    const at = (position + change + count) % count;
    setShown({ id: items[at].id, at, turn: turn + 1 });
  };
  const move = (change: 1 | -1) => {
    if (reduceMotion) return show(change);
    drag.set(withTiming(-change * width, { duration: 180, easing: EASE }, (finished) => {
      if (finished) runOnJS(show)(change);
    }));
  };
  const pan = Gesture.Pan()
    .enabled(count > 1)
    // Sideways only, so the screen still scrolls.
    .activeOffsetX([-16, 16])
    .failOffsetY([-12, 12])
    .onUpdate((event) => { drag.set(event.translationX); })
    .onEnd((event) => {
      if (Math.abs(event.translationX) > 80 || Math.abs(event.velocityX) > 700) runOnJS(move)(event.translationX < 0 ? 1 : -1);
      else drag.set(withTiming(0, { duration: 180, easing: EASE }));
    });
  const behind = Math.min(count - 1, MAX_BEHIND);
  const stacked = fontScale > 1.3;

  return (
    <View style={{ paddingTop: behind * STEP_UP }}>
      <View>
        {Array.from({ length: behind }, (_, i) => behind - i).map((depth) => (
          <Behind key={depth} depth={depth} last={depth === behind} step={step} />
        ))}
        <GestureDetector gesture={pan}>
          <Animated.View collapsable={false} style={frontStyle}>
            <Card style={styles.front}>
              <View style={styles.head}>
                <Text accessibilityRole="header" style={[projectStyles.heading, styles.grow]}>{item.title}</Text>
                {item.amount ? <Text style={projectStyles.heading}>{item.amount}</Text> : null}
                {item.dismiss ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={item.dismiss.accessibilityLabel ?? item.dismiss.label}
                    hitSlop={12} style={styles.cross} onPress={item.dismiss.onPress}>
                    <X size={20} color="#94A3B8" />
                  </Pressable>
                ) : null}
              </View>
              <Text style={[projectStyles.body, styles.body]}>{item.body}</Text>
              {item.note ? <Text style={[projectStyles.small, styles.body]}>{item.note}</Text> : null}
              <View style={[styles.actions, stacked && styles.actionsStacked]}>
                <View style={stacked ? null : styles.grow}>
                  <PrimaryButton disabled={item.primary.disabled} onPress={item.primary.onPress}
                    accessibilityLabel={item.primary.accessibilityLabel}>{item.primary.label}</PrimaryButton>
                </View>
                {item.secondary ? (
                  <View style={stacked ? null : styles.grow}>
                    <SecondaryButton disabled={item.secondary.disabled} onPress={item.secondary.onPress}
                      accessibilityLabel={item.secondary.accessibilityLabel}>{item.secondary.label}</SecondaryButton>
                  </View>
                ) : null}
              </View>
              {count > 1 ? (
                <View style={styles.foot}>
                  <Text style={projectStyles.small}>{position + 1} of {count}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Next card, ${position + 1} of ${count}`}
                    hitSlop={{ left: 16, right: 16 }} style={projectStyles.linkRow} onPress={() => move(1)}>
                    <Text style={projectStyles.link}>Next</Text>
                  </Pressable>
                </View>
              ) : null}
            </Card>
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  behind: {
    ...StyleSheet.absoluteFill, borderRadius: radius.card, ...smoothCorners,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", transformOrigin: "top",
  },
  front: { backgroundColor: FRONT, borderColor: "rgba(255,255,255,0.12)" },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  grow: { flex: 1 },
  cross: { paddingTop: 3 },
  body: { marginTop: 6 },
  actions: { flexDirection: "row", gap: 12, marginTop: 18 },
  actionsStacked: { flexDirection: "column" },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6, marginBottom: -12 },
});
