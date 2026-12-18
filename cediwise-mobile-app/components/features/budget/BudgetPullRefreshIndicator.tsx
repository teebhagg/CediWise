import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { View } from "react-native";
import Animated, {
  FadeIn,
  runOnJS,
  type SharedValue,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { SyncArcSpinner } from "@/components/features/budget/SyncArcSpinner";
import { PULL_REFRESH_EMERALD } from "@/constants/pullToRefresh";
import {
  BUDGET_PULL_REFRESH_INDICATOR_HEIGHT,
  BUDGET_PULL_REFRESH_THRESHOLD,
  getBudgetPullRefreshPhase,
  getBudgetPullRefreshProgress,
  getBudgetPullRefreshRowHeight,
  shouldShowBudgetPullRefreshIndicator,
  type BudgetPullRefreshPhase,
} from "@/utils/budgetPullRefreshModel";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Native RefreshControl starts at roughly this pull distance on iOS. */
export const PULL_REFRESH_THRESHOLD = BUDGET_PULL_REFRESH_THRESHOLD;

const ICON_SIZE = 20;
const STROKE = 1.8;
const RADIUS = (ICON_SIZE - STROKE) / 2 - 1;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type BudgetPullRefreshIndicatorProps = {
  /** ScrollView overscroll distance, zero at rest and positive while pulling. */
  pullY: SharedValue<number>;
  /** First-load state; reveals the same reserved row with an indeterminate arc. */
  loading?: boolean;
  /** Status text for first-load/background-sync states. */
  loadingLabel?: string;
  refreshing: boolean;
  refreshingLabel?: string;
};

const LABELS = {
  pull: "Pull down to refresh",
  release: "Let go to refresh",
  loading: "Loading budget…",
  syncing: "Refreshing budget…",
} as const;

function fireThresholdHaptic() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

/**
 * Progress indicator rendered as the first row in the Budget scroll view.
 * The row reserves space below the expanded header and moves page content
 * down with it, so the indicator never covers budget information.
 */
export function BudgetPullRefreshIndicator({
  pullY,
  loading = false,
  loadingLabel = LABELS.loading,
  refreshing,
  refreshingLabel = LABELS.syncing,
}: BudgetPullRefreshIndicatorProps) {
  const isBusy = loading || refreshing;
  const reduceMotion = useReducedMotion();
  const armed = useSharedValue(0);
  const visibleOnUI = useSharedValue(isBusy ? 1 : 0);
  const [phase, setPhase] = useState<BudgetPullRefreshPhase>("pull");
  const [visible, setVisible] = useState(isBusy);
  const isVisible = visible || isBusy;

  useAnimatedReaction(
    () => getBudgetPullRefreshPhase(pullY.value, isBusy),
    (nextPhase, previousPhase) => {
      if (nextPhase === previousPhase) return;
      const nextArmed = nextPhase === "release";
      armed.value = withSpring(nextArmed ? 1 : 0, {
        damping: 15,
        stiffness: 220,
        mass: 0.7,
      });
      runOnJS(setPhase)(nextPhase);
      if (nextArmed && previousPhase === "pull") {
        runOnJS(fireThresholdHaptic)();
      }
    },
    [isBusy],
  );

  useAnimatedReaction(
    () =>
      shouldShowBudgetPullRefreshIndicator(
        pullY.value,
        isBusy,
        visibleOnUI.value > 0.5,
      ),
    (nextVisible, previousVisible) => {
      if (nextVisible === previousVisible) return;
      visibleOnUI.value = nextVisible ? 1 : 0;
      runOnJS(setVisible)(nextVisible);
    },
    [isBusy],
  );

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : 1 + armed.value * 0.018 }],
  }));

  const arcProps = useAnimatedProps(() => {
    return {
      strokeDasharray: [
        CIRCUMFERENCE * getBudgetPullRefreshProgress(pullY.value),
        CIRCUMFERENCE,
      ] as unknown as string,
    };
  }, [pullY]);

  const visiblePhase = isBusy ? "refreshing" : phase;
  const emphasisColor = visiblePhase !== "pull";
  let label: string = LABELS.pull;
  if (refreshing) label = refreshingLabel;
  else if (loading) label = loadingLabel;
  else if (visiblePhase === "release") label = LABELS.release;

  // Rendered at full size or not at all: animating the row height and opacity
  // failed to repaint after rapid busy/idle switches, leaving it stuck either way.
  if (!isVisible) return null;

  return (
    <View
      pointerEvents="none"
      testID="budget-pull-refresh-indicator"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityHint={isBusy ? "Updating this screen." : "Pull down to update this screen."}
      accessibilityState={{ busy: isBusy }}
      style={{
        width: "100%",
        height: getBudgetPullRefreshRowHeight(1),
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}>
      <Animated.View
        style={[
          {
            minHeight: BUDGET_PULL_REFRESH_INDICATOR_HEIGHT,
            paddingHorizontal: 12,
            borderRadius: BUDGET_PULL_REFRESH_INDICATOR_HEIGHT / 2,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            backgroundColor: emphasisColor
              ? "rgba(5, 46, 31, 0.98)"
              : "rgba(7, 24, 19, 0.98)",
            borderWidth: 1,
            borderColor: emphasisColor
              ? "rgba(52, 211, 153, 0.64)"
              : "rgba(52, 211, 153, 0.4)",
            shadowColor: PULL_REFRESH_EMERALD,
            shadowOpacity: 0.16,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 4,
          },
          pillStyle,
        ]}>
        <View
          style={{
            width: ICON_SIZE,
            height: ICON_SIZE,
            alignItems: "center",
            justifyContent: "center",
          }}>
          {isBusy ? (
            <SyncArcSpinner
              size={ICON_SIZE}
              strokeWidth={STROKE}
              trackColor="rgba(110, 231, 183, 0.22)"
              color="#6EE7B7"
            />
          ) : (
            <Svg width={ICON_SIZE} height={ICON_SIZE}>
              <Circle
                cx={ICON_SIZE / 2}
                cy={ICON_SIZE / 2}
                r={RADIUS}
                stroke="rgba(110, 231, 183, 0.22)"
                strokeWidth={STROKE}
                fill="none"
              />
              <AnimatedCircle
                cx={ICON_SIZE / 2}
                cy={ICON_SIZE / 2}
                r={RADIUS}
                stroke="#6EE7B7"
                strokeWidth={STROKE}
                strokeLinecap="round"
                fill="none"
                animatedProps={arcProps}
                rotation={-90}
                originX={ICON_SIZE / 2}
                originY={ICON_SIZE / 2}
              />
            </Svg>
          )}
        </View>
        <Animated.Text
          key={label}
          entering={reduceMotion ? undefined : FadeIn.duration(140)}
          numberOfLines={1}
          style={{
            color: emphasisColor ? "#ECFDF5" : "#D1FAE5",
            fontSize: 13,
            fontWeight: "600",
            letterSpacing: 0.1,
          }}>
          {label}
        </Animated.Text>
      </Animated.View>
    </View>
  );
}
