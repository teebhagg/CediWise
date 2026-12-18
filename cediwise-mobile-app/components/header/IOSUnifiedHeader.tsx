import {
  HStack,
  Host,
  Namespace,
  RNHostView,
  Spacer,
  Text as NativeText,
  VStack,
  ZStack,
} from "@expo/ui/swift-ui";
import {
  Animation,
  accessibilityAddTraits,
  animation,
  font,
  frame,
  foregroundColor,
  lineLimit,
  multilineTextAlignment,
  offset,
  opacity,
  padding,
  scaleEffect,
  truncationMode,
} from "@expo/ui/swift-ui/modifiers";
import React, { useMemo, useState } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
} from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IOSProgressiveGlassBackground } from "@/components/header/IOSProgressiveGlassBackground";
import { SkiaCollapsingHeaderTitle } from "@/components/header/SkiaCollapsingHeaderTitle";
import { SkiaCollapsingHeaderSurface } from "@/components/header/SkiaCollapsingHeaderSurface";
import { DESIGN_TOKENS } from "@/constants/designTokens";
import {
  isHeaderButton,
  type HeaderAccessorySpec,
  type HeaderButtonSpec,
  type HeaderControlSpec,
  type ScreenHeaderConfig,
} from "@/components/header/headerTypes";
import {
  IOSHeaderButton,
  getIOSHeaderButtonWidth,
  isIOS26OrLater,
} from "@/components/header/IOSHeaderButton";
import { useIOSHeaderCoordinatorSnapshot } from "@/contexts/IOSHeaderCoordinatorContext";
import {
  getExpandedHeaderCollapseProgress,
  getExpandedHeaderCollapseRange,
} from "@/utils/headerMotion";

const NAMESPACE_ID = "cediwise-ios-unified-header";
const DEFAULT_HEIGHT = 64;
const COMPACT_TITLE_THRESHOLD = 0.68;
const MIN_CENTERED_TITLE_WIDTH = 112;
const MIN_LEFT_TITLE_WIDTH = 88;
const COMPACT_TITLE_ANIMATION = Animation.spring({ duration: 0.28, bounce: 0.03 });

function getMorphCounts(config: ScreenHeaderConfig): Map<string, number> {
  const counts = new Map<string, number>();
  const controls = [config.leading, ...config.actions].filter(
    (control): control is HeaderButtonSpec => !!control && "onPress" in control,
  );
  controls.forEach((control) => {
    if (control.morphId) counts.set(control.morphId, (counts.get(control.morphId) ?? 0) + 1);
  });
  return counts;
}

function getSharedMorphIds(
  source: ScreenHeaderConfig,
  destination: ScreenHeaderConfig,
): Set<string> {
  const sourceCounts = getMorphCounts(source);
  const destinationCounts = getMorphCounts(destination);
  return new Set(
    [...sourceCounts.entries()]
      .filter(([id, count]) => count === 1 && destinationCounts.get(id) === 1)
      .map(([id]) => id),
  );
}

function HeaderAccessory({ accessory }: { accessory: HeaderAccessorySpec }) {
  return (
    <RNHostView matchContents>
      <View style={[styles.accessory, { width: 44, height: 44 }]}>{accessory.content}</View>
    </RNHostView>
  );
}

function getControlWidth(control?: HeaderControlSpec): number {
  if (!control) return 0;
  return isHeaderButton(control) ? getIOSHeaderButtonWidth(control) : 44;
}

function fitActionWidths(
  controls: HeaderControlSpec[],
  availableWidth: number,
): number[] {
  const widths = controls.map(getControlWidth);
  const spacing = Math.max(0, controls.length - 1) * 6;
  let overflow = widths.reduce((total, width) => total + width, 0) + spacing - availableWidth;

  for (let index = widths.length - 1; index >= 0 && overflow > 0; index -= 1) {
    const control = controls[index];
    if (!isHeaderButton(control) || !control.label) continue;
    const reduction = Math.min(overflow, widths[index] - 44);
    widths[index] -= reduction;
    overflow -= reduction;
  }

  return widths;
}

function HeaderControl({
  control,
  morphCounts,
  sharedMorphIds,
  width,
}: {
  control: HeaderControlSpec;
  morphCounts: Map<string, number>;
  sharedMorphIds: Set<string>;
  width?: number;
}) {
  if (!isHeaderButton(control)) {
    const accessory = <HeaderAccessory accessory={control} />;
    return control.iosIsolated ? (
      <Host style={{ width: 44, height: 44 }}>{accessory}</Host>
    ) : accessory;
  }
  return (
    <IOSHeaderButton
      button={{ ...control, width: width ?? control.width }}
      standalone={control.iosIsolated}
      namespaceId={NAMESPACE_ID}
      morphId={
        control.morphId &&
        morphCounts.get(control.morphId) === 1 &&
        sharedMorphIds.has(control.morphId)
          ? control.morphId
          : undefined
      }
    />
  );
}

