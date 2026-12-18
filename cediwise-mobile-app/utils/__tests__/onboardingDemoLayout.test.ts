import {
  getOnboardingDemoVideoSize,
  getOnboardingProgressButtonWidth,
  ONBOARDING_DEMO_VIDEO_CORNER_RADIUS,
} from "../onboardingDemoLayout";

describe("onboarding demo video surface", () => {
  it("uses the requested continuous 28-point corners, matching cards", () => {
    expect(ONBOARDING_DEMO_VIDEO_CORNER_RADIUS).toBe(28);
  });
});

describe("getOnboardingDemoVideoSize", () => {
  it("renders a slightly smaller 3:4 frame centered on a standard phone", () => {
    const size = getOnboardingDemoVideoSize({ screenWidth: 390, availableHeight: 600 });

    expect(size).toEqual({ width: 351, height: 468 });
    expect(size.width / size.height).toBeCloseTo(3 / 4, 2);
  });

  it("shrinks to the available height without cropping the video", () => {
    const size = getOnboardingDemoVideoSize({ screenWidth: 390, availableHeight: 400 });

    expect(size).toEqual({ width: 282, height: 376 });
    expect(size.height).toBeLessThanOrEqual(400);
    expect(size.width / size.height).toBeCloseTo(3 / 4, 2);
  });

  it("fits compact screens and preserves the source ratio", () => {
    const size = getOnboardingDemoVideoSize({ screenWidth: 320, availableHeight: 600 });

    expect(size).toEqual({ width: 288, height: 384 });
    expect(size.width / size.height).toBeCloseTo(3 / 4, 2);
  });

  it("shrinks the frame on a short landscape viewport", () => {
    const size = getOnboardingDemoVideoSize({ screenWidth: 844, availableHeight: 350 });

    expect(size).toEqual({ width: 246, height: 328 });
    expect(size.height).toBeLessThanOrEqual(350);
  });

  it("does not exceed screen width even if its width ratio is invalid", () => {
    expect(
      getOnboardingDemoVideoSize({
        screenWidth: 390,
        availableHeight: 800,
        maxWidthRatio: 1.2,
      }).width,
    ).toBe(366);
  });

  it("returns a zero-sized frame when no vertical space is available", () => {
    expect(
      getOnboardingDemoVideoSize({ screenWidth: 390, availableHeight: 0 }),
    ).toEqual({ width: 0, height: 0 });
  });
});

describe("getOnboardingProgressButtonWidth", () => {
  it.each([
    [402, 72, 44],
    [320, 64, 37],
    [280, 64, 27],
  ])("fits progress controls at %ipx with a %ipx Skip action", (screenWidth, skipWidth, expected) => {
    const buttonWidth = getOnboardingProgressButtonWidth({
      screenWidth,
      buttonCount: 4,
      sideButtonWidth: skipWidth,
    });

    expect(buttonWidth).toBe(expected);
    expect(buttonWidth * 4 + 4 * 3).toBeLessThanOrEqual(
      screenWidth - 2 * (skipWidth + 16),
    );
  });

  it("returns zero when there are no progress controls", () => {
    expect(
      getOnboardingProgressButtonWidth({
        screenWidth: 402,
        buttonCount: 0,
        sideButtonWidth: 72,
      }),
    ).toBe(0);
  });
});
