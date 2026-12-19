import AsyncStorage from "@react-native-async-storage/async-storage";
import { WHATS_NEW_ENTRIES } from "@/constants/featureGuides";
import {
  getLocalFeatureGuideStates,
  markFeatureGuidesSeen,
} from "@/utils/featureGuideState";
import {
  canShowWhatsNew,
  pickWhatsNewEntry,
} from "@/utils/featureGuideStateCore";
import {
  getOnboardingStatus,
  setOnboardingStatus,
  type AccountOnboardingRecord,
} from "@/utils/onboardingState";
import {
  clearPostVitalsHomeFirstOnboarding,
  completePostVitalsHomeTour,
  isPostVitalsAwaitingBudgetTour,
  isPostVitalsAwaitingHomeTour,
  markPostVitalsHomeFirstOnboarding,
} from "@/utils/tourSessionGuard";
import { getHomeTourEndDestination } from "@/utils/tourNavigation";

const storage = new Map<string, string>();

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { storage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { storage.delete(key); }),
  },
}));
jest.mock("@/utils/supabase", () => ({ supabase: null }));

function emptyRecord(userId: string): AccountOnboardingRecord {
  return {
    userId,
    onboardingVersion: 1,
    vitalsSkipped: false,
    vitalsSkippedSyncPending: false,
    state1Status: "completed",
    state1SeenAt: "2026-12-01T00:00:00.000Z",
    state1CompletedAt: "2026-12-01T00:00:00.000Z",
    state1DismissedAt: null,
    state1InvalidatedAt: null,
    state2Status: "never_seen",
    state2SeenAt: null,
    state2CompletedAt: null,
    state2DismissedAt: null,
  };
}

describe("onboarding and What's New flow gates", () => {
  const userId = "walkthrough-test-account";

  beforeEach(async () => {
    storage.clear();
    await clearPostVitalsHomeFirstOnboarding(userId);
  });

  it("routes completed and skipped Home tours into Budget only for first-setup handoff", () => {
    expect(getHomeTourEndDestination("completed", true)).toBe(
      "/(tabs)/(budget)?fromVitals=1",
    );
    expect(getHomeTourEndDestination("skipped", true)).toBe(
      "/(tabs)/(budget)?fromVitals=1",
    );
    expect(getHomeTourEndDestination("completed", false)).toBe(
      "/(tabs)/(budget)",
    );
    expect(getHomeTourEndDestination("skipped", false)).toBeNull();
  });

  it("models first-setup suppression and returning-user guide selection", async () => {
    let record = emptyRecord(userId);
    const now = Date.parse("2026-12-01T00:00:00.000Z");

    // Production saves current guides as seen before navigating to Home.
    await markFeatureGuidesSeen(userId, WHATS_NEW_ENTRIES);
    const firstSetupAccountState = await getLocalFeatureGuideStates(
      userId,
      WHATS_NEW_ENTRIES.map((guide) => guide.key),
    );

    await markPostVitalsHomeFirstOnboarding(userId);
    expect(isPostVitalsAwaitingHomeTour(userId)).toBe(true);
    expect(isPostVitalsAwaitingBudgetTour(userId)).toBe(false);
    expect(canShowWhatsNew({
      setupCompleted: true,
      firstRunGuideStatus: getOnboardingStatus(record, "state_2_personalized"),
      isTourActive: true,
    })).toBe(false);

    record = setOnboardingStatus(record, "state_2_personalized", "in_progress", new Date(now).toISOString());
    await completePostVitalsHomeTour(userId);
    expect(isPostVitalsAwaitingHomeTour(userId)).toBe(false);
    expect(isPostVitalsAwaitingBudgetTour(userId)).toBe(true);
    expect(canShowWhatsNew({
      setupCompleted: true,
      firstRunGuideStatus: getOnboardingStatus(record, "state_2_personalized"),
      isTourActive: false,
    })).toBe(true);
    expect(pickWhatsNewEntry({
      entries: WHATS_NEW_ENTRIES,
      states: firstSetupAccountState,
      meta: {},
      now,
    })).toBeNull();

    record = setOnboardingStatus(record, "state_2_personalized", "completed", new Date(now + 1).toISOString());
    expect(canShowWhatsNew({
      setupCompleted: true,
      firstRunGuideStatus: getOnboardingStatus(record, "state_2_personalized"),
      isTourActive: false,
    })).toBe(true);

    // The card gate opens between segments, but first setup has no unseen
    // release to announce.
    expect(pickWhatsNewEntry({
      entries: WHATS_NEW_ENTRIES,
      states: firstSetupAccountState,
      meta: {},
      now,
    })).toBeNull();

    // A returning account with an unseen revision receives the Home card.
    const returningAccountState = {
      ...firstSetupAccountState,
      [WHATS_NEW_ENTRIES[0].key]: {
        ...firstSetupAccountState[WHATS_NEW_ENTRIES[0].key]!,
        revision: WHATS_NEW_ENTRIES[0].revision - 1,
      },
    };
    expect(canShowWhatsNew({
      setupCompleted: true,
      firstRunGuideStatus: "in_progress",
      isTourActive: false,
    })).toBe(true);
    expect(pickWhatsNewEntry({
      entries: WHATS_NEW_ENTRIES,
      states: returningAccountState,
      meta: {},
      now,
    })).toEqual(WHATS_NEW_ENTRIES[0]);
    expect(WHATS_NEW_ENTRIES.every((guide) => Boolean(guide.route))).toBe(true);

    await clearPostVitalsHomeFirstOnboarding(userId);
    expect(isPostVitalsAwaitingBudgetTour(userId)).toBe(false);
    expect(AsyncStorage.setItem).toHaveBeenCalled();
  });
});
