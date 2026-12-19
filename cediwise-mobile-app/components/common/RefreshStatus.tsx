import { PULL_REFRESH_EMERALD } from "@/constants/pullToRefresh";
import { ActivityIndicator, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Quiet status line shown just below the header while a screen refreshes: a small
 * spinner and a muted label. No container, so it adds no visual weight. Absolutely
 * positioned and pointer-transparent, so it never shifts layout or blocks touches.
 */
export function RefreshStatus({ refreshing }: { refreshing: boolean }) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  if (!refreshing) {
    return null;
  }
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(260)}
      exiting={reduceMotion ? undefined : FadeOut.duration(260)}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={{
        position: "absolute",
        top: insets.top + 60,
        left: 0,
        right: 0,
        alignItems: "center",
        zIndex: 20,
      }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <ActivityIndicator size="small" color={PULL_REFRESH_EMERALD} />
        <Text
          style={{
            color: "#94A3B8",
            fontSize: 12,
            fontWeight: "500",
            letterSpacing: 0.4,
          }}>
          Refreshing
        </Text>
      </View>
    </Animated.View>
  );
}
