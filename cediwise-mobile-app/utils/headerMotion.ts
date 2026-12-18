import { DESIGN_TOKENS } from "@/constants/designTokens";

/** Header travel distance shared by expanded titles and their scroll-edge material. */
export function getExpandedHeaderCollapseRange(
  expandedHeight: number | undefined,
  standardHeight: number,
): number {
  "worklet";
  return Math.max(0, (expandedHeight ?? standardHeight) - standardHeight);
}

/** Scroll offset where the expanded header reaches its standard-size snap point. */
export function getExpandedHeaderCollapseSnapOffset(collapseRange: number): number {
  "worklet";
  return Math.max(0, collapseRange);
}

/** One scroll-to-collapse mapping shared by header titles, surfaces, and glass. */
export function getExpandedHeaderCollapseProgress(
  scrollOffset: number,
  collapseRange: number,
): number {
  "worklet";
  if (collapseRange <= 0) return 1;
  const { collapseEasePower } = DESIGN_TOKENS.motion.expandedHeader;
  const snapOffset = getExpandedHeaderCollapseSnapOffset(collapseRange);
  const linearProgress = Math.max(0, Math.min(1, scrollOffset / snapOffset));
  return 1 - Math.pow(1 - linearProgress, collapseEasePower);
}

/** Blur strength advances with the same collapse progress as header opacity. */
export function getExpandedHeaderBlurIntensity(progress: number): number {
  "worklet";
  const clampedProgress = Math.max(0, Math.min(1, progress));
  const maxIntensity = DESIGN_TOKENS.motion.expandedHeader.progressiveBlur.intensity;
  return Math.max(1, maxIntensity * clampedProgress);
}
