// services/inAppUpdates.ts
import Constants from "expo-constants";
import { nativeApplicationVersion } from "expo-application";
import { Platform } from "react-native";
import SpInAppUpdates, { IAUUpdateKind } from "sp-react-native-in-app-updates";
import { log } from "../utils/logger";

// Initialize the library; enable debug in development builds
const inAppUpdates = new SpInAppUpdates(__DEV__);

/**
 * Checks for a Play update and starts its native flow when available.
 * Returns false if the flow cannot be started so callers can fall back to the store listing.
 * @param opts.curVersion Optional installed native version.
 * @param opts.immediate If true, uses IMMEDIATE update type (blocking UI). Otherwise FLEXIBLE.
 */
export async function checkAndPromptUpdate(opts?: {
  curVersion?: string;
  immediate?: boolean;
}): Promise<boolean> {
  try {
    const version =
      opts?.curVersion ?? nativeApplicationVersion ?? Constants.expoConfig?.version ?? "0.0.0";
    const result = await inAppUpdates.checkNeedsUpdate({ curVersion: version });

    if (result?.shouldUpdate && Platform.OS === "android") {
      await inAppUpdates.startUpdate({
        updateType: opts?.immediate
          ? IAUUpdateKind.IMMEDIATE
          : IAUUpdateKind.FLEXIBLE,
      });
      return true;
    }
    return false;
  } catch (e) {
    log.error("In‑app update failed", e);
    return false;
  }
}
