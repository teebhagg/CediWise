import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { PULL_REFRESH_EMERALD } from "@/constants/pullToRefresh";

type SyncArcSpinnerProps = {
  size?: number;
  strokeWidth?: number;
  /** Track (static ring) colour. */
  trackColor?: string;
  color?: string;
};

/**
 * Indeterminate spinner: a fixed-length emerald arc rotates continuously
 * around a subtle track for a steady, easy-to-read loading state.
 */
export function SyncArcSpinner({
  size = 16,
  strokeWidth = 2,
  trackColor = "rgba(110, 231, 183, 0.18)",
  color = PULL_REFRESH_EMERALD,
}: SyncArcSpinnerProps) {
  const rotation = useSharedValue(0);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  useEffect(() => {
    rotation.value = withRepeat(
      withTiming(360, { duration: 1200, easing: Easing.linear }),
      -1,
      false,
    );
    return () => {
      cancelAnimation(rotation);
    };
  }, [rotation]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <Animated.View style={[{ width: size, height: size }, spinStyle]}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={[circumference * 0.3, circumference]}
          // Start the arc at 12 o'clock.
          rotation={-90}
          originX={size / 2}
          originY={size / 2}
        />
      </Svg>
    </Animated.View>
  );
}
