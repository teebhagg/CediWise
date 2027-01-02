import { getWatchedInput, stopWatching, subscribeToWatchedInput, watchInput } from "@/components/mascot/kwadwoAttention";
import { gazeTowards, typingPoint } from "@/components/mascot/kwadwoGaze";

const input = () => ({ measureInWindow: jest.fn() });

describe("Kwadwo watching a field", () => {
  it("keeps watching the new field when the old one blurs after it", () => {
    const [email, name] = [input(), input()];
    const seen = jest.fn();
    const unsubscribe = subscribeToWatchedInput(seen);
    watchInput(email, 0);
    watchInput(name, 0);
    stopWatching(email);
    expect(getWatchedInput()?.input).toBe(name);
    stopWatching(name);
    expect(getWatchedInput()).toBeNull();
    expect(seen).toHaveBeenCalledTimes(3);
    unsubscribe();
  });

  it("looks towards the target and never further than full gaze", () => {
    expect(gazeTowards({ x: 50, y: 50 }, { x: 50, y: 900 }, 40)).toEqual({ x: 0, y: 1 });
    const far = gazeTowards({ x: 50, y: 50 }, { x: 400, y: 600 }, 40);
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(1);
    expect(gazeTowards({ x: 50, y: 50 }, { x: 60, y: 50 }, 40)).toEqual({ x: 0.25, y: 0 });
  });

  it("follows the text along the field and stops at its end", () => {
    const field = { x: 100, y: 200, width: 200, height: 40 };
    expect(typingPoint(field, 0)).toEqual({ x: 120, y: 220 });
    expect(typingPoint(field, 12).x).toBeCloseTo(200);
    expect(typingPoint(field, 500).x).toBeCloseTo(280);
  });
});
