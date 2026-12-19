import { CALL_SIGNS } from "@/constants/scamCalls";
import { isLevelUnlocked, SCAM_LEVELS, starsFor } from "@/constants/scamGame";

describe("Real or Scam levels", () => {
  it("has five named levels of ten scenarios with unique ids and labels", () => {
    expect(SCAM_LEVELS.map((level) => level.name)).toEqual(["Beginner", "Catch On", "Aware", "Detect", "Stay Woke"]);
    for (const level of SCAM_LEVELS) expect(level.scenarios).toHaveLength(10);
    const all = SCAM_LEVELS.flatMap((level) => level.scenarios);
    expect(new Set(all.map((item) => item.id)).size).toBe(50);
    expect(new Set(all.map((item) => item.label)).size).toBe(50);
  });

  it("mixes real and scam in every level, so one answer cannot pass", () => {
    for (const level of SCAM_LEVELS) {
      const real = level.scenarios.filter((item) => item.verdict === "genuine").length;
      expect(real).toBeGreaterThanOrEqual(4);
      expect(10 - real).toBeGreaterThanOrEqual(4);
    }
  });

  it("opens a level only after the one before it is passed", () => {
    expect(isLevelUnlocked(1, {})).toBe(true);
    expect(isLevelUnlocked(2, { 1: 6 })).toBe(false);
    expect(isLevelUnlocked(2, { 1: 7 })).toBe(true);
    expect(isLevelUnlocked(3, { 1: 10 })).toBe(false);
  });

  it("awards stars from the pass mark", () => {
    expect([6, 7, 9, 10].map(starsFor)).toEqual([0, 1, 2, 3]);
  });

  it("lists ten distinct warning signs for The Call", () => {
    expect(CALL_SIGNS).toHaveLength(10);
    expect(new Set(CALL_SIGNS.map((item) => item.id)).size).toBe(10);
    for (const item of CALL_SIGNS) expect(item.heard && item.sign && item.why && item.action).toBeTruthy();
  });
});
