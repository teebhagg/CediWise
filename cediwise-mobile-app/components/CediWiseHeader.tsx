import { BackButton, createBackButtonSpec, IOS_HEADER_BUTTON_STYLE } from "@/components/BackButton";
import { GlassView } from "@/components/GlassView";
import { PULL_REFRESH_EMERALD } from "@/constants/pullToRefresh";
import { DESIGN_TOKENS } from "@/constants/designTokens";
import { useRouter } from "expo-router";
import React, { ReactNode, useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  isHeaderButton,
  type HeaderAccessorySpec,
  type HeaderButtonSpec,
  type HeaderControlSpec,
} from "@/components/header/headerTypes";
import { isIOS26OrLater } from "@/components/header/IOSHeaderButton";
import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { NativeHeader } from "@/components/header/NativeHeader";
import { AndroidNativeHeaderButton } from "@/components/header/AndroidNativeHeaderButton";
import { useIOSHeaderRegistration } from "@/contexts/IOSHeaderCoordinatorContext";
import { getExpandedHeaderCollapseRange } from "@/utils/headerMotion";

// ─── Constants ────────────────────────────────────────────────────────────────

// Fallback height while the shared Skia title measures its actual line count.
export const DEFAULT_EXPANDED_HEIGHT = DESIGN_TOKENS.layout.expandedHeaderHeight;
export const DEFAULT_STANDARD_HEIGHT = 64;
/** Visible iOS navigation-bar toolbar height with a transparent native header. */
export const IOS_NATIVE_STANDARD_HEIGHT = DESIGN_TOKENS.layout.iosNativeStandardHeaderHeight;
/** iOS 26 native large title: 44pt navigation bar plus the large title line, below the safe area. */
export const IOS_NATIVE_LARGE_TITLE_HEIGHT = 96;
/** Vertical padding inside the header bottom slot (below nav / above list). */
export const HEADER_BOTTOM_SLOT_PADDING_TOP = 13;
export const HEADER_BOTTOM_SLOT_PADDING_BOTTOM = 17;
/** Slot content owns the 20pt gutter, so horizontal scrollers can run edge to edge. */
export const HEADER_BOTTOM_SLOT_PADDING_HORIZONTAL = 0;
/** Reserved height for StandardHeader / ExpandedHeader bottom slot (includes slot padding). */
export const DEFAULT_BOTTOM_HEIGHT =
  HEADER_BOTTOM_SLOT_PADDING_TOP + 44 + HEADER_BOTTOM_SLOT_PADDING_BOTTOM;

const HORIZONTAL_PADDING = 20;

// ─── Types ────────────────────────────────────────────────────────────────────

export interface HeaderProps {
  /** Primary title text */
  title: string;
  /** Component rendered on the far left (back button, menu icon, etc.) */
  leading?: ReactNode;
  /** Components rendered on the far right */
  actions?: ReactNode[];
  /** Native action descriptors for controls that do not originate as React pressables. */
  nativeActions?: HeaderButtonSpec[];
  /** Render iOS toolbar controls separately on screens with independent round actions. */
  iosSeparateActions?: boolean;
  /** Shows the iOS nav-bar spinner while the screen refreshes. */
  refreshing?: boolean;
  /** Spinner colour for `refreshing` (iOS). */
  refreshTintColor?: string;
  /** Center the title instead of left-aligning */
  centered?: boolean;
  /**
   * When `centered`, width reserved on both the leading and actions sides.
   * Raise it above the default when several actions sit on the right, so the title stays centred.
   */
  centeredSideWidth?: number;
  /** Height of the compact nav-bar band (excluding safe-area inset) */
  standardHeight?: number;
  /** Component rendered below the nav bar (e.g. search input) */
  bottom?: ReactNode;
  /** Explicit height for the bottom slot. Measured or estimated by the caller. */
  bottomHeight?: number;
}

export interface ExpandedHeaderProps extends HeaderProps {
  /** Animated scroll-position value from the parent ScrollView / FlatList */
  scrollY: SharedValue<number>;
  /** Title shown in the compact/collapsed nav bar. Defaults to `title`. */
  collapsedTitle?: string;
  /** Keep the compact title centered while the expanded title follows native large-title alignment. */
  expandedCentered?: boolean;
  /** Additional vertical space above the expanded title, in points. */
  expandedTitleTopSpacing?: number;
  /** Keep the large title expanded while the screen refreshes at the top. */
  expandedTitlePinned?: boolean;
  /** Optional subtitle shown only in the expanded state */
  subtitle?: string;
  /** Full height of the header when scrolled to top (excludes safe-area & bottom) */
  expandedHeight?: number;
  /**
   * When true, shows a spinner in the nav bar on iOS while the list refresh runs.
   * Native `RefreshControl` renders under this absolutely-positioned header, so it
   * stays invisible unless surfaced here.
   */
  refreshing?: boolean;
  /** Spinner color for {@link ExpandedHeaderProps.refreshing} (iOS). */
  refreshTintColor?: string;
  /** iOS 26 tab screens: the screen's native stack draws the large title and right-side items. */
  nativeTabTitle?: boolean;
}

