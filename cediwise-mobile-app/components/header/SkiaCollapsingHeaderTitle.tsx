import {
  Canvas,
  Group,
  Text as SkiaText,
  useFont,
} from "@shopify/react-native-skia";
import React, { useEffect, useMemo } from "react";
import { StyleSheet, Text } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  type SharedValue,
} from "react-native-reanimated";

import {
  isHeaderButton,
  type HeaderControlSpec,
  type ScreenHeaderConfig,
} from "@/components/header/headerTypes";
import { getIOSHeaderButtonWidth } from "@/components/header/IOSHeaderButton";
import { DESIGN_TOKENS } from "@/constants/designTokens";

const { titleSize: TITLE_FONT_SIZE, compactTitleSize: COMPACT_FONT_SIZE,
  titleLineHeight: TITLE_LINE_HEIGHT, subtitleLineHeight: SUBTITLE_LINE_HEIGHT,
  titleBottomInset: TITLE_BOTTOM_INSET, subtitleGap: SUBTITLE_GAP,
} = DESIGN_TOKENS.typography.expandedHeader;
const SUBTITLE_FONT_SIZE = DESIGN_TOKENS.typography.expandedHeader.subtitleSize;
const MIN_CENTERED_TITLE_WIDTH = 112;

function getControlWidth(control?: HeaderControlSpec): number {
  if (!control) return 0;
  return isHeaderButton(control) ? getIOSHeaderButtonWidth(control) : 44;
}

function truncateToWidth(
  font: NonNullable<ReturnType<typeof useFont>>,
  text: string,
  maxWidth: number,
): string {
  if (font.measureText(text).width <= maxWidth) return text;
  let truncated = text;
  while (truncated.length > 1 && font.measureText(`${truncated}…`).width > maxWidth) {
    truncated = truncated.slice(0, -1).trimEnd();
  }
  return `${truncated}…`;
}

type SkiaCollapsingHeaderTitleProps = {
  config: ScreenHeaderConfig;
  width: number;
  insetLeft: number;
  insetRight: number;
  insetTop: number;
  standardHeight: number;
  expandedHeight: number;
  collapseProgress: SharedValue<number>;
  onExpandedHeightChange?: (height: number) => void;
};

