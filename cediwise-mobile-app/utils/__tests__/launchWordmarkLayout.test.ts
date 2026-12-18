import { cStrokeZoom, layoutWordmark } from "@/components/launch/wordmarkLayout";

const advances = [30, 20, 21, 10, 40, 10, 18, 20];
const glyphs = layoutWordmark("CediWise", advances, 400);

describe("launch wordmark layout", () => {
  it("spaces letters by their advance widths, with no extra gap", () => {
    glyphs.slice(1).forEach((glyph, i) => {
      expect(glyph.startX - glyphs[i]!.startX).toBe(advances[i]);
    });
    expect(glyphs[0]!.startX).toBe((400 - 169) / 2);
  });

  it("ends as a centred CW with each suffix folded into its initial", () => {
    expect(glyphs.map((g) => g.endX)).toEqual([165, 165, 165, 165, 195, 195, 195, 195]);
  });

  it("keeps C and W and fades the outermost letters first", () => {
    expect(glyphs.map((g) => g.fadeOrder)).toEqual([0, 3, 2, 1, 0, 3, 2, 1]);
  });
});

describe("launch zoom into the C", () => {
  it("scales the stroke until it covers phone and tablet screens", () => {
    for (const [width, height] of [[402, 874], [820, 1180]] as const) {
      const zoom = cStrokeZoom(100, 400, 42, width, height, 1.04);

      expect(0.119 * 42 * zoom.scale).toBeGreaterThan(width);
      expect(0.26 * 42 * zoom.scale).toBeGreaterThan(height);
      expect(zoom.x).toBeGreaterThan(100);
      expect(zoom.y).toBeLessThan(400);
    }
  });
});
