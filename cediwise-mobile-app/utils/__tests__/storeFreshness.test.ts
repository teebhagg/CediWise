import { createFreshness, keepIfSame } from "../storeFreshness";

describe("createFreshness", () => {
  afterEach(() => jest.useRealTimers());

  it("is fresh only for the same user within the window", () => {
    jest.useFakeTimers();
    const freshness = createFreshness(1000);
    expect(freshness.isFresh("a")).toBe(false);
    freshness.mark("a");
    expect(freshness.isFresh("a")).toBe(true);
    expect(freshness.isFresh("b")).toBe(false);
    jest.advanceTimersByTime(1000);
    expect(freshness.isFresh("a")).toBe(false);
  });

  it("forgets the load when cleared", () => {
    const freshness = createFreshness();
    freshness.mark("a");
    freshness.clear();
    expect(freshness.isFresh("a")).toBe(false);
  });
});

describe("keepIfSame", () => {
  it("returns the previous array for equal data and the new one otherwise", () => {
    const previous = [{ id: 1 }];
    expect(keepIfSame(previous, [{ id: 1 }])).toBe(previous);
    const changed = [{ id: 2 }];
    expect(keepIfSame(previous, changed)).toBe(changed);
  });
});
