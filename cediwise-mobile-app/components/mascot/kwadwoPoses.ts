// Kwadwo is the CediWise app icon with eyes. Everything is drawn on a 200 x 200 stage.
export type KwadwoMood = "idle" | "happy" | "thinking" | "encourage" | "alert" | "resting" | "scared";

/** `arc` is a closed, smiling eye. Arcs keep their own size, so `w` and `h` only apply to open eyes. */
export type KwadwoEye = { x: number; y: number; w: number; h: number; arc: boolean };
export type KwadwoPose = {
  /** Degrees, around the middle of the body. */
  tilt: number;
  /** Squash and stretch, from the base so he stays on the ground. */
  scaleX: number;
  scaleY: number;
  eyes: readonly [KwadwoEye, KwadwoEye];
  /** Upright round eyes under worried brows. */
  worried?: boolean;
};

export const KWADWO_CENTRE = 100;
export const KWADWO_RADIUS = 78;
export const KWADWO_BASE = KWADWO_CENTRE + KWADWO_RADIUS;

const open = (x: number, y: number, w = 19, h = 44): KwadwoEye => ({ x, y, w, h, arc: false });
const smile = (x: number, y: number): KwadwoEye => ({ x, y, w: 28, h: 26, arc: true });

export const KWADWO_POSES: Record<KwadwoMood, KwadwoPose> = {
  idle: { tilt: 0, scaleX: 1, scaleY: 1, eyes: [open(78, 92), open(126, 92)] },
  happy: { tilt: -7, scaleX: 1, scaleY: 1, eyes: [smile(76, 94), smile(124, 94)] },
  thinking: { tilt: 5, scaleX: 1, scaleY: 1, eyes: [open(100, 72, 18, 34), open(142, 72, 18, 26)] },
  encourage: { tilt: 6, scaleX: 1, scaleY: 1, eyes: [open(78, 92), smile(126, 94)] },
  alert: { tilt: 0, scaleX: 0.95, scaleY: 1.06, eyes: [open(74, 90, 27, 54), open(126, 90, 27, 54)] },
  resting: { tilt: 0, scaleX: 1.05, scaleY: 0.92, eyes: [open(76, 104, 30, 9), open(124, 104, 30, 9)] },
  scared: { tilt: -4, scaleX: 0.93, scaleY: 0.95, eyes: [open(76, 100, 32, 38), open(126, 100, 32, 38)], worried: true },
};

/** The app icon's outline measures as a superellipse with this exponent. */
const ICON_EXPONENT = 4.5;

function iconOutline(steps = 180) {
  const along = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / ICON_EXPONENT);
  const points = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const x = KWADWO_CENTRE + KWADWO_RADIUS * along(Math.cos(angle));
    const y = KWADWO_CENTRE + KWADWO_RADIUS * along(Math.sin(angle));
    return `${x.toFixed(2)} ${y.toFixed(2)}`;
  });
  return `M${points.join("L")}Z`;
}

export const KWADWO_BODY_PATH = iconOutline();
