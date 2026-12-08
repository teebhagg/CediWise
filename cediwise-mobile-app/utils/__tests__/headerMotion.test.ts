import {
  getExpandedHeaderBlurIntensity,
  getExpandedHeaderCollapseProgress,
  getExpandedHeaderCollapseRange,
  getExpandedHeaderCollapseSnapOffset,
} from "../headerMotion";

describe("expanded header motion", () => {
  it("progresses blur strength from expanded to compact with the collapse", () => {
    expect(getExpandedHeaderBlurIntensity(0)).toBe(1);
    expect(getExpandedHeaderBlurIntensity(0.5)).toBe(38);
    expect(getExpandedHeaderBlurIntensity(1)).toBe(76);
  });

  it("clamps blur intensity to its configured range", () => {
    expect(getExpandedHeaderBlurIntensity(-1)).toBe(1);
    expect(getExpandedHeaderBlurIntensity(2)).toBe(76);
  });

  it("uses the same travel distance for collapse and the native snap point", () => {
    const collapseRange = getExpandedHeaderCollapseRange(164, 44);

    expect(collapseRange).toBe(120);
    expect(getExpandedHeaderCollapseSnapOffset(collapseRange)).toBe(120);
  });

  it("treats a standard header as already collapsed", () => {
    expect(getExpandedHeaderCollapseRange(undefined, 44)).toBe(0);
    expect(getExpandedHeaderCollapseProgress(0, 0)).toBe(1);
  });

  it("starts expanded, accelerates toward compact, and reaches the endpoint", () => {
    expect(getExpandedHeaderCollapseProgress(0, 120)).toBe(0);
    expect(getExpandedHeaderCollapseProgress(60, 120)).toBe(0.875);
    expect(getExpandedHeaderCollapseProgress(120, 120)).toBe(1);
  });

  it("clamps overscroll and remains monotonic across the collapse range", () => {
    expect(getExpandedHeaderCollapseProgress(-12, 120)).toBe(0);
    expect(getExpandedHeaderCollapseProgress(132, 120)).toBe(1);

    const progress = [0, 10, 30, 60, 90, 120].map((offset) =>
      getExpandedHeaderCollapseProgress(offset, 120),
    );

    expect(progress).toEqual([...progress].sort((left, right) => left - right));
  });
});