function HeaderTitle({
  config,
  width,
  centered,
  compactTitleVisible,
  reduceMotion,
}: {
  config: ScreenHeaderConfig;
  width: number;
  centered: boolean;
  compactTitleVisible: boolean;
  reduceMotion: boolean;
}) {
  return (
    <NativeText
      modifiers={[
        font({
          family: "Figtree-SemiBold",
          size: DESIGN_TOKENS.typography.expandedHeader.compactTitleSize,
          weight: "semibold",
        }),
        foregroundColor("#F8FAFC"),
        lineLimit(1),
        truncationMode("tail"),
        multilineTextAlignment(centered ? "center" : "leading"),
        frame({ width, height: DEFAULT_HEIGHT }),
        opacity(compactTitleVisible ? 1 : 0),
        scaleEffect(reduceMotion || compactTitleVisible ? 1 : 0.94),
        ...(!reduceMotion ? [animation(COMPACT_TITLE_ANIMATION, compactTitleVisible)] : []),
      ]}
    >
      {config.collapsedTitle ?? config.title}
    </NativeText>
  );
}

function NativeHeaderRow({
  config,
  width,
  insetLeft,
  insetRight,
  sharedMorphIds,
  compactTitleVisible,
  reduceMotion,
}: {
  config: ScreenHeaderConfig;
  width: number;
  insetLeft: number;
  insetRight: number;
  sharedMorphIds: Set<string>;
  compactTitleVisible: boolean;
  reduceMotion: boolean;
}) {
  const morphCounts = useMemo(() => getMorphCounts(config), [config]);
  const rowWidth = Math.max(0, width - Math.max(20, insetLeft) - Math.max(20, insetRight));
  const centeredSideWidth = config.centeredSideWidth ?? 44;
  const naturalLeadingWidth = config.leading
    ? getControlWidth(config.leading)
    : 0;
  const centeredLeadingWidth = naturalLeadingWidth || centeredSideWidth;
  const actionGapBudget = config.centered ? 16 : (naturalLeadingWidth > 0 ? 24 : 12);
  const centeredActionBudget = Math.max(
    0,
    Math.min(
      rowWidth - centeredLeadingWidth - actionGapBudget,
      (rowWidth - MIN_CENTERED_TITLE_WIDTH - 16) / 2,
    ),
  );
  const leftActionBudget = Math.max(
    0,
    rowWidth - naturalLeadingWidth - actionGapBudget - MIN_LEFT_TITLE_WIDTH,
  );
  const actionWidths = fitActionWidths(
    config.actions,
    config.centered ? centeredActionBudget : leftActionBudget,
  );
  const actionsWidth = actionWidths.reduce((total, actionWidth) => total + actionWidth, 0) +
    Math.max(0, config.actions.length - 1) * 6;
  const centeredSide = Math.max(centeredLeadingWidth, actionsWidth || centeredSideWidth);
  const centeredTitleWidth = Math.max(0, rowWidth - 2 * centeredSide - 16);
  const centered = config.centered === true && centeredTitleWidth >= MIN_CENTERED_TITLE_WIDTH;
  const leadingWidth = config.leading
    ? naturalLeadingWidth
    : centered
      ? centeredSideWidth
      : 0;
  const controls = config.actions.map((control, index) => (
    <HeaderControl
      key={control.id}
      control={control}
      morphCounts={morphCounts}
      sharedMorphIds={sharedMorphIds}
      width={actionWidths[index]}
    />
  ));
  const leading = config.leading ? (
    <HeaderControl
      key={config.leading.id}
      control={config.leading}
      morphCounts={morphCounts}
      sharedMorphIds={sharedMorphIds}
      width={leadingWidth}
    />
  ) : null;

  if (centered) {
    const sideWidth = centeredSide;
    return (
      <ZStack
        alignment="center"
        modifiers={[frame({ width, height: DEFAULT_HEIGHT })]}
      >
        <HeaderTitle
          config={config}
          centered
          compactTitleVisible={compactTitleVisible}
          reduceMotion={reduceMotion}
          width={centeredTitleWidth}
        />
        <HStack
          alignment="center"
          spacing={8}
          modifiers={[
            frame({ width: rowWidth, height: DEFAULT_HEIGHT }),
            padding({ horizontal: 0 }),
          ]}
        >
          {leading ?? <Spacer modifiers={[frame({ width: sideWidth })]} />}
          <Spacer />
          {controls.length ? (
            <HStack
              alignment="center"
              spacing={6}
              modifiers={[frame({ width: actionsWidth, height: DEFAULT_HEIGHT })]}
            >
              {controls}
            </HStack>
          ) : (
            <Spacer modifiers={[frame({ width: sideWidth })]} />
          )}
        </HStack>
      </ZStack>
    );
  }

  const titleWidth = Math.max(
    0,
    rowWidth - leadingWidth - actionsWidth - (leadingWidth ? 12 : 0) - (actionsWidth ? 12 : 0),
  );

  return (
    <HStack
      alignment="center"
      spacing={12}
      modifiers={[
        frame({ width: rowWidth, height: DEFAULT_HEIGHT }),
        padding({ horizontal: 0 }),
      ]}
    >
      {leading}
      <HeaderTitle
        config={config}
        centered={false}
        compactTitleVisible={compactTitleVisible}
        reduceMotion={reduceMotion}
        width={titleWidth}
      />
      {controls.length ? (
        <HStack
          alignment="center"
          spacing={6}
          modifiers={[frame({ width: actionsWidth, height: DEFAULT_HEIGHT })]}
        >
          {controls}
        </HStack>
      ) : null}
    </HStack>
  );
}

