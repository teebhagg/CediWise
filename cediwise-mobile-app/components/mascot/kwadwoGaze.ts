export type Gaze = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };

/** Characters after which his eyes have reached the far end of the field. */
const FULL_LINE = 24;

/** Which way to look, from -1 to 1 on each axis. Zero is straight ahead. */
export function gazeTowards(from: Gaze, target: Gaze, reach: number): Gaze {
  "worklet";
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const scale = Math.max(Math.hypot(dx, dy), reach);
  return scale === 0 ? { x: 0, y: 0 } : { x: dx / scale, y: dy / scale };
}

/** Roughly where the cursor is, so his eyes move along as the person types. */
export function typingPoint(field: Box, length: number): Gaze {
  const along = 0.1 + 0.8 * Math.min(1, length / FULL_LINE);
  return { x: field.x + field.width * along, y: field.y + field.height / 2 };
}
