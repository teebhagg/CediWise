import { PULL_REFRESH_EMERALD } from "@/constants/pullToRefresh";
import { useAppToast } from "@/hooks/useAppToast";
import { useConnectivity } from "@/hooks/useConnectivity";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { runPullRefresh } from "@/utils/pullRefreshGuard";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Platform,
  RefreshControl,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type RefreshControlProps,
} from "react-native";
import { useSharedValue, type SharedValue } from "react-native-reanimated";

type PullRefreshControlProps = RefreshControlProps & {
  /** Kept for call-site compatibility; the native control does not report pull distance. */
  pullY?: SharedValue<number>;
  /** Scroll offset, zero at the top. */
  scrollY?: SharedValue<number>;
};

/**
 * The app's one pull-to-refresh. Uses the platform's native spinner on iOS and
 * Android, with the offline guard applied to every pull.
 */
export function PullRefreshControl({
  pullY: _pullY,
  scrollY: _scrollY,
  onRefresh,
  refreshing,
  ...props
}: PullRefreshControlProps) {
  const { isConnected } = useConnectivity();
  const { showInfo } = useAppToast();
  const insets = useSafeAreaInsets();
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

  return (
    <RefreshControl
      {...props}
      tintColor={"transparent"}
      colors={Platform.OS === "android" ? ["transparent"] : [PULL_REFRESH_EMERALD]}
      progressBackgroundColor="transparent"
      progressViewOffset={Platform.OS === "android" ? (props.progressViewOffset ?? insets.top + 56) : undefined}
      refreshing={refreshing || stopping}
      onRefresh={guardedRefresh}
    />
  );
}

/**
 * Retired: the pull pill is no longer drawn. Call sites keep rendering it so the
 * native spinner remains the only pull-to-refresh indicator.
 */
export function PullRefreshRow(_props: { pullY: SharedValue<number>; refreshing: boolean }) {
  return null;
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
      if (Platform.OS === "ios") pullY.set(Math.max(0, -offset));
    },
    [pullY, scrollY],
  );
  return { pullY, scrollY, onScroll };
}
