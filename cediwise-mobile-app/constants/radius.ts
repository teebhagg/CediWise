/**
 * Shared corner-radius tokens (points). Mirrors the `--radius-card|input|control|sheet`
 * theme variables in `app/globals.css`, which generate the `rounded-card`,
 * `rounded-input`, `rounded-control` and `rounded-sheet` utilities.
 * Use the class in `className`, or these values in StyleSheet objects.
 */
export const radius = {
  /** Buttons and small controls (applied on Android; iOS buttons keep their pill shape). */
  control: 14,
  /** Text fields and input groups. */
  input: 16,
  /** Cards and grouped surfaces. */
  card: 32,
  /** Dialogs and other floating surfaces. */
  sheet: 28,
  pill: 9999,
} as const;

/** iOS "squircle" corners; a no-op on Android. Spread into a style next to a radius. */
export const smoothCorners = { borderCurve: "continuous" } as const;

/** Buttons use a capsule on both platforms. */
export const buttonRadiusClass = "rounded-full";
