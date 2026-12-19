import { Platform } from "react-native";
import { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

import { DEFAULT_EXPANDED_HEIGHT, IOS_NATIVE_LARGE_TITLE_HEIGHT } from "@/components/CediWiseHeader";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useIOSHeaderExpandedHeightSnapshot, useIOSHeaderRootInsetTop } from "@/contexts/IOSHeaderCoordinatorContext";
import { getNativeHeaderNormalizedScrollOffset, usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";

/** Shared scroll source for every route using the global expanded header. */
export function useExpandedHeaderScroll(options?: { nativeTabTitle?: boolean }) {
  const scrollY = useSharedValue(0);
  // Overscroll distance for the pull-to-refresh row.
  const pullY = useSharedValue(0);
  const headerHeightSnapshot = useIOSHeaderExpandedHeightSnapshot();
  const rootInsetTop = useIOSHeaderRootInsetTop();
  const localInsetTop = useSafeAreaInsets().top;
  const headerInsetTop = usesIOS26NativeHeader() ? rootInsetTop ?? localInsetTop : localInsetTop;
  // Native-tab screens draw a fixed UIKit large title; every other screen keeps the measured height.
  const expandedHeight = options?.nativeTabTitle && usesIOS26NativeHeader()
    ? IOS_NATIVE_LARGE_TITLE_HEIGHT
    : headerHeightSnapshot.scrollY === scrollY
      ? headerHeightSnapshot.expandedHeight ?? DEFAULT_EXPANDED_HEIGHT
      : DEFAULT_EXPANDED_HEIGHT;
  // Native-tab screens rest at a negative offset (UIKit's automatic inset, which
  // event.contentInset does not include), so shift it back to zero.
  const restInset = options?.nativeTabTitle && usesIOS26NativeHeader()
    ? headerInsetTop + IOS_NATIVE_LARGE_TITLE_HEIGHT + 14
    : 0;
  const scrollHandler = useAnimatedScrollHandler((event) => {
    scrollY.value = restInset
      ? Math.max(0, event.contentOffset.y + (event.contentInset?.top ?? 0) + restInset)
      : getNativeHeaderNormalizedScrollOffset(event);
    // Android never overscrolls; its pull distance comes from the gesture.
    if (Platform.OS === "ios") {
      pullY.value = Math.max(
        0,
        -(event.contentOffset.y + (event.contentInset?.top ?? 0) + restInset),
      );
    }
  });

  return { scrollY, pullY, scrollHandler, expandedHeight, headerInsetTop };
}
