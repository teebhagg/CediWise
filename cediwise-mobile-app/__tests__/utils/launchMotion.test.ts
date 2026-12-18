import { LAUNCH_MOTION } from "@/constants/launchMotion";

describe("launch motion budget", () => {
  it("keeps the normal logo reveal brief and finishes its letter morph before exit", () => {
    const morphEnd = LAUNCH_MOTION.morphStartMs + LAUNCH_MOTION.morphDurationMs;
    // "e" "d" "i" and "i" "s" "e": three fade steps per side.
    const lastFadeEnd = LAUNCH_MOTION.morphStartMs +
      2 * LAUNCH_MOTION.glyphFadeStaggerMs +
      LAUNCH_MOTION.glyphFadeDurationMs;

    expect(LAUNCH_MOTION.durationMs).toBeLessThanOrEqual(2_200);
    expect(lastFadeEnd).toBeLessThanOrEqual(morphEnd);
    expect(morphEnd).toBeLessThanOrEqual(LAUNCH_MOTION.zoomStartMs);
    expect(
      LAUNCH_MOTION.zoomStartMs + LAUNCH_MOTION.zoomDurationMs +
        LAUNCH_MOTION.greenHoldMs,
    ).toBe(LAUNCH_MOTION.durationMs);
    // The safety stop must not cut off a normal run.
    expect(
      LAUNCH_MOTION.startDelayMs + LAUNCH_MOTION.durationMs + LAUNCH_MOTION.exitFadeMs,
    ).toBeLessThan(LAUNCH_MOTION.maxOverlayMs);
    expect(LAUNCH_MOTION.startDelayMs).toBeLessThanOrEqual(300);
  });

  it("turns the screen green and removes the reveal under reduced motion", () => {
    expect(LAUNCH_MOTION.zoomOvershoot).toBeGreaterThanOrEqual(1);
    expect(LAUNCH_MOTION.reducedMotionDurationMs).toBeLessThanOrEqual(16);
    expect(LAUNCH_MOTION.exitFadeMs).toBeLessThanOrEqual(550);
    expect(LAUNCH_MOTION.maxOverlayMs).toBeLessThanOrEqual(3_500);
  });
});