function displayContent(value: ReactNode, prefix: string): React.ReactElement {
  const parts = (Array.isArray(value) ? value : [value]).flatMap((item, index) => {
    if (typeof item === "string" || typeof item === "number") {
      return [
        <Text key={`${prefix}-text-${index}`} style={styles.headerButtonText}>
          {item}
        </Text>,
      ];
    }
    if (React.isValidElement(item)) return [React.cloneElement(item, { key: `${prefix}-child-${index}` })];
    return [];
  });
  if (parts.length === 1) return parts[0];
  return <View style={styles.headerButtonContent}>{parts}</View>;
}

function getNativeTextLabel(value: ReactNode): string | undefined {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const labels = value.map(getNativeTextLabel);
    return labels.every((label) => label !== undefined) ? labels.join("") : undefined;
  }
  if (!React.isValidElement(value)) return undefined;
  if (value.type !== Text && value.type !== React.Fragment) return undefined;
  return getNativeTextLabel((value.props as { children?: ReactNode }).children);
}

const HEADER_SYSTEM_IMAGES = {
  "updates-inbox": "bell.badge",
  profile: "person.crop.circle",
  settings: "gearshape",
  queue: "tray.full",
  filters: "line.3.horizontal.decrease",
  "month-select": "calendar",
  "how-to-import": "book.closed",
  intro: "questionmark.circle",
  "capture-settings": "gearshape",
  delete: "trash",
  save: "checkmark",
  done: "checkmark",
  confirm: "checkmark",
  feedback: "bubble.left",
  "vault-starting-balance": "banknote",
  "tx-list": "doc.text",
} satisfies Record<string, NonNullable<HeaderButtonSpec["systemImage"]>>;

const HEADER_ICON_COMPONENTS = {
  Bell: "bell",
  Clock: "clock",
  ClipboardPaste: "doc.on.clipboard",
  ListFilter: "line.3.horizontal.decrease",
  Plus: "plus",
  ScanLine: "viewfinder",
  Share2: "square.and.arrow.up",
  BookOpen: "book.closed",
  Calendar: "calendar",
  CalendarDays: "calendar",
  Check: "checkmark",
  ChevronLeft: "chevron.left",
  Cog: "gearshape",
  FileText: "doc.text",
  MessageCircle: "bubble.left",
  Settings: "gearshape",
  Smartphone: "iphone",
  Trash: "trash",
  User: "person.crop.circle",
} satisfies Record<string, NonNullable<HeaderButtonSpec["systemImage"]>>;

function getNativeSystemImage(value: ReactNode): HeaderButtonSpec["systemImage"] {
  if (Array.isArray(value)) {
    return value.map(getNativeSystemImage).find(Boolean);
  }
  if (!React.isValidElement(value)) return undefined;

  const component = value.type as { displayName?: string; name?: string };
  const componentName = component.displayName ?? component.name ?? "";
  const symbol = HEADER_ICON_COMPONENTS[componentName as keyof typeof HEADER_ICON_COMPONENTS];
  if (symbol) return symbol;

  return getNativeSystemImage(
    (value.props as { children?: ReactNode }).children,
  );
}

function getHeaderLabel(element: React.ReactElement, key: string, side: "leading" | "action"): string {
  const props = element.props as { accessibilityLabel?: string; children?: ReactNode };
  if (props.accessibilityLabel?.trim()) return props.accessibilityLabel;
  // The native toolbar replaces the element, so its own label has to be rebuilt here.
  if (element.type === FeatureIntroButton) return `How ${(element.props as { title: string }).title} works`;
  const plainText = (value: ReactNode): string => {
    if (typeof value === "string" || typeof value === "number") return String(value);
    if (Array.isArray(value)) return value.map(plainText).filter(Boolean).join(" ");
    if (React.isValidElement(value)) return plainText((value.props as { children?: ReactNode }).children);
    return "";
  };
  const text = plainText(props.children).trim();
  if (text) return text;
  const keyLabels: Record<string, string> = {
    settings: "Open budget settings",
    queue: "Open sync queue",
    filters: "Filters and sort",
    "month-select": "Choose month",
    "how-to-import": "How to import",
    delete: "Delete selected items",
    save: "Save",
    feedback: "Send feedback",
    "vault-starting-balance": "Set or edit starting balance",
  };
  const normalizedKey = key.replace(/^[.$]+/, "");
  return keyLabels[normalizedKey] ??
    `${side === "leading" ? "Open" : "Activate"} ${normalizedKey.replace(/[-_]/g, " ") || "header action"}`;
}

