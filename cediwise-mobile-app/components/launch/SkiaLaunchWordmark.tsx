import {
  Canvas,
  Group,
  Text as SkiaText,
  useFont,
} from "@shopify/react-native-skia";
import { authTokens } from "@/constants/authTokens";
import {
  cStrokeZoom,
  layoutWordmark,
  type WordmarkGlyph,
} from "@/components/launch/wordmarkLayout";
import { LAUNCH_MOTION } from "@/constants/launchMotion";
import { useEffect, useMemo, useRef } from "react";
import {
  useDerivedValue,
  type SharedValue,
} from "react-native-reanimated";

const FONT = require("../../assets/fonts/Figtree-Bold.ttf");
const WORDMARK = "CediWise";
const MONOGRAM = "CW";
const SKEW = -0.2;

export const LAUNCH_TIMING = LAUNCH_MOTION;

type Props = {
  width: number;
  height: number;
  progress: SharedValue<number>;
  reducedMotion: boolean;
  onReady: () => void;
};

type SkFont = NonNullable<ReturnType<typeof useFont>>;

/** Displays the wordmark, then folds its letters into CW on Skia. */
export function SkiaLaunchWordmark({
  width,
  height,
  progress,
  reducedMotion,
  onReady,
}: Props) {
  const titleSize = Math.min(42, width * 0.11);
  const loadedFont = useFont(FONT, titleSize);
  const font = useMemo(() => {
    loadedFont?.setSkewX(SKEW);
    return loadedFont;
  }, [loadedFont]);
  const readyReported = useRef(false);

  useEffect(() => {
    if (font && !readyReported.current) {
      readyReported.current = true;
      onReady();
    }
  }, [font, onReady]);

  const glyphs = useMemo(
    () => font
      ? layoutWordmark(WORDMARK, font.getGlyphWidths(font.getGlyphIDs(WORDMARK)), width)
      : [],
    [font, width],
  );

  const elapsedMs = useDerivedValue(
    () => progress.value * LAUNCH_TIMING.durationMs,
    [progress],
  );
  const reducedTitleOpacity = useDerivedValue(
    () => (elapsedMs.value <= LAUNCH_TIMING.morphStartMs ? 1 : 0),
    [elapsedMs],
  );
  const reducedMonogramOpacity = useDerivedValue(
    () => 1 - reducedTitleOpacity.value,
    [reducedTitleOpacity],
  );

  const metrics = font?.getMetrics();
  const baseline = metrics
    ? height / 2 - (metrics.ascent + metrics.descent) / 2
    : height / 2;
  // The skew leans glyph tops to the right; shift back so the ink looks centred.
  const opticalOffset = SKEW * titleSize * 0.35;

  // The camera pushes into the "C" stroke as it sits once folded into "CW".
  const {
    x: cX,
    y: cY,
    scale: zoomTarget,
  } = cStrokeZoom(
    (glyphs[0]?.endX ?? width / 2) + opticalOffset,
    baseline,
    titleSize,
    width,
    height,
    LAUNCH_TIMING.zoomOvershoot,
  );

  const zoomTransform = useDerivedValue(() => {
    const t = easeInOut(
      (elapsedMs.value - LAUNCH_TIMING.zoomStartMs) / LAUNCH_TIMING.zoomDurationMs,
    );
    // Exponential scale reads as a constant-speed push; the stroke drifts to centre.
    return [
      { translateX: cX + (width / 2 - cX) * t },
      { translateY: cY + (height / 2 - cY) * t },
      { scale: Math.pow(zoomTarget, t) },
      { translateX: -cX },
      { translateY: -cY },
    ];
  }, [cX, cY, elapsedMs, height, width, zoomTarget]);

  if (!font) return null;

  if (reducedMotion) {
    const centredX = (text: string) =>
      (width - font.getGlyphWidths(font.getGlyphIDs(text)).reduce((a, b) => a + b, 0)) / 2 +
      opticalOffset;

    return (
      <Canvas pointerEvents="none" style={{ width, height }}>
        <Group opacity={reducedTitleOpacity}>
          <SkiaText
            x={centredX(WORDMARK)}
            y={baseline}
            text={WORDMARK}
            font={font}
            color={authTokens.brand}
          />
        </Group>
        <Group opacity={reducedMonogramOpacity}>
          <SkiaText
            x={centredX(MONOGRAM)}
            y={baseline}
            text={MONOGRAM}
            font={font}
            color={authTokens.brand}
          />
        </Group>
      </Canvas>
    );
  }

  return (
    <Canvas pointerEvents="none" style={{ width, height }}>
      <Group transform={zoomTransform}>
        {glyphs.map((glyph, index) => (
          <MorphGlyph
            key={`word-${index}`}
            glyph={glyph}
            font={font}
            progress={progress}
            baseline={baseline}
            offsetX={opticalOffset}
          />
        ))}
      </Group>
    </Canvas>
  );
}

/**
 * Every letter travels on one shared curve, so the word closes up as a single
 * movement; the letters that leave fade out one after another on the way.
 */
function MorphGlyph({
  glyph,
  font,
  progress,
  baseline,
  offsetX,
}: {
  glyph: WordmarkGlyph;
  font: SkFont;
  progress: SharedValue<number>;
  baseline: number;
  offsetX: number;
}) {
  const transform = useDerivedValue(() => {
    const elapsed = progress.value * LAUNCH_TIMING.durationMs;
    const moved = easeInOut(
      (elapsed - LAUNCH_TIMING.morphStartMs) / LAUNCH_TIMING.morphDurationMs,
    );
    return [{ translateX: (glyph.endX - glyph.startX) * moved }];
  }, [glyph.endX, glyph.startX, progress]);
  const opacity = useDerivedValue(() => {
    if (glyph.fadeOrder === 0) return 1;
    const elapsed = progress.value * LAUNCH_TIMING.durationMs;
    const start = LAUNCH_TIMING.morphStartMs +
      (glyph.fadeOrder - 1) * LAUNCH_TIMING.glyphFadeStaggerMs;
    return 1 - easeInOut((elapsed - start) / LAUNCH_TIMING.glyphFadeDurationMs);
  }, [glyph.fadeOrder, progress]);

  return (
    <Group opacity={opacity} transform={transform}>
      <SkiaText
        x={glyph.startX + offsetX}
        y={baseline}
        text={glyph.letter}
        font={font}
        color={authTokens.brand}
      />
    </Group>
  );
}

/** Ease-in-out cubic. */
function easeInOut(value: number): number {
  "worklet";
  const t = Math.max(0, Math.min(1, value));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
