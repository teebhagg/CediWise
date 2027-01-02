import { eyeOpenness, headTilt, LEAN } from "@/components/mascot/kwadwoLife";

const round = Array.from({ length: 1001 }, (_, i) => i / 1000);

describe("Kwadwo's blinking and head tilting", () => {
  it("leans fully to both sides and never further", () => {
    const tilts = round.map(headTilt);
    expect(Math.min(...tilts)).toBeCloseTo(-LEAN);
    expect(Math.max(...tilts)).toBeCloseTo(LEAN);
  });

  it("blinks twice and keeps his eyes between shut and open", () => {
    const eyes = round.map(eyeOpenness);
    expect(Math.min(...eyes)).toBeCloseTo(0.1, 1);
    expect(Math.max(...eyes)).toBe(1);
    const blinks = eyes.filter((eye, i) => i > 0 && eye < 0.5 && eyes[i - 1] >= 0.5);
    expect(blinks).toHaveLength(2);
  });

  it("starts and ends a round upright with open eyes, so repeating it never jumps", () => {
    for (const t of [0, 1]) {
      expect(headTilt(t)).toBeCloseTo(0);
      expect(eyeOpenness(t)).toBeCloseTo(1);
    }
  });
});
