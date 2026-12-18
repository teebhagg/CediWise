import AsyncStorage from "@react-native-async-storage/async-storage";
import type { OnboardingStateKey } from "./onboardingState";

/**
 * An onboarding state stays `in_progress` until its Budget part ends, so the
 * end of the Home part is recorded here. Without it an interrupted Home tour
 * cannot be told apart from a finished one.
 */
const done = new Set<string>();
const STATES: OnboardingStateKey[] = [
  "state_1_unpersonalized",
  "state_2_personalized",
];

const key = (userId: string, state: OnboardingStateKey) =>
  `@cediwise_tour_home_done:${userId}:${state}`;

export async function hydrateHomeTourProgress(userId: string): Promise<void> {
  for (const state of STATES) {
    try {
      if (await AsyncStorage.getItem(key(userId, state))) {
        done.add(key(userId, state));
      }
    } catch {
      // an unreadable marker only means the Home tour shows again
    }
  }
}

export function isHomeTourDone(
  userId: string,
  state: OnboardingStateKey,
): boolean {
  return done.has(key(userId, state));
}

export async function markHomeTourDone(
  userId: string,
  state: OnboardingStateKey,
): Promise<void> {
  done.add(key(userId, state));
  try {
    await AsyncStorage.setItem(key(userId, state), "1");
  } catch {
    // in-memory marker still applies this session
  }
}

export async function clearHomeTourProgress(userId: string): Promise<void> {
  for (const state of STATES) {
    done.delete(key(userId, state));
    try {
      await AsyncStorage.removeItem(key(userId, state));
    } catch {
      // ignore
    }
  }
}
