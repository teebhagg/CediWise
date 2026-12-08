/**
 * Pure layout for the launch wordmark. Letters are placed by their advance
 * widths (normal type spacing), not their ink bounds, which the italic skew
 * widens and which left visible gaps between letters.
 */
export type WordmarkGlyph = {
  letter: string;
  /** Position inside the full wordmark. */
  startX: number;
  /** Position once the wordmark has collapsed into the monogram. */
  endX: number;
  /** 0 = stays in the monogram; 1+ = fade order, outermost letters first. */
  fadeOrder: number;
};

/** "CediWise": C and W stay; each suffix folds into its initial. */
const KEPT = [0, 4];

export function layoutWordmark(
  text: string,
  advances: number[],
  canvasWidth: number,
): WordmarkGlyph[] {
  const letters = Array.from(text);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const wordStart = (canvasWidth - sum(advances)) / 2;
  const monogramStart =
    (canvasWidth - sum(KEPT.map((i) => advances[i] ?? 0))) / 2;

  let x = wordStart;
  return letters.map((letter, index) => {
    const anchor = index < KEPT[1]! ? KEPT[0]! : KEPT[1]!;
    const suffixEnd = anchor === KEPT[0] ? KEPT[1]! - 1 : letters.length - 1;
    const glyph = {
      letter,
      startX: x,
      endX: anchor === KEPT[0]
        ? monogramStart
        : monogramStart + (advances[KEPT[0]!] ?? 0),
      fadeOrder: index === anchor ? 0 : suffixEnd - index + 1,
    };
    x += advances[index] ?? 0;
    return glyph;
  });
}

/**
 * Largest phone-shaped rectangle that fits inside the skewed "C" stroke
 * (Figtree Bold, skew -0.2): centre from the glyph origin on the baseline, and
 * size, all in font-size units.
 */
const C_STROKE_RECT = { x: 0.179, y: -0.276, width: 0.119, height: 0.26 };

/**
 * Camera target that turns the whole screen green: the point of the "C" to push
 * into, and the scale at which the stroke around it just covers the screen. A
 * tight scale keeps the stroke edges visible while the push eases out.
 */
export function cStrokeZoom(
  originX: number,
  baseline: number,
  fontSize: number,
  width: number,
  height: number,
  overshoot: number,
): { x: number; y: number; scale: number } {
  return {
    x: originX + C_STROKE_RECT.x * fontSize,
    y: baseline + C_STROKE_RECT.y * fontSize,
    scale: Math.max(
      width / (C_STROKE_RECT.width * fontSize),
      height / (C_STROKE_RECT.height * fontSize),
    ) * overshoot,
  };
}
