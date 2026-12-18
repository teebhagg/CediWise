import { PULL_REFRESH_EMERALD } from "@/constants/pullToRefresh";
import { ChevronDown } from "lucide-react-native";
import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

type BudgetPullSyncHintProps = {
  /** When true, opens the hint row and plays its sequence. */
  active: boolean;
  /** Live overscroll distance; the hint fades out once the user starts pulling. */
  pullY?: SharedValue<number>;
  onFinished?: () => void;
};

const HINT_ROW_HEIGHT = 32;

const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

/** End-to-end hint duration (open → hold → close). */
const HINT_TOTAL_MS = 6000;

const FADE_IN_DELAY = 400;
const FADE_IN_DURATION = 450;
const FADE_OUT_DURATION = 500;
const DISPLAY_BEFORE_FADE_OUT =
  HINT_TOTAL_MS - FADE_IN_DELAY - FADE_IN_DURATION - FADE_OUT_DURATION;

const ARROW_BOUNCE_PX = 5;
const ARROW_BOUNCE_HALF_MS = 900;

/**
 * Pull-to-sync affordance: emerald label + gently bouncing down arrow.
 * Rendered as a scroll content row so it can never cover budget information.
 */
export function BudgetPullSyncHint({
  active,
  pullY,
  onFinished,
}: BudgetPullSyncHintProps) {
  const reduceMotion = useReducedMotion();
  const reveal = useSharedValue(0);
  const arrowY = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      reveal.value = 0;
      arrowY.value = 0;
      return;
    }

    reveal.value = withDelay(
      FADE_IN_DELAY,
      withSequence(
        withTiming(1, { duration: FADE_IN_DURATION, easing: EASE_OUT }),
        withDelay(
          DISPLAY_BEFORE_FADE_OUT,
          withTiming(0, { duration: FADE_OUT_DURATION, easing: EASE_OUT }),
        ),
      ),
    );

    if (!reduceMotion) {
      arrowY.value = withDelay(
        FADE_IN_DELAY + FADE_IN_DURATION,
        withRepeat(
          withSequence(
            withTiming(ARROW_BOUNCE_PX, {
              duration: ARROW_BOUNCE_HALF_MS,
              easing: EASE_OUT,
            }),
            withTiming(0, {
              duration: ARROW_BOUNCE_HALF_MS,
              easing: EASE_OUT,
            }),
          ),
          -1,
          false,
        ),
      );
    }

    const timer = setTimeout(() => onFinished?.(), HINT_TOTAL_MS);
    return () => clearTimeout(timer);
  }, [active, arrowY, onFinished, reduceMotion, reveal]);

  const hintStyle = useAnimatedStyle(() => ({
    height: HINT_ROW_HEIGHT * reveal.value,
    // The real pull indicator takes over as soon as the user pulls.
    opacity:
      reveal.value *
      (pullY
        ? interpolate(pullY.value, [0, 12], [1, 0], Extrapolation.CLAMP)
        : 1),
  }));

  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: arrowY.value }],
  }));

  if (!active) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width: "100%", alignItems: "center", justifyContent: "center", overflow: "hidden" },
        hintStyle,
      ]}>
      <View className="flex-row items-center gap-1.5">
        <Animated.View style={arrowStyle}>
          <ChevronDown
            size={16}
            color={PULL_REFRESH_EMERALD}
            strokeWidth={2.25}
          />
        </Animated.View>
        <Text
          className="text-xs font-medium tracking-wide"
          style={{ color: PULL_REFRESH_EMERALD }}>
          Pull down to refresh
        </Text>
      </View>
    </Animated.View>
  );
}
