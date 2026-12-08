type OnboardingDemoVideoLayoutInput = {
  screenWidth: number;
  availableHeight: number;
  maxWidthRatio?: number;
  fitScale?: number;
};

/** All bundled intro clips use a 3:4 portrait frame. */
export const ONBOARDING_DEMO_VIDEO_ASPECT_RATIO = 3 / 4;
/** Shared by the outer frame, video surface, and loading poster. */
export const ONBOARDING_DEMO_VIDEO_CORNER_RADIUS = 28;

type OnboardingProgressButtonWidthInput = {
  screenWidth: number;
  buttonCount: number;
  sideButtonWidth: number;
  horizontalInset?: number;
  gap?: number;
  minButtonWidth?: number;
  maxButtonWidth?: number;
};

/** Keeps progress targets inside the space reserved beside the Skip action. */
export function getOnboardingProgressButtonWidth({
  screenWidth,
  buttonCount,
  sideButtonWidth,
  horizontalInset = 16,
  gap = 4,
  minButtonWidth = 24,
  maxButtonWidth = 44,
}: OnboardingProgressButtonWidthInput): number {
  if (buttonCount <= 0) return 0;

  const sideReservation = sideButtonWidth + horizontalInset;
  const availableForButtons = Math.max(
    0,
    screenWidth - 2 * sideReservation - gap * Math.max(0, buttonCount - 1),
  );
  return Math.max(
    minButtonWidth,
    Math.min(maxButtonWidth, Math.floor(availableForButtons / buttonCount)),
  );
}

/** Fit a centered, 3:4 video inside its available space without cropping. */
export function getOnboardingDemoVideoSize({
  screenWidth,
  availableHeight,
  maxWidthRatio = 0.96,
  fitScale = 0.94,
}: OnboardingDemoVideoLayoutInput): { width: number; height: number } {
  const fittedWidth = Math.max(
    0,
    Math.floor(
      Math.min(
        screenWidth * Math.max(0, Math.min(1, maxWidthRatio)),
        Math.max(0, availableHeight) * ONBOARDING_DEMO_VIDEO_ASPECT_RATIO,
      ),
    ),
  );
  const width = Math.floor(fittedWidth * Math.max(0, Math.min(1, fitScale)));

  return {
    width,
    height: Math.round(width / ONBOARDING_DEMO_VIDEO_ASPECT_RATIO),
  };
}
