import { MESSAGE_STORIES, storyFor } from "@/components/features/literacy/scam/messageStories";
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

describe("Message stories", () => {
  const scenarios = SCAM_LEVELS.flatMap((level) => level.scenarios);

  it("covers every scenario and call sign, and nothing else", () => {
    const ids = [...scenarios, ...CALL_SIGNS].map((item) => item.id).sort();
    expect(Object.keys(MESSAGE_STORIES).sort()).toEqual(ids);
  });

  it("keeps its text short enough for the drawing", () => {
    for (const [id, story] of Object.entries(MESSAGE_STORIES)) {
      const { title, detail, parcel, sign = "", loss = "" } = story!;
      const fits = title.length <= 13 && detail.length <= 17 && parcel.length <= 8 && sign.length <= 8 && loss.length <= 6;
      expect([id, fits]).toEqual([id, true]);
      expect([id, Boolean(sign)]).toEqual([id, story!.place === "shop" || story!.place === "office"]);
    }
  });

  it("shows a loss for scams only", () => {
    for (const item of scenarios) {
      expect([item.id, Boolean(MESSAGE_STORIES[item.id]!.loss)]).toEqual([item.id, item.verdict === "scam"]);
    }
  });

  it("uses every badge for both real messages and scams, so a badge gives nothing away", () => {
    for (const badge of ["bank", "wallet", "company", "person"]) {
      const verdicts = scenarios.filter((item) => MESSAGE_STORIES[item.id]!.from === badge).map((item) => item.verdict);
      expect([badge, new Set(verdicts).size]).toEqual([badge, 2]);
    }
  });

  it("drops the story when the server rewords the message", () => {
    expect(storyFor("l1-q1", scenarios[0].message)).toBe(MESSAGE_STORIES["l1-q1"]);
    expect(storyFor("l1-q1", "Something new")).toBeUndefined();
  });
});
