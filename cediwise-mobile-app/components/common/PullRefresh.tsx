import { BudgetPullRefreshIndicator } from "@/components/features/budget/BudgetPullRefreshIndicator";
import { PULL_REFRESH_EMERALD } from "@/constants/pullToRefresh";
import { useAppToast } from "@/hooks/useAppToast";
import { useConnectivity } from "@/hooks/useConnectivity";
import { shouldStartBudgetRefreshOnRelease } from "@/utils/budgetPullRefreshModel";
import { runPullRefresh } from "@/utils/pullRefreshGuard";
import {
  cloneElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Platform,
  RefreshControl,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type RefreshControlProps,
  type ScrollViewProps,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  runOnJS,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

/** Android drag distance is halved so the pull feels like the iOS rubber-band. */
const ANDROID_PULL_RESISTANCE = 0.5;

type PullRefreshControlProps = RefreshControlProps & {
  /** Pull distance read by `PullRefreshRow`. */
  pullY: SharedValue<number>;
  /** Scroll offset, zero at the top. */
  scrollY: SharedValue<number>;
};

/**
 * The app's one pull-to-refresh; `PullRefreshRow` draws the progress. iOS keeps
 * the native gesture. Android's native control cannot report pull distance, so a
 * pan gesture drives it there.
 */
export function PullRefreshControl({
  pullY,
  scrollY,
  onRefresh,
  refreshing,
  ...props
}: PullRefreshControlProps) {
  const { isConnected } = useConnectivity();
  const { showInfo } = useAppToast();
  const connectedRef = useRef(isConnected);
  connectedRef.current = isConnected;
  // Briefly true after an offline pull so the native spinner is ended.
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    if (!stopping) return;
    const timer = setTimeout(() => setStopping(false), 0);
    return () => clearTimeout(timer);
  }, [stopping]);

  const guardedRefresh = useCallback(() => {
    runPullRefresh(connectedRef.current, onRefresh, {
      notifyOffline: (title, description) => showInfo(title, description),
      stopSpinner: () => setStopping(true),
    });
  }, [onRefresh, showInfo]);

  if (Platform.OS === "android") {
    return (
      <AndroidPullRefresh
        {...props}
        refreshing={refreshing}
        onRefresh={guardedRefresh}
        pullY={pullY}
        scrollY={scrollY}
      />
    );
  }
  return (
    <RefreshControl
      tintColor={Platform.OS === "ios" ? "transparent" : PULL_REFRESH_EMERALD}
      {...props}
      refreshing={refreshing || stopping}
      onRefresh={guardedRefresh}
    />
  );
}

/**
 * On Android `ScrollView` renders its refresh control around itself, passing the
 * outer style and the native scroll view as `children`.
 */
function AndroidPullRefresh({
  pullY,
  scrollY,
  refreshing,
  onRefresh,
  enabled = true,
  style,
  children,
}: PullRefreshControlProps & { children?: ReactNode }) {
  // Finger travel already spent scrolling before the list reached the top.
  const startY = useSharedValue(0);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(enabled && !refreshing)
      .activeOffsetY(8)
      .failOffsetY(-8)
      .failOffsetX([-24, 24])
      .onBegin(() => {
        startY.set(0);
      })
      .onUpdate((event) => {
        if (scrollY.get() > 0.5) {
          startY.set(event.translationY);
          pullY.set(0);
          return;
        }
        pullY.set(
          Math.max(0, (event.translationY - startY.get()) * ANDROID_PULL_RESISTANCE),
        );
      })
      .onFinalize((_event, success) => {
        if (
          success &&
          onRefresh &&
          shouldStartBudgetRefreshOnRelease(pullY.get(), false)
        ) {
          runOnJS(onRefresh)();
        }
        pullY.set(withTiming(0, { duration: 220 }));
      });
    return Gesture.Simultaneous(pan, Gesture.Native());
  }, [enabled, refreshing, onRefresh, pullY, scrollY, startY]);

  return (
    <View style={style}>
      <GestureDetector gesture={gesture}>
        {cloneElement(children as ReactElement<ScrollViewProps>, {
          // The stretch effect would move content on top of the refresh row.
          overScrollMode: "never",
        })}
      </GestureDetector>
    </View>
  );
}

/** Place as the first row of the scroll content. */
export function PullRefreshRow({
  pullY,
  refreshing,
}: {
  pullY: SharedValue<number>;
  refreshing: boolean;
}) {
  return (
    <BudgetPullRefreshIndicator
      pullY={pullY}
      refreshing={refreshing}
      refreshingLabel="Refreshing…"
    />
  );
}

/** For lists without a Reanimated scroll handler. */
export function usePullRefreshScroll() {
  const pullY = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentInset } = event.nativeEvent;
      const offset = contentOffset.y + (contentInset?.top ?? 0);
      scrollY.set(Math.max(0, offset));
      // Android never overscrolls; its pull distance comes from the gesture.
      if (Platform.OS === "ios") pullY.set(Math.max(0, -offset));
    },
    [pullY, scrollY],
  );
  return { pullY, scrollY, onScroll };
}
