import type { ReactElement, ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import type { SFSymbol } from "sf-symbols-typescript";

export type HeaderHaptic = "light" | "medium" | "success";
export type HeaderButtonVariant = "primary" | "secondary" | "destructive";

export interface HeaderMenuItemSpec {
  label: string;
  systemImage?: SFSymbol;
  onPress: () => void;
}

/** An interactive header control whose action is owned by the native button. */
export interface HeaderButtonSpec {
  id: string;
  /** Set only when this action represents the same control on another route. */
  morphId?: string;
  accessibilityLabel: string;
  systemImage?: SFSymbol;
  label?: string;
  variant?: HeaderButtonVariant;
  /** Optional visual width for non-icon buttons. The touch target remains at least 44 pt tall. */
  width?: number;
  /** Optional iOS-only button treatment for route-specific header controls. */
  iosStyle?: "automatic" | "bordered" | "borderedProminent" | "glass" | "glassProminent" | "plain";
  /** Optional iOS-only shape for icon controls. */
  iosShape?: "automatic" | "capsule" | "circle" | "roundedRectangle";
  /** Use the native iOS navigation back affordance for a default stack pop. */
  nativeBackButton?: boolean;
  /** Render an icon-only iOS back chevron without an action-button background. */
  iosBackChevron?: boolean;
  /** HeroNative menu items for an icon action in the iOS header. */
  menuItems?: HeaderMenuItemSpec[];
  /** Count shown on the native bar button badge (iOS 26+). */
  badge?: number | string;
  /** Render this control in a separate native host to keep glass actions apart. */
  iosIsolated?: boolean;
  onPress: () => void;
  disabled?: boolean;
  haptic?: HeaderHaptic;
  role?: "default" | "cancel" | "destructive" | "close";
}

export interface HeaderAccessorySpec {
  id: string;
  content: ReactElement;
  iosIsolated?: boolean;
}

export type HeaderControlSpec = HeaderButtonSpec | HeaderAccessorySpec;

export function isHeaderButton(
  control: HeaderControlSpec,
): control is HeaderButtonSpec {
  return "onPress" in control;
}

export interface ScreenHeaderConfig {
  routeKey: string;
  navigatorKey: string;
  instanceToken: string;
  visible: boolean;
  title: string;
  collapsedTitle?: string;
  leading?: HeaderControlSpec;
  actions: HeaderControlSpec[];
  bottom?: ReactNode;
  bottomHeight?: number;
  expandedTitle?: string;
  /** iOS 26+: let UIKit draw the large title in the native navigation bar instead of the Skia overlay. */
  nativeLargeTitle?: boolean;
  /** iOS 26+: the screen's Stack owns the header (large title + native items); draw nothing custom. */
  nativeTabTitle?: boolean;
  expandedSubtitle?: string;
  /** Alignment for the large title. Compact titles can stay centered independently. */
  expandedCentered?: boolean;
  /** Additional vertical space above the expanded title, in points. */
  expandedTitleTopSpacing?: number;
  /** Keep the large title expanded while a top-of-screen refresh is active. */
  expandedTitlePinned?: boolean;
  /** Render iOS header controls in independent native hosts instead of a grouped toolbar. */
  iosSeparateActions?: boolean;
  scrollY?: SharedValue<number>;
  expandedHeight?: number;
  onExpandedHeightChange?: (height: number) => void;
  standardHeight?: number;
  centered?: boolean;
  centeredSideWidth?: number;
}

export type ScreenHeaderPatch = Partial<
  Omit<ScreenHeaderConfig, "routeKey" | "navigatorKey" | "instanceToken">
>;

export interface HeaderButtonDescriptorInput {
  id: string;
  morphId?: string;
  accessibilityLabel: string;
  systemImage?: SFSymbol;
  label?: string;
  variant?: HeaderButtonVariant;
  width?: number;
  onPress: () => void;
  disabled?: boolean;
  haptic?: HeaderHaptic;
  role?: HeaderButtonSpec["role"];
}