function toHeaderControl(
  node: ReactNode,
  index: number,
  side: "leading" | "action",
  fallbackBack: () => void,
): HeaderControlSpec | undefined {
  if (node == null || node === false) return undefined;
  if (!React.isValidElement(node)) {
    if (typeof node === "string" || typeof node === "number") {
      const accessory: HeaderAccessorySpec = {
        id: `${side}-${index}`,
        content: displayContent(node, `${side}-${index}`),
      };
      return accessory;
    }
    return undefined;
  }

  const componentType = node.type as { displayName?: string; name?: string };
  if (
    node.type === BackButton ||
    componentType.displayName === "BackButton" ||
    componentType.name === "BackButton"
  ) {
    const props = node.props as { label?: string; onPress?: () => void; morphId?: string };
    return createBackButtonSpec({ ...props, fallback: fallbackBack });
  }

  const props = node.props as {
    key?: string;
    onPress?: (event?: unknown) => void;
    disabled?: boolean;
    accessibilityLabel?: string;
    children?: ReactNode;
    morphId?: string;
    variant?: HeaderButtonSpec["variant"];
    iosStyle?: HeaderButtonSpec["iosStyle"];
    iosShape?: HeaderButtonSpec["iosShape"];
    iosIsolated?: boolean;
    badge?: HeaderButtonSpec["badge"];
  };
  const key = String(node.key ?? props.key ?? `${side}-${index}`).replace(/^[.$]+/, "");
  const id = `${side}-${key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  if (typeof props.onPress === "function") {
    const originalLabel = getNativeTextLabel(props.children)?.trim();
    const nativeLabel = key === "skip" && originalLabel && originalLabel.length > 15
      ? "Later"
      : originalLabel;
    const systemImage = HEADER_SYSTEM_IMAGES[key as keyof typeof HEADER_SYSTEM_IMAGES] ??
      getNativeSystemImage(props.children) ??
      (!nativeLabel ? "ellipsis" : undefined);
    const action: HeaderButtonSpec = {
      id,
      morphId: props.morphId ?? (key === "settings" ? "budget-settings" : undefined),
      accessibilityLabel: getHeaderLabel(node, key, side),
      label: nativeLabel || undefined,
      systemImage,
      variant: props.variant ?? (key === "save" || key === "done" || key === "confirm"
        ? "primary"
        : key === "delete"
          ? "destructive"
          : "secondary"),
      role: key === "delete" ? "destructive" : "default",
      iosStyle: props.iosStyle,
      iosShape: props.iosShape,
      iosIsolated: props.iosIsolated,
      onPress: () => props.onPress?.(),
      disabled: props.disabled,
      badge: props.badge,
    };
    return action;
  }

  // Explicit isolated leading accessories are used for route-specific native
  // overflow menus; all other leading controls remain native back actions.
  if (side === "leading" && props.iosIsolated) {
    return {
      id,
      content: displayContent(node, id),
      iosIsolated: true,
    } satisfies HeaderAccessorySpec;
  }

  // Leading controls are navigation actions. Keep them native even when a caller
  // wraps its BackButton in a React element that obscures the component identity.
  if (side === "leading") {
    return createBackButtonSpec({ fallback: fallbackBack });
  }

  return {
    id,
    content: displayContent(node, id),
    iosIsolated: props.iosIsolated,
  } satisfies HeaderAccessorySpec;
}

function toHeaderControls(
  nodes: ReactNode[] | undefined,
  fallbackBack: () => void,
): HeaderControlSpec[] {
  return (nodes ?? [])
    .map((node, index) => toHeaderControl(node, index, "action", fallbackBack))
    .filter((control): control is HeaderControlSpec => control != null);
}

// ─── Height utility ───────────────────────────────────────────────────────────

/**
 * Returns the initial `paddingTop` the scrollable body must add so its content
 * starts below the fully-expanded header.
 *
 * @example
 * const { top: insetTop } = useSafeAreaInsets();
 * const bodyPaddingTop = getExpandedHeaderHeight({ insetTop });
 */
export function getExpandedHeaderHeight({
  expandedHeight = DEFAULT_EXPANDED_HEIGHT,
  standardHeight = DEFAULT_STANDARD_HEIGHT,
  bottomHeight = 0,
  insetTop = 0,
}: {
  expandedHeight?: number;
  standardHeight?: number;
  bottomHeight?: number;
  insetTop?: number;
} = {}): number {
  void standardHeight; // kept for signature completeness
  return expandedHeight + insetTop + bottomHeight;
}

// ─── Shared nav-bar layout helper ─────────────────────────────────────────────

/**
 * When `centered` the leading slot and actions slot must have the **same**
 * reserved width so the flex-1 title is geometrically centred in the row.
 * LEADING_WIDTH is the fixed width we always allocate for the leading side.
 */
const LEADING_WIDTH = Platform.OS === "android" ? 88 : 44;

interface NavBarContentProps {
  title: string;
  leading?: ReactNode;
  actions?: ReactNode[];
  nativeActions?: HeaderButtonSpec[];
  fallbackBack: () => void;
  centered?: boolean;
  centeredSideWidth?: number;
  titleStyle?: object | object[];
  titleComponent?: "text" | "animated";
  animatedTitleStyle?: object | object[];
  isExpandedHeader?: boolean;
}

/**
 * Stateless layout helper shared by both StandardHeader and ExpandedHeader.
 * Keeps leading / title / actions in a proper flex row with no overlap.
 */
const NavBarContent: React.FC<NavBarContentProps> = ({
  title,
  leading,
  actions,
  nativeActions,
  fallbackBack,
  centered = false,
  centeredSideWidth,
  titleStyle,
  animatedTitleStyle,
  isExpandedHeader = false,
}) => {
  const hasLeading = !!leading;

  /*
   * Strategy:
   *  - Leading side: fixed LEADING_WIDTH (or 0 if absent and not centered)
   *  - Title: flex:1, minWidth:0 — always in flow, never absolute
   *  - Actions side: when centered, reserved to same width as leading side
   *    so the title is mathematically centred; otherwise wraps to content
   */
  const leadingSideWidth = hasLeading || centered
    ? (centered ? centeredSideWidth ?? LEADING_WIDTH : LEADING_WIDTH)
    : 0;
  const renderAndroidButton = (node: ReactNode, index: number, side: "leading" | "action") => {
    if (Platform.OS !== "android") return node;
    if (side === "leading") return node;
    const control = toHeaderControl(node, index, side, fallbackBack);
    return control && isHeaderButton(control)
      ? <AndroidNativeHeaderButton key={control.id} button={control} />
      : node;
  };

  return (
    <>
      {/* Leading */}
      <View style={[
        styles.leadingContainer,
        !isExpandedHeader && { width: leadingSideWidth },
        isExpandedHeader && { minWidth: leadingSideWidth }
      ]}>
        {leading == null ? null : renderAndroidButton(leading, 0, "leading")}
      </View>

      {/* Title — flex:1 with min width when actions present so title stays readable on small screens */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.titleFlex,
          actions && actions.length > 0 && styles.titleFlexWithMin,
          centered ? styles.titleCentered : styles.titleLeft,
          animatedTitleStyle,
        ]}>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[styles.standardTitleText, titleStyle]}>
          {title}
        </Text>
      </Animated.View>

      {/* Actions — when centered, reserve same width as leading side */}
      <View
        style={[
          styles.actionsRow,
          centered && { width: leadingSideWidth, minWidth: leadingSideWidth },
        ]}>
        {actions?.map((action, i) => (
          <View key={i} style={styles.actionItem}>
            {Platform.OS === "ios"
              ? (isIOS26OrLater() ? action : <View style={IOS_HEADER_BUTTON_STYLE}>{action}</View>)
              : renderAndroidButton(action, i, "action")}
          </View>
        ))}
        {Platform.OS === "android" && nativeActions?.map((button) => (
          <View key={button.id} style={styles.actionItem}>
            <AndroidNativeHeaderButton button={button} />
          </View>
        ))}
      </View>
    </>
  );
};

// ─── Standard Header ──────────────────────────────────────────────────────────

export const StandardHeader: React.FC<HeaderProps> = ({
  title,
  leading,
  actions,
  nativeActions,
  iosSeparateActions = true,
  centered = false,
  centeredSideWidth,
  bottom,
  bottomHeight: bottomHeightProp,
  standardHeight = DEFAULT_STANDARD_HEIGHT,
  refreshing = false,
  refreshTintColor = PULL_REFRESH_EMERALD,
}) => {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const fallbackBack = () => router.back();
  const navActions = useMemo(() => {
    const base = (actions ?? []).filter(Boolean) as ReactNode[];
    if (Platform.OS !== "ios" || !refreshing) return base.length ? base : undefined;
    return [
      <View
        key="__standard_header_refresh__"
        collapsable={false}
        style={styles.refreshIndicatorSlot}>
        <ActivityIndicator size="small" color={refreshTintColor} />
      </View>,
      ...base,
    ];
  }, [actions, refreshTintColor, refreshing]);
  const bottomH = bottom
    ? (bottomHeightProp ?? DEFAULT_BOTTOM_HEIGHT)
    : 0;
  const totalHeight = insets.top + standardHeight + bottomH;
  const leadingControl = toHeaderControl(leading, 0, "leading", fallbackBack);
  const headerControls = [
    ...toHeaderControls(navActions, fallbackBack),
    ...(nativeActions ?? []),
  ];

  useIOSHeaderRegistration({
    visible: true,
    title,
    leading: leadingControl,
    actions: headerControls,
    iosSeparateActions,
    bottom,
    bottomHeight: bottomH,
    centered,
    centeredSideWidth,
    standardHeight,
  });

  if (Platform.OS === "ios") {
    // iOS 26 draws `bottom` in the IOSUnifiedHeader overlay; the bar itself is native.
    if (isIOS26OrLater()) {
      return (
        <NativeHeader
          title={title}
          leading={leadingControl}
          actions={headerControls}
          separate={iosSeparateActions}
        />
      );
    }
    if (!bottom) return null;
    return (
      <View
        pointerEvents="box-none"
        style={[styles.container, { height: totalHeight }]}
      >
        <View
          style={[
            styles.bottomSlot,
            { top: insets.top + standardHeight, height: bottomH },
          ]}
        >
          {bottom}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { height: totalHeight }]}>
      {Platform.OS === "android" ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "#151518" }]} />
      ) : (
        <GlassView intensity={80} tint="dark" style={StyleSheet.absoluteFill} />
      )}
      {Platform.OS === "android" ? (
        <View style={[styles.border, { top: totalHeight - 1 }]} />
      ) : null}

      <View
        style={[
          styles.navBar,
          {
            top: insets.top,
            height: standardHeight,
            paddingRight: Math.max(HORIZONTAL_PADDING, insets.right),
            paddingLeft: Math.max(HORIZONTAL_PADDING, insets.left),
          },
        ]}>
        <NavBarContent
          title={title}
          leading={leading}
          actions={navActions}
          nativeActions={nativeActions}
          fallbackBack={fallbackBack}
          centered={centered}
          centeredSideWidth={centeredSideWidth}
        />
      </View>

      {bottom && (
        <View
          style={[
            styles.bottomSlot,
            { top: insets.top + standardHeight, height: bottomH },
          ]}>
          {bottom}
        </View>
      )}
    </View>
  );
};

// ─── Expanded Header ──────────────────────────────────────────────────────────

export const ExpandedHeader: React.FC<ExpandedHeaderProps> = ({
  scrollY,
  title,
  collapsedTitle,
  subtitle,
  leading,
  actions,
  nativeActions,
  bottom,
  bottomHeight: bottomHeightProp,
  centered = false,
  centeredSideWidth,
  expandedCentered,
  expandedTitleTopSpacing = 0,
  expandedTitlePinned = false,
  iosSeparateActions = true,
  expandedHeight: expandedHeightOverride,
  standardHeight: standardHeightProp = DEFAULT_STANDARD_HEIGHT,
  refreshing = false,
  refreshTintColor = PULL_REFRESH_EMERALD,
  nativeTabTitle = false,
}) => {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [measuredExpandedHeight, setMeasuredExpandedHeight] = useState<number | undefined>();
  const standardHeight =
    Platform.OS === "ios" && isIOS26OrLater()
      ? IOS_NATIVE_STANDARD_HEIGHT
      : standardHeightProp;
  // iOS 26: UIKit draws the large title, so the height is fixed and nothing is measured.
  const nativeLargeTitle = Platform.OS === "ios" && isIOS26OrLater();
  const expandedHeight = nativeLargeTitle
    ? IOS_NATIVE_LARGE_TITLE_HEIGHT
    : expandedHeightOverride ?? measuredExpandedHeight ?? DEFAULT_EXPANDED_HEIGHT;
  const fallbackBack = () => router.back();
  const handleExpandedHeightChange = useCallback(
    (height: number) => {
      if (expandedHeightOverride != null) return;
      setMeasuredExpandedHeight((current) =>
        current != null && Math.abs(current - height) < 0.5 ? current : height,
      );
    },
    [expandedHeightOverride],
  );

  const navActions = useMemo(() => {
    const base = (actions ?? []).filter(Boolean) as ReactNode[];
    if (Platform.OS !== "ios" || !refreshing) {
      return base.length ? base : undefined;
    }
    return [
      <View
        key="__expanded_header_refresh__"
        collapsable={false}
        style={styles.refreshIndicatorSlot}>
        <ActivityIndicator size="small" color={refreshTintColor} />
      </View>,
      ...base,
    ];
  }, [actions, refreshTintColor, refreshing]);

  // Resolve heights
  const bottomH = bottom ? (bottomHeightProp ?? DEFAULT_BOTTOM_HEIGHT) : 0;
  // Distance the header travels before it is fully collapsed
  const collapseRange = getExpandedHeaderCollapseRange(expandedHeight, standardHeight);

  // Total pixel heights
  const totalExpandedH = insets.top + expandedHeight + bottomH;
  const totalStandardH = insets.top + standardHeight + bottomH;

  // The native tab title only replaces this header on iOS 26+. Older iOS keeps it.
  const nativeTabHeader = nativeTabTitle && usesIOS26NativeHeader();

  useIOSHeaderRegistration({
    visible: !nativeTabHeader,
    nativeTabTitle: nativeTabHeader,
    title,
    collapsedTitle: collapsedTitle ?? title,
    leading: toHeaderControl(leading, 0, "leading", fallbackBack),
    actions: [
      ...toHeaderControls(navActions, fallbackBack),
      ...(nativeActions ?? []),
    ],
    bottom,
    bottomHeight: bottomH,
    expandedTitle: nativeLargeTitle ? undefined : title,
    nativeLargeTitle,
    expandedSubtitle: nativeLargeTitle ? undefined : subtitle,
    expandedCentered: expandedCentered ?? centered,
    expandedTitleTopSpacing,
    expandedTitlePinned,
    iosSeparateActions,
    scrollY,
    expandedHeight,
    onExpandedHeightChange:
      expandedHeightOverride == null ? handleExpandedHeightChange : undefined,
    standardHeight,
    centered,
  });

  // ── Compact background: fades in as header collapses ──────────────────────
  const compactBgStyle = useAnimatedStyle(() => {
    if (expandedTitlePinned) return { opacity: 0 };
    const opacity = interpolate(
      scrollY.value,
      [collapseRange * 0.5, collapseRange * 0.85],
      [0, 1],
      Extrapolation.CLAMP,
    );
    return { opacity };
  });

  // ── Expanded content: fades out + scales down as user scrolls ─────────────
  const expandedContentStyle = useAnimatedStyle(() => {
    if (expandedTitlePinned) {
      return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    }
    const opacity = interpolate(
      scrollY.value,
      [0, collapseRange * 0.55],
      [1, 0],
      Extrapolation.CLAMP,
    );
    const scale = interpolate(
      scrollY.value,
      [0, collapseRange],
      [1, 0.97],
      Extrapolation.CLAMP,
    );
    // Parallax: content rises slightly slower than the header itself
    const translateY = interpolate(
      scrollY.value,
      [0, collapseRange],
      [0, -collapseRange * 0.3],
      Extrapolation.CLAMP,
    );
    return { opacity, transform: [{ scale }, { translateY }] };
  });

  // ── Compact title: slides up + fades in (cross-fades with expanded title) ─
  const compactTitleStyle = useAnimatedStyle(() => {
    if (expandedTitlePinned) {
      return { opacity: 0, transform: [{ translateY: 8 }] };
    }
    const opacity = interpolate(
      scrollY.value,
      [collapseRange * 0.5, collapseRange * 0.85],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const translateY = interpolate(
      scrollY.value,
      [collapseRange * 0.5, collapseRange * 0.85],
      [8, 0],
      Extrapolation.CLAMP,
    );
    return { opacity, transform: [{ translateY }] };
  });

  // ── Bottom slot: follows the collapsing header bottom edge ────────────────
  const bottomSlotStyle = useAnimatedStyle(() => {
    const progress = expandedTitlePinned
      ? 0
      : collapseRange <= 0
      ? 1
      : Platform.OS === "ios" && reduceMotion
        ? (scrollY.value >= collapseRange * 0.5 ? 1 : 0)
        : interpolate(
            scrollY.value,
            [0, collapseRange],
            [0, 1],
            Extrapolation.CLAMP,
          );
    if (Platform.OS === "ios") {
      return { transform: [{ translateY: collapseRange * (1 - progress) }] };
    }
    return {
      top: insets.top + standardHeight + collapseRange * (1 - progress),
    };
  }, [collapseRange, insets.top, reduceMotion, scrollY, standardHeight]);

  if (Platform.OS === "ios") {
    if (isIOS26OrLater()) {
      // Tab roots list their bar buttons in `nativeActions`; their `actions` are for the custom header.
      const controls: HeaderControlSpec[] = nativeTabHeader
        ? [
            ...(refreshing
              ? [{
                  id: "__refreshing__",
                  accessibilityLabel: "Refreshing",
                  systemImage: "arrow.triangle.2.circlepath" as const,
                  disabled: true,
                  onPress: () => {},
                }]
              : []),
            ...(nativeActions ?? []),
          ]
        : [...toHeaderControls(navActions, fallbackBack), ...(nativeActions ?? [])];
      return (
        <NativeHeader
          title={title}
          leading={nativeTabHeader ? undefined : toHeaderControl(leading, 0, "leading", fallbackBack)}
          actions={controls}
          separate={iosSeparateActions}
          largeTitle
          tabRoot={nativeTabHeader}
        />
      );
    }
    return (
      <View
        pointerEvents="box-none"
        style={[styles.container, { height: totalExpandedH }]}
      >
        {bottom ? (
          <Animated.View
            style={[
              styles.bottomSlot,
              { top: insets.top + standardHeight, height: bottomH },
              bottomSlotStyle,
            ]}
          >
            {bottom}
          </Animated.View>
        ) : null}
      </View>
    );
  }

  return (
    /*
     * The container is as tall as the fully-expanded header.
     * overflow: visible so nothing is clipped during the open state.
     * The compact background sits at the very top and never grows.
     */
    <View pointerEvents="box-none" style={[styles.container, { height: totalExpandedH }]}>

      {/* ── Compact opaque band (top portion only) ─────────────────── */}
      <Animated.View
        style={[
          styles.compactBand,
          { height: totalStandardH },
          compactBgStyle,
        ]}>
        {Platform.OS === "android" ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "#151518" }]} />
        ) : (
          <GlassView intensity={70} tint="dark" style={StyleSheet.absoluteFill} />
        )}
        {Platform.OS === "android" ? (
          <View style={[styles.border, { top: totalStandardH - 1 }]} />
        ) : null}
      </Animated.View>

      {/* ── Nav bar row (leading + animated compact title + actions) ─────── */}
      <View
        style={[
          styles.navBar,
          {
            top: insets.top,
            height: standardHeight,
            paddingRight: Math.max(HORIZONTAL_PADDING, insets.right),
            paddingLeft: Math.max(HORIZONTAL_PADDING, insets.left),
          },
        ]}>
        <NavBarContent
          title={collapsedTitle ?? title}
          leading={leading}
          actions={navActions}
          nativeActions={nativeActions}
          fallbackBack={fallbackBack}
          centered={centered}
          centeredSideWidth={centeredSideWidth}
          animatedTitleStyle={compactTitleStyle}
          isExpandedHeader={true}
        />
      </View>

      {/* ── Expanded title + subtitle ─────────────────────────────────────── */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.expandedContent,
          {
            // Sits below the nav bar, above the bottom slot
            top: insets.top + standardHeight,
            bottom: bottomH,
            paddingHorizontal: HORIZONTAL_PADDING,
          },
          expandedContentStyle,
        ]}>
        <View
          style={[
            styles.expandedInner,
            centered && styles.expandedInnerCentered,
          expandedTitleTopSpacing > 0 && {
            transform: [{ translateY: expandedTitleTopSpacing }],
          },
          ]}>
          <Text
              maxFontSizeMultiplier={1}
            numberOfLines={2}
            ellipsizeMode="tail"
            style={[
              styles.expandedTitleText,
              centered && { textAlign: "center" },
            ]}>
            {title}
          </Text>
          {subtitle && (
            <Text
              maxFontSizeMultiplier={1}
              numberOfLines={3}
              ellipsizeMode="tail"
              style={[
                styles.subtitleText,
                centered && { textAlign: "center" },
              ]}>
              {subtitle}
            </Text>
          )}
          {!subtitle && <View style={styles.expandedSubtitlePlaceholder} />}
        </View>
      </Animated.View>

      {/* ── Bottom slot (search bar, tabs, etc.) ─────────────────────────── */}
      {bottom && (
        <Animated.View
          style={[
            styles.bottomSlot,
            { height: bottomH },
            bottomSlotStyle,
          ]}>
          {bottom}
        </Animated.View>
      )}
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  nativeHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerButtonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  headerButtonText: {
    color: "#F8FAFC",
    fontSize: 14,
    ...DESIGN_TOKENS.typography.buttonLabel,
  },
  /* Outer shell — absolute, full width, never clips */
  container: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    // No overflow: hidden — expanded content must not be clipped
  },

  /* Compact-state blurred band */
  compactBand: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    overflow: "hidden",
  },

  /* Single-pixel separator line */
  border: {
    position: "absolute",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.12)",
  },

  /* Horizontal nav row */
  navBar: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: HORIZONTAL_PADDING,
    zIndex: 10,
  },

  /* Leading icon / back button */
  leadingContainer: {
    // width is set inline (LEADING_WIDTH or 0) via NavBarContent
    alignItems: "flex-start",
    justifyContent: "center",
    flexShrink: 0,
  },

  /* Title — always in-flow; minWidth so it stays readable on small screens (e.g. iPhone 13 mini) */
  titleFlex: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  titleFlexWithMin: {
    minWidth: 80, // reserve space so at least "Expenses" / short titles are visible
  },

  /* Left-aligned title: small gap from leading */
  titleLeft: {
    alignItems: "flex-start",
    paddingLeft: 16,
  },

  /* Centered title: text centred within the flex-1 cell */
  titleCentered: {
    alignItems: "center",
  },

  /* Actions row — can shrink on small screens so title keeps min width */
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minWidth: 0,
    justifyContent: "flex-end",
  },
  actionItem: {
    marginLeft: 10,
  },

  /** iOS pull-refresh: spinner shown in nav bar (native control is under the header). */
  refreshIndicatorSlot: {
    justifyContent: "center",
    alignItems: "center",
    minWidth: 28,
    minHeight: 36,
    marginRight: 2,
  },

  /* Compact title text */
  standardTitleText: {
    color: "#ffffff",
    fontSize: DESIGN_TOKENS.typography.expandedHeader.compactTitleSize,
    fontWeight: "600",
    fontFamily: "Figtree-SemiBold",
    letterSpacing: -0.2,
  },

  /* Expanded title area — fills space between nav bar and bottom slot */
  expandedContent: {
    position: "absolute",
    left: 0,
    right: 0,
    justifyContent: "flex-end",
    paddingBottom: 14,
  },
  expandedInner: {
    width: "100%",
    alignItems: "flex-start",
  },
  expandedInnerCentered: {
    alignItems: "center",
  },
  expandedTitleText: {
    color: "#ffffff",
    fontSize: DESIGN_TOKENS.typography.expandedHeader.titleSize,
    lineHeight: DESIGN_TOKENS.typography.expandedHeader.titleLineHeight,
    fontWeight: "700",
    fontFamily: "Figtree-Bold",
    letterSpacing: -0.8,
  },
  subtitleText: {
    color: "#94a3b8",
    fontSize: DESIGN_TOKENS.typography.expandedHeader.subtitleSize,
    lineHeight: DESIGN_TOKENS.typography.expandedHeader.subtitleLineHeight,
    marginTop: DESIGN_TOKENS.typography.expandedHeader.subtitleGap,
    fontFamily: "Figtree-Regular",
  },
  expandedSubtitlePlaceholder: {
    height: DESIGN_TOKENS.typography.expandedHeader.subtitleLineHeight,
    marginTop: DESIGN_TOKENS.typography.expandedHeader.subtitleGap,
  },

  /* Bottom slot (search bar, tabs, etc.) */
  bottomSlot: {
    position: "absolute",
    left: 0,
    right: 0,
    paddingTop: HEADER_BOTTOM_SLOT_PADDING_TOP,
    paddingBottom: HEADER_BOTTOM_SLOT_PADDING_BOTTOM,
    paddingHorizontal: HEADER_BOTTOM_SLOT_PADDING_HORIZONTAL,
    justifyContent: "center",
  },
});
