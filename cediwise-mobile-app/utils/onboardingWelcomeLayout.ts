type OnboardingWelcomeLayoutInput = {
  screenHeight: number;
  fontScale: number;
};

const STANDARD_HERO_RATIO = 0.55;
const COMPACT_HERO_RATIO = 0.42;
const COMPACT_SCREEN_HEIGHT = 700;
const FONT_SCALE_REDUCTION = 0.12;
const MAX_FONT_SCALE_REDUCTION = 0.18;
const MIN_HERO_RATIO = 0.26;

/** Reserves more welcome-screen space for copy as the viewport or text scale grows. */
export function getOnboardingWelcomeHeroHeight({
  screenHeight,
  fontScale,
}: OnboardingWelcomeLayoutInput): number {
  if (!Number.isFinite(screenHeight) || screenHeight <= 0) return 0;

  const baseRatio =
    screenHeight < COMPACT_SCREEN_HEIGHT
      ? COMPACT_HERO_RATIO
      : STANDARD_HERO_RATIO;
  const safeFontScale = Number.isFinite(fontScale)
    ? Math.max(1, fontScale)
    : 1;
  const reduction = Math.min(
    MAX_FONT_SCALE_REDUCTION,
    (safeFontScale - 1) * FONT_SCALE_REDUCTION,
  );
  const heroRatio = Math.max(MIN_HERO_RATIO, baseRatio - reduction);

  return Math.round(screenHeight * heroRatio);
}
