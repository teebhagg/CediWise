import { Platform } from "react-native";

import {
  DEFAULT_BOTTOM_HEIGHT,
  DEFAULT_EXPANDED_HEIGHT,
  DEFAULT_STANDARD_HEIGHT,
  getExpandedHeaderHeight,
} from "@/components/CediWiseHeader";
import { isIOS26OrLater } from "@/components/header/IOSHeaderButton";

/** Extra space between header chrome (incl. bottom slot) and first scroll row. */
export const HEADER_BODY_CONTENT_GAP = 12;

/** Default gap below an `ExpandedHeader` (expanded state). */
export const HEADER_CONTENT_GAP = 12;

export function usesIOS26NativeHeader(): boolean {
  return Platform.OS === "ios" && isIOS26OrLater();
}

const EMPTY_NATIVE_HEADER_SNAP_PROPS: Record<string, never> = {};

/** Normalizes the iOS automatic inset so header collapse animations start at zero. */
export function getNativeHeaderNormalizedScrollOffset(event: {
  contentOffset: { y: number };
  contentInset?: { top: number };
}): number {
  "worklet";
  return Math.max(0, event.contentOffset.y + (event.contentInset?.top ?? 0));
}

/** The shared header and scroll content use one explicit safe-area offset. */
export function getNativeHeaderScrollInsetAdjustmentBehavior(): "never" {
  return "never";
}

/**
 * Do not force iOS 26 scroll snapping for the expanded header. UIKit's native
 * navigation bar and the shared scroll value already animate the collapse; a
 * `snapToOffsets` override also snaps the whole content list after the gesture.
 */
export function getNativeExpandedHeaderSnapProps(
  _expandedHeight: number = DEFAULT_EXPANDED_HEIGHT,
): Record<string, never> {
  return EMPTY_NATIVE_HEADER_SNAP_PROPS;
}

/** Content padding below the expanded native header overlay. */
export function getExpandedHeaderNativeScrollPaddingTop(
  insetTop: number,
  options?: {
    expandedHeight?: number;
    bottomHeight?: number;
    contentGap?: number;
  },
): number {
  if (usesIOS26NativeHeader()) {
    return (
      insetTop +
      (options?.expandedHeight ?? DEFAULT_EXPANDED_HEIGHT) +
      (options?.bottomHeight ?? 0) +
      (options?.contentGap ?? HEADER_CONTENT_GAP)
    );
  }
  return getExpandedHeaderScrollPaddingTop(insetTop, options);
}

/** First content row starts below `StandardHeader` (no `bottom` slot). */
export function getStandardHeaderBodyOffsetTop(
  insetTop: number,
  standardHeight: number = DEFAULT_STANDARD_HEIGHT,
): number {
  return insetTop + standardHeight + HEADER_BODY_CONTENT_GAP;
}

/** First content row starts below `StandardHeader` + `bottom` (e.g. filter chips). */
export function getStandardHeaderWithBottomBodyOffsetTop(
  insetTop: number,
  options?: { standardHeight?: number; bottomHeight?: number },
): number {
  const sh = options?.standardHeight ?? DEFAULT_STANDARD_HEIGHT;
  const bh = options?.bottomHeight ?? DEFAULT_BOTTOM_HEIGHT;
  return insetTop + sh + bh + HEADER_BODY_CONTENT_GAP;
}

/**
 * `paddingTop` for scroll/list content under an `ExpandedHeader` (expanded state).
 */
export function getExpandedHeaderScrollPaddingTop(
  insetTop: number,
  options?: {
    expandedHeight?: number;
    bottomHeight?: number;
    contentGap?: number;
  },
): number {
  const gap = options?.contentGap ?? HEADER_CONTENT_GAP;
  return (
    getExpandedHeaderHeight({
      expandedHeight: options?.expandedHeight ?? DEFAULT_EXPANDED_HEIGHT,
      bottomHeight: options?.bottomHeight ?? 0,
      insetTop,
    }) + gap
  );
}
