import { Pressable } from "@/components/PlatformPressable";
import * as Haptics from "expo-haptics";
import type { LucideIcon } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

export type SegmentOption<T extends string> = { value: T; label: string; Icon?: LucideIcon };

const SPRING = { damping: 22, stiffness: 260, mass: 0.9 };
const PAD = 4;

/**
 * Equal-width segments with one emerald thumb that slides to the chosen segment.
 * The thumb is positioned from the measured track width, so it lines up at any size.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segmentWidth = trackWidth > 0 ? (trackWidth - PAD * 2) / options.length : 0;
  const thumbX = useSharedValue(0);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.value }],
    width: segmentWidth,
  }));

  // Slide the thumb whenever the value or the measured width changes. The first placement does not animate.
  const placed = useRef(false);
  const target = PAD + index * segmentWidth;
  useEffect(() => {
    if (segmentWidth <= 0) return;
    if (!placed.current) {
      thumbX.value = target;
      placed.current = true;
      return;
    }
    thumbX.value = withSpring(target, SPRING);
  }, [target, segmentWidth, thumbX]);

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      style={styles.track}
    >
      {segmentWidth > 0 ? <Animated.View style={[styles.thumb, thumbStyle]} /> : null}
      {options.map((opt, i) => {
        const on = i === index;
        const Icon = opt.Icon;
        return (
          <Pressable
            key={opt.value}
            onPress={() => {
              if (opt.value === value) return;
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onChange(opt.value);
            }}
            accessibilityRole="radio"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected: on }}
            style={styles.segment}
          >
            {Icon ? <Icon size={15} color={on ? "#020617" : "#94A3B8"} strokeWidth={2.2} /> : null}
            <Text style={[styles.label, on && styles.labelOn]}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: PAD,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.14)",
    backgroundColor: "rgba(15, 23, 42, 0.7)",
  },
  thumb: {
    position: "absolute",
    top: PAD,
    bottom: PAD,
    left: 0,
    borderRadius: 999,
    backgroundColor: "#10B981",
    shadowColor: "#10B981",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  segment: {
    flex: 1,
    height: 38,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "400",
    color: "#94A3B8",
  },
  labelOn: {
    color: "#020617",
  },
});
