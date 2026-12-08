import {
  MOMO_INTRO_TOUR_WAIT_MS,
  shouldShowMoMoImportIntro,
} from "@/utils/momoImportIntro";
import type { OnboardingStatus } from "@/utils/onboardingState";

const SETUP_AT = "2026-11-27T10:00:00.000Z";
const open = {
  userId: "user-1",
  seen: false,
  pendingSince: SETUP_AT,
  setupCompleted: true,
  importAvailable: true,
  hasPendingSync: false,
  hasRecoveryError: false,
  budgetReady: true,
  onboardingLoaded: true,
  isTourActive: false,
  tourStatus: "completed" as OnboardingStatus,
  feedbackPromptVisible: false,
  isFocused: true,
  now: Date.parse(SETUP_AT),
};

describe("shouldShowMoMoImportIntro", () => {
  it.each(["completed", "dismissed"] as const)(
    "opens for a newly set up account once the tour is %s",
    (tourStatus) => {
      expect(shouldShowMoMoImportIntro({ ...open, tourStatus })).toBe(true);
    },
  );

  it("never opens for an account that was set up before", () => {
    expect(shouldShowMoMoImportIntro({ ...open, pendingSince: null })).toBe(false);
  });

  it("holds back for a day when the tour was left unfinished", () => {
    const unfinished = { ...open, tourStatus: "in_progress" as const };
    expect(shouldShowMoMoImportIntro(unfinished)).toBe(false);
    expect(
      shouldShowMoMoImportIntro({
        ...unfinished,
        now: open.now + MOMO_INTRO_TOUR_WAIT_MS,
      }),
    ).toBe(true);
  });

  it.each([
    { userId: null },
    { seen: true },
    { setupCompleted: false },
    { importAvailable: false },
    { hasPendingSync: true },
    { hasRecoveryError: true },
    { budgetReady: false },
    { onboardingLoaded: false },
    { isTourActive: true },
    { tourStatus: "never_seen" as const },
    { tourStatus: null },
    { feedbackPromptVisible: true },
    { isFocused: false },
  ])("stays closed for %o", (gate) => {
    expect(shouldShowMoMoImportIntro({ ...open, ...gate })).toBe(false);
  });
});
