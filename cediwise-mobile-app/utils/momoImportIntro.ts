import AsyncStorage from "@react-native-async-storage/async-storage";

import type { OnboardingStatus } from "@/utils/onboardingState";

const HOME_INTRO_PREFIX = "@cediwise/momo-import-home-intro-seen:";
const PENDING_PREFIX = "@cediwise/momo-import-home-intro-pending:";
const STEPS_PREFIX = "@cediwise/momo-import-steps-seen:";

/** How long a tour left half-way holds the sheet back. */
export const MOMO_INTRO_TOUR_WAIT_MS = 24 * 60 * 60 * 1000;

/**
 * The Home sheet is for accounts that have just set up their budget; everyone
 * else hears about MoMo import through "What's new". It waits until the
 * first-run tour is over, or a day if that tour was left unfinished.
 */
export function shouldShowMoMoImportIntro(input: {
  userId: string | null | undefined;
  seen: boolean;
  /** When first-time setup finished on this device; null for other accounts. */
  pendingSince: string | null;
  setupCompleted: boolean;
  /** The manual import route has the required service configuration. */
  importAvailable: boolean;
  /** A local budget write is still waiting for the server. */
  hasPendingSync: boolean;
  /** A domain recovery action currently needs the user's attention. */
  hasRecoveryError: boolean;
  /** The current budget cycle exists. */
  budgetReady: boolean;
  onboardingLoaded: boolean;
  isTourActive: boolean;
  /** Status of the personalised first-run tour. */
  tourStatus: OnboardingStatus | null;
  feedbackPromptVisible: boolean;
  /** Home is the screen in front. */
  isFocused: boolean;
  now: number;
}): boolean {
  if (
    !input.userId ||
    input.seen ||
    !input.pendingSince ||
    !input.setupCompleted ||
    !input.importAvailable ||
    input.hasPendingSync ||
    input.hasRecoveryError ||
    !input.budgetReady ||
    !input.onboardingLoaded ||
    !input.isFocused ||
    input.isTourActive ||
    input.feedbackPromptVisible
  ) {
    return false;
  }
  if (input.tourStatus === "completed" || input.tourStatus === "dismissed") {
    return true;
  }
  return (
    input.tourStatus === "in_progress" &&
    input.now - Date.parse(input.pendingSince) >= MOMO_INTRO_TOUR_WAIT_MS
  );
}

async function readSeen(key: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(key)) === "1";
  } catch {
    return false;
  }
}

async function writeSeen(key: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key, "1");
  } catch {
    // A failed write can show the sheet again on the next cold start.
  }
}

export function readMomoImportHomeIntroSeen(userId: string) {
  return readSeen(`${HOME_INTRO_PREFIX}${userId}`);
}

export function markMomoImportHomeIntroSeen(userId: string) {
  return writeSeen(`${HOME_INTRO_PREFIX}${userId}`);
}

/** Call once, when an account finishes budget setup for the first time. */
export async function markMomoImportIntroPending(
  userId: string,
  at = new Date().toISOString(),
): Promise<void> {
  try {
    await AsyncStorage.setItem(`${PENDING_PREFIX}${userId}`, at);
  } catch {
    // The sheet is optional; setup must not fail because of it.
  }
}

export async function readMomoImportIntroPending(
  userId: string,
): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(`${PENDING_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

export function readMomoImportStepsSeen(userId: string) {
  return readSeen(`${STEPS_PREFIX}${userId}`);
}

export function markMomoImportStepsSeen(userId: string) {
  return writeSeen(`${STEPS_PREFIX}${userId}`);
}

export async function clearMomoImportIntros(userId: string): Promise<void> {
  try {
    await AsyncStorage.multiRemove([
      `${HOME_INTRO_PREFIX}${userId}`,
      `${STEPS_PREFIX}${userId}`,
      `${PENDING_PREFIX}${userId}`,
    ]);
  } catch {
    // Dev reset can be tried again.
  }
}
