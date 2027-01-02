import { frontPosition } from "@/utils/cardStack";

describe("frontPosition", () => {
  it("starts with the first card", () => {
    expect(frontPosition(["a", "b"], { id: null, at: 0 })).toBe(0);
  });
  it("keeps the front card when another arrives before it", () => {
    expect(frontPosition(["bill", "limit"], { id: "limit", at: 0 })).toBe(1);
  });
  it("brings the next card forward when the front one is dealt with", () => {
    expect(frontPosition(["a", "c"], { id: "b", at: 1 })).toBe(1);
  });
  it("falls back to the last card, and copes with none", () => {
    expect(frontPosition(["a"], { id: "c", at: 2 })).toBe(0);
    expect(frontPosition([], { id: "a", at: 0 })).toBe(0);
  });
});