function wrapTitle(
  font: NonNullable<ReturnType<typeof useFont>>,
  title: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (font.measureText(word).width > maxWidth) {
      if (line) lines.push(line);
      line = "";
      lines.push(truncateToWidth(font, word, maxWidth));
      continue;
    }
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  if (lines.length <= maxLines) return lines;
  const visible = lines.slice(0, maxLines);
  let last = visible[maxLines - 1];
  while (last.length > 1 && font.measureText(`${last}…`).width > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  visible[maxLines - 1] = `${last}…`;
  return visible;
}

export function SkiaCollapsingHeaderTitle({
  config,
  width,
  insetLeft,
  insetRight,
  insetTop,
  standardHeight,
  expandedHeight,
  collapseProgress,
  onExpandedHeightChange,
}: SkiaCollapsingHeaderTitleProps) {
  const expandedFont = useFont(require("../../assets/fonts/Figtree-Bold.ttf"), TITLE_FONT_SIZE);
  const compactFont = useFont(require("../../assets/fonts/Figtree-Medium.ttf"), COMPACT_FONT_SIZE);
  const subtitleFont = useFont(require("../../assets/fonts/Figtree-Regular.ttf"), SUBTITLE_FONT_SIZE);
  const reduceMotion = useReducedMotion();
  const expandedTitle = config.expandedTitle ?? config.title;
  const compactTitle = config.collapsedTitle ?? config.title;
  const subtitle = config.expandedSubtitle;
  const expandedTitleTopSpacing = config.expandedTitleTopSpacing ?? 0;
  const expandedCentered = config.expandedCentered ?? config.centered ?? false;
  const leftPadding = Math.max(20, insetLeft);
  const rightPadding = Math.max(20, insetRight);
  const rowWidth = Math.max(0, width - leftPadding - rightPadding);
  const leadingWidth = getControlWidth(config.leading);
  const actionWidth = config.actions.reduce((total, control) => total + getControlWidth(control), 0) +
    Math.max(0, config.actions.length - 1) * 6;
  const centeredSide = Math.max(
    leadingWidth || config.centeredSideWidth || 44,
    actionWidth || config.centeredSideWidth || 44,
  );
  const centeredTitleWidth = Math.max(0, rowWidth - 2 * centeredSide - 16);
  const compactCentered = config.centered === true && centeredTitleWidth >= MIN_CENTERED_TITLE_WIDTH;
  const compactAvailableWidth = compactCentered
    ? centeredTitleWidth
    : Math.max(
        0,
        rowWidth - leadingWidth - actionWidth - (leadingWidth ? 12 : 0) - (actionWidth ? 12 : 0),
      );
  const contentWidth = Math.max(1, rowWidth);
  const expandedLines = useMemo(
    () => expandedFont
      ? wrapTitle(expandedFont, expandedTitle, contentWidth, 2)
      : [expandedTitle],
    [contentWidth, expandedFont, expandedTitle],
  );
  const compactLines = useMemo(
    () => compactFont
      ? wrapTitle(compactFont, compactTitle, Math.max(1, compactAvailableWidth), 1)
      : [compactTitle],
    [compactAvailableWidth, compactFont, compactTitle],
  );
  const subtitleLines = useMemo(
    () => !subtitle
      ? []
      : subtitleFont
        ? wrapTitle(subtitleFont, subtitle, contentWidth, 2)
        : [subtitle],
    [contentWidth, subtitle, subtitleFont],
  );
  const compactText = compactLines[0] ?? compactTitle;
  const sameTitleCanScale = expandedTitle === compactTitle && expandedLines.length === 1;
  const titleStartX = expandedCentered
    ? (width - (expandedFont?.measureText(expandedLines[0] ?? expandedTitle).width ?? contentWidth)) / 2
    : leftPadding;
  const expandedLastLineWidth = Math.max(
    0,
    ...expandedLines.map((line) => expandedFont?.measureText(line).width ?? contentWidth),
  );
  const titleMetrics = expandedFont?.getMetrics();
  const compactMetrics = compactFont?.getMetrics();
  const subtitleMetrics = subtitleFont?.getMetrics();
  const top = insetTop + standardHeight;
  const titleAreaHeight = Math.max(0, expandedHeight - standardHeight);
  const subtitleLastBaseline =
    top + titleAreaHeight - TITLE_BOTTOM_INSET - (subtitleMetrics?.descent ?? 4) +
    expandedTitleTopSpacing;
  const subtitleFirstBaseline =
    subtitleLastBaseline - Math.max(0, subtitleLines.length - 1) * SUBTITLE_LINE_HEIGHT;
  const lastTitleBaseline = subtitle
    ? subtitleFirstBaseline + (subtitleMetrics?.ascent ?? -14) - SUBTITLE_GAP - (titleMetrics?.descent ?? 7)
    : top + titleAreaHeight - TITLE_BOTTOM_INSET - (titleMetrics?.descent ?? 7) +
      expandedTitleTopSpacing;
  const firstTitleBaseline = lastTitleBaseline - Math.max(0, expandedLines.length - 1) * TITLE_LINE_HEIGHT;
  const compactBaseline = insetTop + standardHeight / 2 -
    ((compactMetrics?.ascent ?? -13) + (compactMetrics?.descent ?? 4)) / 2;
  const compactWidth = compactFont?.measureText(compactText).width ?? contentWidth;
  const compactX = compactCentered
    ? (width - compactWidth) / 2
    : leftPadding + leadingWidth + (leadingWidth ? 12 : 0);
  const scaledCompactWidth = expandedFont?.measureText(expandedTitle).width ?? expandedLastLineWidth;
  const compactTargetX = compactCentered
    ? (width - scaledCompactWidth * (COMPACT_FONT_SIZE / TITLE_FONT_SIZE)) / 2
    : compactX;
  const scaledTitleStartX = expandedCentered
    ? width / 2 - scaledCompactWidth * (COMPACT_FONT_SIZE / TITLE_FONT_SIZE) / 2
    : titleStartX;
  const canScaleIntoCompactTitle = sameTitleCanScale &&
    scaledCompactWidth * (COMPACT_FONT_SIZE / TITLE_FONT_SIZE) <= compactAvailableWidth;
  const scaleOriginX = expandedCentered ? width / 2 : titleStartX;
  const measuredExpandedHeight =
    standardHeight +
    expandedLines.length * TITLE_LINE_HEIGHT +
    (subtitleLines.length > 0
      ? SUBTITLE_GAP + subtitleLines.length * SUBTITLE_LINE_HEIGHT
      : 0) +
    TITLE_BOTTOM_INSET;

  useEffect(() => {
    onExpandedHeightChange?.(measuredExpandedHeight);
  }, [measuredExpandedHeight, onExpandedHeightChange]);

  const expandedTransform = useDerivedValue(() => {
    const raw = collapseProgress.value;
    const progress = reduceMotion ? (raw >= 0.5 ? 1 : 0) : raw;
    const targetX = canScaleIntoCompactTitle ? compactTargetX : compactX;
    return [
      { translateX: (targetX - scaledTitleStartX) * progress },
      { translateY: (compactBaseline - lastTitleBaseline) * progress },
      { scale: 1 - (1 - COMPACT_FONT_SIZE / TITLE_FONT_SIZE) * progress },
    ];
  }, [
    collapseProgress,
    compactBaseline,
    compactX,
    compactTargetX,
    compactCentered,
    canScaleIntoCompactTitle,
    lastTitleBaseline,
    reduceMotion,
    sameTitleCanScale,
    scaledTitleStartX,
    titleStartX,
    expandedCentered,
  ]);
  const expandedOpacity = useDerivedValue(() => {
    if (canScaleIntoCompactTitle) return 1;
    const raw = collapseProgress.value;
    const progress = reduceMotion ? (raw >= 0.5 ? 1 : 0) : raw;
    return interpolate(progress, [0, 0.45, 1], [1, 0.92, 0]);
  }, [canScaleIntoCompactTitle, collapseProgress, reduceMotion]);
  const compactOpacity = useDerivedValue(() => {
    if (canScaleIntoCompactTitle) return 0;
    const raw = collapseProgress.value;
    const progress = reduceMotion ? (raw >= 0.5 ? 1 : 0) : raw;
    return interpolate(progress, [0, 0.48, 1], [0, 0.08, 1]);
  }, [canScaleIntoCompactTitle, collapseProgress, reduceMotion]);
  const subtitleMotionStyle = useAnimatedStyle(() => {
    const raw = collapseProgress.value;
    const progress = reduceMotion ? (raw >= 0.5 ? 1 : 0) : raw;
    const subtitleRevealProgress = DESIGN_TOKENS.motion.expandedHeader.subtitleRevealProgress;
    return {
      opacity: interpolate(
        progress,
        [0, subtitleRevealProgress * 0.55, subtitleRevealProgress, 1],
        [1, 0.65, 0, 0],
      ),
    };
  }, [collapseProgress, reduceMotion]);
  if (!expandedFont || !compactFont) return null;

  const titleLabel = subtitle ? `${expandedTitle}. ${subtitle}` : expandedTitle;
  return (
    <Animated.View
      accessible
      accessibilityRole="header"
      accessibilityLabel={titleLabel}
      pointerEvents="box-none"
      style={[styles.root, { width, height: insetTop + expandedHeight }]}
    >
      <Canvas pointerEvents="none" style={{ width, height: insetTop + expandedHeight }}>
        <Group
          origin={{ x: scaleOriginX, y: lastTitleBaseline }}
          transform={expandedTransform}
          opacity={expandedOpacity}
        >
          {expandedLines.map((line, index) => {
            const lineWidth = expandedFont.measureText(line).width;
            const x = expandedCentered ? (width - lineWidth) / 2 : titleStartX;
            return (
              <SkiaText
                key={`expanded-${index}`}
                x={x}
                y={firstTitleBaseline + index * TITLE_LINE_HEIGHT}
                text={line}
                font={expandedFont}
                color="#F8FAFC"
              />
            );
          })}
        </Group>
        {!canScaleIntoCompactTitle ? (
          <Group opacity={compactOpacity}>
            <SkiaText
              x={compactX}
              y={compactBaseline}
              text={compactText}
              font={compactFont}
              color="#F8FAFC"
            />
          </Group>
        ) : null}
      </Canvas>
      {subtitle && subtitleFont ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.subtitlePosition,
            {
              top: subtitleFirstBaseline + (subtitleMetrics?.ascent ?? -14),
              left: expandedCentered ? leftPadding : titleStartX,
              width: contentWidth,
              height: subtitleLines.length * SUBTITLE_LINE_HEIGHT,
            },
            subtitleMotionStyle,
          ]}
        >
          <Text
            // Line positions are measured at the fixed size.
            maxFontSizeMultiplier={1}
            numberOfLines={2}
            style={[
              styles.subtitle,
              { textAlign: expandedCentered ? "center" : "left" },
            ]}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {subtitle}
          </Text>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    left: 0,
    overflow: "hidden",
  },
  subtitlePosition: {
    position: "absolute",
    height: SUBTITLE_LINE_HEIGHT,
    justifyContent: "center",
  },
  subtitle: {
    color: "#94A3B8",
    fontSize: 15,
    lineHeight: SUBTITLE_LINE_HEIGHT,
    fontFamily: "Figtree-Regular",
  },
});
