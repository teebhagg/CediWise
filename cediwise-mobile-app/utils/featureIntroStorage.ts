import AsyncStorage from "@react-native-async-storage/async-storage";

import type { FeatureIntroKey } from "@/constants/featureIntros";

/** Seen flags are per feature and per account, so a second account on this device still sees the guide. */
export function featureIntroSeenKey(featureKey: FeatureIntroKey, userId: string): string {
  return `@cediwise_feature_intro_seen:${featureKey}:${userId}`;
}

export async function readFeatureIntroSeen(featureKey: FeatureIntroKey, userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(featureIntroSeenKey(featureKey, userId))) === "true";
  } catch {
    return true; // If storage fails, do not nag the user on every visit.
  }
}

export async function writeFeatureIntroSeen(featureKey: FeatureIntroKey, userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(featureIntroSeenKey(featureKey, userId), "true");
  } catch {
    // Swallow storage errors; the guide may show once more.
  }
}