function ExpandedHeaderTitle({
  config,
  width,
  insetLeft,
  insetRight,
  top,
  height,
  collapseRange,
  collapseProgress,
  compactTitleVisible,
}: {
  config: ScreenHeaderConfig;
  width: number;
  insetLeft: number;
  insetRight: number;
  top: number;
  height: number;
  collapseRange: number;
  collapseProgress: SharedValue<number>;
  compactTitleVisible: boolean;
}) {
  const copyStyle = useAnimatedStyle(() => {
    const progress = collapseProgress.value;
    return {
      opacity: interpolate(
        progress,
        [0.12, 0.82],
        [1, 0],
        Extrapolation.CLAMP,
      ),
      transform: [
        { scale: interpolate(progress, [0, 1], [1, 0.86], Extrapolation.CLAMP) },
        { translateY: -collapseRange * 0.24 * progress },
      ],
    };
  }, [collapseProgress, collapseRange]);
  const textWidth = Math.max(
    120,
    width - Math.max(20, insetLeft) - Math.max(20, insetRight),
  );
  const expandedCentered = config.expandedCentered ?? config.centered;
  const textAlignment = expandedCentered ? "center" : "leading";
  const expandedTitle = config.expandedTitle ?? config.title;

  return (
    <Animated.View
      accessibilityElementsHidden={compactTitleVisible}
      pointerEvents="none"
      style={[
        styles.expandedTitle,
        { top, width, height },
        copyStyle,
      ]}
    >
      <Host
        ignoreSafeArea="all"
        pointerEvents="none"
        style={{ width, height }}
      >
        <VStack
          spacing={0}
          modifiers={[frame({ width, height })]}
        >
          <Spacer />
          <VStack
            alignment={expandedCentered ? "center" : "leading"}
            spacing={6}
            modifiers={[
              frame({
                width: textWidth,
                alignment: expandedCentered ? "center" : "leading",
              }),
              padding({ horizontal: 20, bottom: 14 }),
              ...(config.expandedTitleTopSpacing
                ? [offset({ y: config.expandedTitleTopSpacing })]
                : []),
            ]}
          >
            <NativeText
              modifiers={[
                font({ family: "Figtree-Bold", size: 30, weight: "bold" }),
                foregroundColor("#F8FAFC"),
                lineLimit(2),
                truncationMode("tail"),
                multilineTextAlignment(textAlignment),
                frame({
                  width: textWidth,
                  alignment: expandedCentered ? "center" : "leading",
                }),
                accessibilityAddTraits(["isHeader"]),
              ]}
            >
              {expandedTitle}
            </NativeText>
            {config.expandedSubtitle ? (
              <NativeText
                modifiers={[
                  font({ family: "Figtree-Regular", size: 15, weight: "regular" }),
                  foregroundColor("#94A3B8"),
                  lineLimit(3),
                  truncationMode("tail"),
                  multilineTextAlignment(textAlignment),
                  frame({
                    width: textWidth,
                    alignment: expandedCentered ? "center" : "leading",
                  }),
                ]}
              >
                {config.expandedSubtitle}
              </NativeText>
            ) : null}
          </VStack>
        </VStack>
      </Host>
    </Animated.View>
  );
}

