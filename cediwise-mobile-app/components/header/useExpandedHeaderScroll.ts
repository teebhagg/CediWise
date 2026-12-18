import { Platform } from "react-native";
import { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

import { DEFAULT_EXPANDED_HEIGHT } from "@/components/CediWiseHeader";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useIOSHeaderExpandedHeightSnapshot, useIOSHeaderRootInsetTop } from "@/contexts/IOSHeaderCoordinatorContext";
import { getNativeHeaderNormalizedScrollOffset, usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";

/** Shared scroll source for every route using the global expanded header. */
export function useExpandedHeaderScroll() {
  const scrollY = useSharedValue(0);
  // Overscroll distance for the pull-to-refresh row.
  const pullY = useSharedValue(0);
  const headerHeightSnapshot = useIOSHeaderExpandedHeightSnapshot();
  const rootInsetTop = useIOSHeaderRootInsetTop();
  const localInsetTop = useSafeAreaInsets().top;
  const headerInsetTop = usesIOS26NativeHeader() ? rootInsetTop ?? localInsetTop : localInsetTop;
  const expandedHeight = headerHeightSnapshot.scrollY === scrollY
    ? headerHeightSnapshot.expandedHeight ?? DEFAULT_EXPANDED_HEIGHT
    : DEFAULT_EXPANDED_HEIGHT;
  const scrollHandler = useAnimatedScrollHandler((event) => {
    scrollY.value = getNativeHeaderNormalizedScrollOffset(event);
    // Android never overscrolls; its pull distance comes from the gesture.
    if (Platform.OS === "ios") {
      pullY.value = Math.max(
        0,
        -(event.contentOffset.y + (event.contentInset?.top ?? 0)),
      );
    }
  });

  return { scrollY, pullY, scrollHandler, expandedHeight, headerInsetTop };
}
