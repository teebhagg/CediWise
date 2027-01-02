/** One round of blinking and head tilting. Kwadwo repeats it for as long as his screen is showing. */
export const LIFE_MS = 4800;
/** Degrees he leans to each side. His eyes travel the same distance, so he looks where he leans. */
export const LEAN = 7;

/** 0 to 1 between two moments, easing in and out. */
function ease(t: number, start: number, end: number) {
  "worklet";
  const p = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return p * p * (3 - 2 * p);
}

/** Leans left, then right, then sits up. `t` runs from 0 to 1 over a round. */
export function headTilt(t: number) {
  "worklet";
  return LEAN * (-ease(t, 0.22, 0.31) + 2 * ease(t, 0.48, 0.6) - ease(t, 0.78, 0.87));
}

/** How open his eyes are: 1 is open, 0.1 is shut. He blinks twice a round. */
export function eyeOpenness(t: number) {
  "worklet";
  const blink = (at: number) => ease(t, at, at + 0.018) - ease(t, at + 0.018, at + 0.05);
  return 1 - 0.9 * (blink(0.1) + blink(0.68));
}
