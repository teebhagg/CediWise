import {
  canShowFeedbackPrompt,
  canRequestStoreReviewNow,
  recoveryErrorHidesWhatsNew,
  shouldShowNotificationOptIn,
  shouldSuppressRoutineHomePrompts,
} from "@/utils/homePromptPriority";

describe("Home routine prompt priority", () => {
  type SuppressionScenario = [
    Parameters<typeof shouldSuppressRoutineHomePrompts>[0],
    boolean,
  ];
  const suppressionScenarios: SuppressionScenario[] = [
    [{ feedbackVisible: false, momoIntroVisible: false }, false],
    [{ feedbackVisible: true, momoIntroVisible: false }, true],
    [{ feedbackVisible: false, momoIntroVisible: true }, true],
    [{ feedbackVisible: false, momoIntroVisible: false, hasPendingSync: true }, true],
    [{ feedbackVisible: false, momoIntroVisible: false, hasRecoveryError: true }, true],
    [{ feedbackVisible: false, momoIntroVisible: false, whatsNewVisible: true }, true],
    [{ feedbackVisible: true, momoIntroVisible: true }, true],
  ];

  it.each(suppressionScenarios)("suppresses routine prompts for %o => %s", (state, expected) => {
    expect(shouldSuppressRoutineHomePrompts(state)).toBe(expected);
  });

  it("shows the reminder only after What's New and other routine blockers close", () => {
    const eligible = {
      eligible: true,
      whatsNewVisible: false,
      feedbackVisible: false,
      momoIntroVisible: false,
    };

    expect(shouldShowNotificationOptIn(eligible)).toBe(true);
    expect(shouldShowNotificationOptIn({ ...eligible, whatsNewVisible: true })).toBe(false);
    expect(shouldShowNotificationOptIn({ ...eligible, feedbackVisible: true })).toBe(false);
    expect(shouldShowNotificationOptIn({ ...eligible, momoIntroVisible: true })).toBe(false);
    expect(shouldShowNotificationOptIn({ ...eligible, hasPendingSync: true })).toBe(false);
    expect(shouldShowNotificationOptIn({ ...eligible, hasRecoveryError: true })).toBe(false);
    expect(shouldShowNotificationOptIn({ ...eligible, eligible: false })).toBe(false);
  });

  const ready = {
    development: false,
    userId: "user-a",
    ready: true,
    hasSavedTransaction: true,
    platform: "ios",
    feedbackVisible: false,
    blockingPromptVisible: false,
  };

  it("allows a review only for a ready signed-in user with a saved transaction and no blocker", () => {
    expect(canRequestStoreReviewNow(ready)).toBe(true);
    for (const patch of [
      { development: true },
      { userId: undefined },
      { ready: false },
      { hasSavedTransaction: false },
      { platform: "web" },
      { feedbackVisible: true },
      { blockingPromptVisible: true },
    ]) {
      expect(canRequestStoreReviewNow({ ...ready, ...patch })).toBe(false);
    }
  });
});

describe("feedback prompt", () => {
  const clear = { requested: true, hasPendingSync: false, hasRecoveryError: false };

  it("shows when requested and nothing needs attention", () => {
    expect(canShowFeedbackPrompt(clear)).toBe(true);
    expect(canShowFeedbackPrompt({ ...clear, requested: false })).toBe(false);
  });

  it("waits while sync is pending or a warning is showing", () => {
    expect(canShowFeedbackPrompt({ ...clear, hasPendingSync: true })).toBe(false);
    expect(canShowFeedbackPrompt({ ...clear, hasRecoveryError: true })).toBe(false);
  });
});

describe("active tour", () => {
  it("holds the feedback prompt, store review and reminder opt-in", () => {
    const tour = { isTourActive: true, hasPendingSync: false, hasRecoveryError: false };
    expect(canShowFeedbackPrompt({ requested: true, ...tour })).toBe(false);
    const routine = { feedbackVisible: false, momoIntroVisible: false, ...tour };
    expect(shouldSuppressRoutineHomePrompts(routine)).toBe(true);
    expect(shouldShowNotificationOptIn({ eligible: true, whatsNewVisible: false, ...routine })).toBe(false);
  });
});

describe("reminder opt-in while What's New loads", () => {
  it("waits until the history is known", () => {
    const input = {
      eligible: true,
      whatsNewVisible: false,
      feedbackVisible: false,
      momoIntroVisible: false,
    };
    expect(shouldShowNotificationOptIn({ ...input, whatsNewReady: false })).toBe(false);
    expect(shouldShowNotificationOptIn({ ...input, whatsNewReady: true })).toBe(true);
  });
});

it("a late profile error does not pull away a What's New card already on screen", () => {
  const at = (profileError: boolean, otherError: boolean, cardShown: boolean) =>
    recoveryErrorHidesWhatsNew({ profileError, otherError, cardShown });
  expect(at(true, false, false)).toBe(true);
  expect(at(true, false, true)).toBe(false);
  expect(at(false, true, true)).toBe(true);
});
