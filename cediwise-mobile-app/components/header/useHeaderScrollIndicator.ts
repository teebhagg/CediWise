import { Platform, type ScrollViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DESIGN_TOKENS } from "@/constants/designTokens";
import { useIOSHeaderRootInsetTop } from "@/contexts/IOSHeaderCoordinatorContext";

/**
 * Spread onto a page scroll view that runs under the iOS header, so its scroll
 * bar starts at the base of the header. `bottomHeight` is the header's bottom slot.
 */
export function useHeaderScrollIndicator(
  bottomHeight = 0,
): Pick<
  ScrollViewProps,
  | "showsVerticalScrollIndicator"
  | "automaticallyAdjustsScrollIndicatorInsets"
  | "scrollIndicatorInsets"
> {
  const rootInsetTop = useIOSHeaderRootInsetTop();
  const insets = useSafeAreaInsets();
  if (Platform.OS !== "ios") return {};
  return {
    showsVerticalScrollIndicator: true,
    automaticallyAdjustsScrollIndicatorInsets: false,
    scrollIndicatorInsets: {
      top:
        (rootInsetTop ?? insets.top) +
        DESIGN_TOKENS.layout.iosNativeStandardHeaderHeight +
        bottomHeight,
      bottom: insets.bottom,
    },
  };
}
