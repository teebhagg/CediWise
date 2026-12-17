import type { SmartTip } from "@/types/smartTip";
import { pickSmartTip } from "@/utils/smartTips/pickTip";

const base = (over: Partial<SmartTip>): SmartTip => ({
  id: "a",
  kind: "budget.running_out",
  screen: "budget",
  tone: "careful",
  title: "Transport is going fast",
  body: "You have used most of it.",
  score: 1,
  questions: ["Why?", "What now?", "Show me"],
  ...over,
});
const now = new Date("2026-12-17T10:00:00Z");

describe("pickSmartTip", () => {
  it("returns null when there are no tips", () => {
    expect(pickSmartTip({ tips: [], mutedUntilByKind: {}, tier: "sme", now })).toBeNull();
  });

  it("shows the highest score", () => {
    const low = base({ id: "low", score: 1 });
    const high = base({ id: "high", score: 5 });
    expect(pickSmartTip({ tips: [low, high], mutedUntilByKind: {}, tier: "sme", now })?.id).toBe("high");
  });

  it("breaks ties the same way every time", () => {
    const x = base({ id: "b", score: 3 });
    const y = base({ id: "a", score: 3 });
    const first = pickSmartTip({ tips: [x, y], mutedUntilByKind: {}, tier: "sme", now });
    const second = pickSmartTip({ tips: [y, x], mutedUntilByKind: {}, tier: "sme", now });
    expect(first?.id).toBe("a");
    expect(second?.id).toBe("a");
  });

  it("skips a muted kind until the mute ends", () => {
    const tip = base({ id: "t", kind: "budget.running_out" });
    const muted = { "budget.running_out": "2026-12-20T00:00:00Z" };
    expect(pickSmartTip({ tips: [tip], mutedUntilByKind: muted, tier: "sme", now })).toBeNull();
    const later = new Date("2026-12-21T00:00:00Z");
    expect(pickSmartTip({ tips: [tip], mutedUntilByKind: muted, tier: "sme", now: later })?.id).toBe("t");
  });

  it("gives free users only Home tips", () => {
    const home = base({ id: "home", screen: "home" });
    const budget = base({ id: "budget", screen: "budget", score: 9 });
    expect(pickSmartTip({ tips: [budget, home], mutedUntilByKind: {}, tier: "free", now })?.id).toBe("home");
  });

  it("never gives free users a change preview", () => {
    const preview = base({
      id: "p",
      screen: "home",
      score: 9,
      action: { label: "Move ₵100", run: "preview", target: "transport" },
    });
    expect(pickSmartTip({ tips: [preview], mutedUntilByKind: {}, tier: "free", now })).toBeNull();
    expect(pickSmartTip({ tips: [preview], mutedUntilByKind: {}, tier: "budget", now })?.id).toBe("p");
  });

  it("filters to one screen when asked", () => {
    const home = base({ id: "h", screen: "home", score: 9 });
    const budget = base({ id: "b", screen: "budget", score: 1 });
    expect(pickSmartTip({ tips: [home, budget], mutedUntilByKind: {}, tier: "sme", now, screen: "budget" })?.id).toBe("b");
  });
});