// The resting position is plain layout and only the upward travel is animated: React can
// reset an animated transform to its first value, which must not put the slot over the title.
function NativeBottomOverlay({
  scrollY,
  collapseRange,
  pinned,
  reduceMotion,
  style,
  ...props
}: React.ComponentProps<typeof Animated.View> & {
  scrollY: SharedValue<number> | undefined;
  collapseRange: number;
  pinned: boolean;
  reduceMotion: boolean;
}) {
  // Read the focused screen's scroll directly: the header's shared progress lags a tab switch.
  const motionStyle = useAnimatedStyle(() => {
    const progress = !pinned && scrollY && collapseRange > 0
      ? getExpandedHeaderCollapseProgress(scrollY.value, collapseRange)
      : 0;
    const eased = reduceMotion ? (progress >= 0.5 ? 1 : 0) : progress;
    return { transform: [{ translateY: -collapseRange * eased }] };
  }, [scrollY, collapseRange, pinned, reduceMotion]);
  return <Animated.View {...props} style={[style, { marginTop: collapseRange }, motionStyle]} />;
}

/** A persistent SwiftUI host above the route stack. Only iOS mounts this view. */
export function IOSUnifiedHeader() {
  const insets = useSafeAreaInsets();
  const snapshot = useIOSHeaderCoordinatorSnapshot();
  const transition = snapshot.transition;
  const config = transition?.destination ?? snapshot.active;
  // Keep non-serializable route header content out of Reanimated worklet closures.
  const expandedTitlePinned = config?.expandedTitlePinned === true;
  const sharedMorphIds = transition?.destination
    ? getSharedMorphIds(transition.source, transition.destination)
    : new Set<string>();
  const visible = !!config?.visible;
  const { width } = useWindowDimensions();
  const supportsProgressiveGlass = isIOS26OrLater();
  const standardHeight = supportsProgressiveGlass
    ? DESIGN_TOKENS.layout.iosNativeStandardHeaderHeight
    : config?.standardHeight ?? DEFAULT_HEIGHT;
  const expandedHeight = config?.expandedHeight;
  const scrollY = config?.scrollY;
  const bottomHeight = config?.bottomHeight ?? 0;
  const collapseRange = getExpandedHeaderCollapseRange(expandedHeight, standardHeight);
  const reduceMotion = useReducedMotion();
  const [compactTitleVisible, setCompactTitleVisible] = useState(true);
  const collapseProgress = useDerivedValue(() => {
    if (expandedTitlePinned) return 0;
    if (!scrollY || collapseRange <= 0) return 1;
    const progress = getExpandedHeaderCollapseProgress(scrollY.value, collapseRange);
    return reduceMotion ? (progress >= 0.5 ? 1 : 0) : progress;
  }, [collapseRange, expandedTitlePinned, reduceMotion, scrollY]);

  useAnimatedReaction(
    () => collapseProgress.value >= COMPACT_TITLE_THRESHOLD,
    (isCollapsed, previous) => {
      if (isCollapsed !== previous) {
        runOnJS(setCompactTitleVisible)(isCollapsed);
      }
    },
    [collapseProgress],
  );

  const legacyGlassSurfaceStyle = useAnimatedStyle(() => {
    const expandedContentHeight = Math.max(
      0,
      (expandedHeight ?? standardHeight) - standardHeight,
    );
    return {
      height:
        insets.top +
        standardHeight +
        bottomHeight +
        expandedContentHeight * (1 - collapseProgress.value),
    };
  }, [bottomHeight, collapseProgress, expandedHeight, insets.top, standardHeight]);

  if (Platform.OS !== "ios") return null;
  if (supportsProgressiveGlass) {
    if (!visible) return null;
    return (
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.root,
          { height: insets.top + (expandedHeight ?? standardHeight) + bottomHeight },
        ]}
      >
        {config.bottom && bottomHeight > 0 ? (
          <NativeBottomOverlay
            key={`glass:${config.expandedTitle}`}
            scrollY={scrollY}
            collapseRange={collapseRange}
            pinned={expandedTitlePinned}
            reduceMotion={reduceMotion}
            pointerEvents="none"
            style={[
              styles.nativeBottomOverlay,
              {
                top: insets.top + standardHeight,
                height: Math.max(
                  0,
                  (expandedHeight ?? standardHeight) - standardHeight + bottomHeight,
                ),
              },
            ]}
          >
            <IOSProgressiveGlassBackground
              scrollY={scrollY}
              collapseRange={collapseRange}
            />
          </NativeBottomOverlay>
        ) : null}
        {config?.expandedTitle && expandedHeight != null && scrollY ? (
          <SkiaCollapsingHeaderTitle
            config={config}
            width={width}
            insetLeft={insets.left}
            insetRight={insets.right}
            insetTop={insets.top}
            standardHeight={standardHeight}
            expandedHeight={expandedHeight}
            collapseProgress={collapseProgress}
            onExpandedHeightChange={config.onExpandedHeightChange}
          />
        ) : null}
        {config?.bottom && bottomHeight > 0 ? (
          <NativeBottomOverlay
            key={`slot:${config.expandedTitle}`}
            scrollY={scrollY}
            collapseRange={collapseRange}
            pinned={expandedTitlePinned}
            reduceMotion={reduceMotion}
            pointerEvents="box-none"
            style={[
              styles.nativeBottomOverlay,
              {
                top: insets.top + standardHeight,
                height: bottomHeight,
              },
            ]}
          >
            {config.bottom}
          </NativeBottomOverlay>
        ) : null}
      </Animated.View>
    );
  }

  const hostHeight = visible ? insets.top + standardHeight : 0;
  const surfaceHeight = visible
    ? insets.top + (expandedHeight ?? standardHeight) + bottomHeight
    : 0;
  const collapsedSurfaceHeight = insets.top + standardHeight + bottomHeight;
  const expandedCopyHeight = Math.max(
    0,
    (expandedHeight ?? standardHeight) - standardHeight - bottomHeight,
  );
  const row = config ? (
    <NativeHeaderRow
      config={config}
      width={width}
      insetLeft={insets.left}
      insetRight={insets.right}
      sharedMorphIds={sharedMorphIds}
      compactTitleVisible={compactTitleVisible}
      reduceMotion={reduceMotion}
    />
  ) : (
    <Spacer modifiers={[frame({ width, height: 0 })]} />
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.root, { height: hostHeight }]}
    >
      {visible &&
      expandedHeight != null &&
      collapseRange > 0 &&
      scrollY ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.skiaSurface,
            { width, height: surfaceHeight },
          ]}
        >
          <SkiaCollapsingHeaderSurface
            width={width}
            expandedHeight={surfaceHeight}
            collapsedHeight={collapsedSurfaceHeight}
            surfaceColor="#151518"
            collapseProgress={collapseProgress}
          />
        </Animated.View>
      ) : null}
      {visible ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.legacyGlassSurface, { width }, legacyGlassSurfaceStyle]}
        >
          <IOSProgressiveGlassBackground
            scrollY={scrollY}
            collapseRange={collapseRange}
          />
        </Animated.View>
      ) : null}
      {/* Keep the nav title and action hit targets stationary during list scroll. */}
      <Animated.View
        pointerEvents="box-none"
        style={[styles.nativeHeaderRowMotion, { width, height: hostHeight }]}
      >
        <Host
          ignoreSafeArea="all"
          pointerEvents="auto"
          style={{ width, height: hostHeight }}
        >
          <Namespace id={NAMESPACE_ID}>
            <VStack
              spacing={0}
              modifiers={[
                frame({ width, height: hostHeight }),
                animation(Animation.spring({ duration: 0.38, bounce: 0.08 }), snapshot.animationId),
              ]}
            >
              <Spacer modifiers={[frame({ width, height: insets.top })]} />
              {row}
            </VStack>
          </Namespace>
        </Host>
      </Animated.View>
      {visible && expandedHeight != null && config?.expandedTitle ? (
        <ExpandedHeaderTitle
          config={config}
          width={width}
          insetLeft={insets.left}
          insetRight={insets.right}
          top={insets.top + standardHeight}
          height={expandedCopyHeight}
          collapseRange={collapseRange}
          collapseProgress={collapseProgress}
          compactTitleVisible={compactTitleVisible}
        />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
  },
  nativeBottomOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 1000,
  },
  skiaSurface: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  legacyGlassSurface: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    overflow: "hidden",
  },
  nativeHeaderRowMotion: {
    alignSelf: "stretch",
    overflow: "visible",
  },
  expandedTitle: {
    position: "absolute",
    left: 0,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  accessory: {
    justifyContent: "center",
    alignItems: "center",
  },
});
