import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import { isMoMoSmsLiveImportEnvEnabled } from "@/constants/smsImport";
import { compareVersions, getCurrentAppVersion } from "@/services/versionUpdatePolicy";
import { supabase } from "@/utils/supabase";
import { withReadTimeout } from "@/utils/withReadTimeout";

export type FeatureFlagName =
  | "value_first_onboarding_v1"
  | "momo_sms_live_import"
  | "sme_mts_estimate_v1"
  | "survive_the_month_cash_flow_v1"
  /** Who can choose contract or varying pay. Anyone already using it keeps it. */
  | "variable_income_v1";

const FLAG_KEY_PREFIX = "@cediwise_feature_flag:";
const REMOTE_CACHE_KEY = "@cediwise_remote_feature_flags_v1";
const REMOTE_CACHE_TTL_MS = 5 * 60 * 1000;
const REMOTE_READ_TIMEOUT_MS = 1_200;

type RemoteFlag = {
  flag_key: FeatureFlagName;
  enabled: boolean;
  rollout_percentage: number;
  platform: "all" | "ios" | "android";
  minimum_app_version: string | null;
};

type RemoteFlagCache = { fetchedAt: number; flags: RemoteFlag[] };
let remoteFlagCache: RemoteFlagCache | null = null;
let lastKnownRemoteFlags: RemoteFlag[] | null = null;
let remoteFlagRefresh: Promise<RemoteFlag[]> | null = null;

function rolloutBucket(userId: string, flag: string): number {
  let hash = 2166136261;
  for (const char of `${flag}:${userId}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 100;
}

async function readRemoteFlags(forceRefresh = false): Promise<RemoteFlag[]> {
  if (!forceRefresh && remoteFlagCache && Date.now() - remoteFlagCache.fetchedAt < REMOTE_CACHE_TTL_MS) {
    return remoteFlagCache.flags;
  }
  if (remoteFlagRefresh) return remoteFlagRefresh;

  const request = (async () => {
    if (supabase) {
      try {
        const { data, error } = await withReadTimeout(
          supabase
            .from("mobile_feature_flags")
            .select("flag_key,enabled,rollout_percentage,platform,minimum_app_version"),
          REMOTE_READ_TIMEOUT_MS,
        );
        if (!error) {
          const flags = (data ?? []) as RemoteFlag[];
          const cache = { fetchedAt: Date.now(), flags };
          remoteFlagCache = cache;
          lastKnownRemoteFlags = flags;
          try {
            await AsyncStorage.setItem(REMOTE_CACHE_KEY, JSON.stringify(cache));
          } catch {
            // The in-memory snapshot still preserves the last server decision.
          }
          return flags;
        }
      } catch {
        // A stalled auth refresh or network request must not block the local cache.
      }
    }

    if (lastKnownRemoteFlags) return lastKnownRemoteFlags;
    try {
      const raw = await AsyncStorage.getItem(REMOTE_CACHE_KEY);
      const cached: unknown = raw ? JSON.parse(raw) : null;
      if (
        cached && typeof cached === "object" &&
        typeof (cached as RemoteFlagCache).fetchedAt === "number" &&
        Array.isArray((cached as RemoteFlagCache).flags)
      ) {
        remoteFlagCache = cached as RemoteFlagCache;
        lastKnownRemoteFlags = remoteFlagCache.flags;
        return lastKnownRemoteFlags;
      }
    } catch {
      // Fall back to build/local defaults below.
    }
    return [];
  })();
  remoteFlagRefresh = request;
  try {
    return await request;
  } finally {
    if (remoteFlagRefresh === request) remoteFlagRefresh = null;
  }
}

function isRemoteFlagEnabled(flag: RemoteFlag, userId?: string | null): boolean {
  if (flag.platform !== "all" && flag.platform !== (Platform.OS === "ios" ? "ios" : "android")) return false;
  if (typeof flag.enabled !== "boolean" || !Number.isInteger(flag.rollout_percentage) || flag.rollout_percentage < 0 || flag.rollout_percentage > 100) return false;
  if (!flag.enabled || flag.rollout_percentage <= 0) return false;
  if (flag.minimum_app_version) {
    try {
      if (compareVersions(getCurrentAppVersion(), flag.minimum_app_version) < 0) return false;
    } catch {
      return false;
    }
  }
  if (flag.rollout_percentage >= 100) return true;
  if (!userId) return false;
  return rolloutBucket(userId, flag.flag_key) < flag.rollout_percentage;
}

/** Re-check the server on focus, reconnect, and foreground; offline reads use last-known-good state. */
export async function refreshFeatureFlag(flag: FeatureFlagName, userId?: string | null): Promise<boolean> {
  return resolveFeatureFlag(flag, userId, true);
}

function readEnvDefault(flag: FeatureFlagName): boolean {
  if (flag === "value_first_onboarding_v1") {
    const raw = process.env.EXPO_PUBLIC_VALUE_FIRST_ONBOARDING_V1;
    return raw === "1" || raw === "true";
  }
  if (flag === "momo_sms_live_import") {
    return isMoMoSmsLiveImportEnvEnabled();
  }
  if (flag === "survive_the_month_cash_flow_v1") return true;
  return false;
}

function flagKey(flag: FeatureFlagName, userId?: string | null): string {
  return userId
    ? `${FLAG_KEY_PREFIX}${flag}:${userId}`
    : `${FLAG_KEY_PREFIX}${flag}`;
}

function parseBoolean(raw: string | null): boolean | null {
  if (raw == null) return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  return null;
}

async function readOverride(
  flag: FeatureFlagName,
  userId?: string | null
): Promise<boolean | null> {
  try {
    const perUser = parseBoolean(await AsyncStorage.getItem(flagKey(flag, userId)));
    if (perUser !== null) return perUser;
    return parseBoolean(await AsyncStorage.getItem(flagKey(flag)));
  } catch {
    return null;
  }
}

async function resolveFeatureFlag(
  flag: FeatureFlagName,
  userId?: string | null,
  forceRefresh = false,
): Promise<boolean> {
  // This release-time gate is a hard kill switch. A stale local override must not
  // re-enable background SMS capture in a build whose env default is disabled.
  if (flag === "momo_sms_live_import" && !isMoMoSmsLiveImportEnvEnabled()) {
    return false;
  }
  try {
    const remote = (await readRemoteFlags(forceRefresh)).find((item) => item.flag_key === flag);
    if (remote) return isRemoteFlagEnabled(remote, userId);
  } catch {
    // Continue with the short-lived cached or local fallback.
  }
  const override = await readOverride(flag, userId);
  if (override !== null) return override;
  return readEnvDefault(flag);
}

export function isFeatureEnabled(
  flag: FeatureFlagName,
  userId?: string | null,
): Promise<boolean> {
  return resolveFeatureFlag(flag, userId);
}

export async function isValueFirstOnboardingEnabled(
  userId?: string | null
): Promise<boolean> {
  return isFeatureEnabled("value_first_onboarding_v1", userId);
}

export async function isMoMoSmsLiveImportEnabled(
  userId?: string | null,
): Promise<boolean> {
  return isFeatureEnabled("momo_sms_live_import", userId);
}

