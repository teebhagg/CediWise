/** Startup brand motion must resolve quickly so it never becomes an app-ready gate. */
export const LAUNCH_MOTION = {
  durationMs: 2150,
  /** Lets the native splash leave before anything moves. */
  startDelayMs: 250,
  morphStartMs: 380,
  morphDurationMs: 720,
  glyphFadeDurationMs: 340,
  glyphFadeStaggerMs: 60,
  /** Camera push into the "C" stroke, after a short hold on "CW". */
  zoomStartMs: 1200,
  zoomDurationMs: 750,
  /** Margin past the scale at which the stroke just covers the screen. */
  zoomOvershoot: 1.04,
  /** Pause on the green screen before the exit fade; part of durationMs. */
  greenHoldMs: 200,
  reducedMotionDurationMs: 16,
  exitFadeMs: 550,
  startFallbackMs: 400,
  maxOverlayMs: 3_500,
} as const;
