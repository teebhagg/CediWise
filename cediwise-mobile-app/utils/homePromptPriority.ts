/** Feedback and the MoMo intro are blocking prompts; routine cards/review wait until both close. */
export function shouldSuppressRoutineHomePrompts(input: {
  feedbackVisible: boolean;
  momoIntroVisible: boolean;
  whatsNewVisible?: boolean;
  hasPendingSync?: boolean;
  hasRecoveryError?: boolean;
  isTourActive?: boolean;
}): boolean {
  return Boolean(
    input.feedbackVisible ||
      input.momoIntroVisible ||
      input.whatsNewVisible ||
      input.hasPendingSync ||
      input.hasRecoveryError ||
      input.isTourActive,
  );
}

/** The feedback sheet covers Home, so it waits until sync, recovery notices and tours are clear. */
export function canShowFeedbackPrompt(input: {
  requested: boolean;
  hasPendingSync: boolean;
  hasRecoveryError: boolean;
  isTourActive?: boolean;
}): boolean {
  return input.requested && !input.hasPendingSync && !input.hasRecoveryError && !input.isTourActive;
}

/** Show the notification opt-in only after the higher-priority What's New card is gone. */
export function shouldShowNotificationOptIn(input: {
  eligible: boolean;
  whatsNewReady?: boolean;
  whatsNewVisible: boolean;
  feedbackVisible: boolean;
  momoIntroVisible: boolean;
  hasPendingSync?: boolean;
  hasRecoveryError?: boolean;
  isTourActive?: boolean;
}): boolean {
  return Boolean(
    input.eligible &&
      input.whatsNewReady !== false &&
      !input.whatsNewVisible &&
      !shouldSuppressRoutineHomePrompts(input),
  );
}

export function canRequestStoreReviewNow(input: {
  development: boolean;
  userId?: string;
  ready: boolean;
  hasSavedTransaction: boolean;
  platform: string;
  feedbackVisible: boolean;
  blockingPromptVisible: boolean;
}): boolean {
  return Boolean(
    !input.development &&
      input.userId &&
      input.ready &&
      input.hasSavedTransaction &&
      input.platform !== "web" &&
      !input.feedbackVisible &&
      !input.blockingPromptVisible,
  );
}

export function recoveryErrorHidesWhatsNew(input: {
  profileError: boolean;
  otherError: boolean;
  cardShown: boolean;
}): boolean {
  return input.otherError || (input.profileError && !input.cardShown);
}
