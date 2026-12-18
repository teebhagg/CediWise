import { pickScamRound, SCAM_MESSAGES, SCAM_ROUND_SIZE } from "@/constants/scamGame";

describe("Real or Scam game", () => {
  it("has unique messages", () => {
    expect(new Set(SCAM_MESSAGES.map((item) => item.id)).size).toBe(SCAM_MESSAGES.length);
  });

  it("deals a balanced round without repeats", () => {
    for (const random of [() => 0, () => 0.5, () => 0.999]) {
      const round = pickScamRound(random);
      expect(round).toHaveLength(SCAM_ROUND_SIZE);
      expect(new Set(round.map((item) => item.id)).size).toBe(SCAM_ROUND_SIZE);
      expect(round.filter((item) => item.verdict === "scam")).toHaveLength(SCAM_ROUND_SIZE / 2);
    }
  });
});
