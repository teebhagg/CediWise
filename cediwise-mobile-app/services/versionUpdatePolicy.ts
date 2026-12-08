import Constants from "expo-constants";
import { nativeApplicationVersion } from "expo-application";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import { supabase } from "@/utils/supabase";
import { log } from "@/utils/logger";

export type ActiveAppVersionPolicy = {
  version: string;
  minimumSupportedVersion: string | null;
  requiresUpdate: boolean;
  releaseNotes: string | null;
};

export type ActiveAppVersionPolicyRead =
  | { success: true; policy: ActiveAppVersionPolicy | null }
  | { success: false; error: unknown };

const UPDATE_POLICY_CACHE_PREFIX = "cediwise_confirmed_update_policy_v1";
type CachedUpdatePolicy = {
  platform: "ios" | "android";
  version: string | null;
  minimumSupportedVersion: string | null;
  requiresUpdate: boolean;
  releaseNotes: string | null;
};

function getPolicyPlatform(): "ios" | "android" {
  return Platform.OS === "ios" ? "ios" : "android";
}

function getPolicyCacheKey(platform = getPolicyPlatform()): string {
  return `${UPDATE_POLICY_CACHE_PREFIX}:${platform}`;
}

function normalizeVersion(version: string): number[] {
  if (
    typeof version !== "string" ||
    !/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){0,2}$/.test(version)
  ) {
    throw new TypeError(`Invalid app version: ${String(version)}`);
  }
  const parts = version.split(".").map(Number);
  if (parts.some((part) => !Number.isSafeInteger(part))) {
    throw new TypeError(`Invalid app version: ${version}`);
  }
  return parts.concat([0, 0, 0]).slice(0, 3);
}

/** Compare numeric version components; missing minor/patch components count as zero. */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const av = normalizeVersion(a);
  const bv = normalizeVersion(b);
  for (let i = 0; i < 3; i += 1) {
    if (av[i] < bv[i]) return -1;
    if (av[i] > bv[i]) return 1;
  }
  return 0;
}

export function getCurrentAppVersion(): string {
  return nativeApplicationVersion ?? Constants.expoConfig?.version ?? "0.0.0";
}

/** Keep the last successfully confirmed policy so a transient refresh failure cannot unlock an old binary. */
export async function readCachedMandatoryUpdate(): Promise<ActiveAppVersionPolicy | null> {
  try {
    const raw = await AsyncStorage.getItem(getPolicyCacheKey());
    if (!raw) return null;
    const cached: unknown = JSON.parse(raw);
    if (!cached || typeof cached !== "object") return null;
    const value = cached as Partial<CachedUpdatePolicy>;
    if (
      value.platform !== getPolicyPlatform() ||
      typeof value.requiresUpdate !== "boolean" ||
      typeof value.version !== "string"
    ) {
      return null;
    }
    if (!value.requiresUpdate || !validatePolicyVersion(value.version)) return null;
    const minimumVersion =
      typeof value.minimumSupportedVersion === "string" &&
      validatePolicyVersion(value.minimumSupportedVersion)
        ? value.minimumSupportedVersion
        : value.version;
    if (compareVersions(getCurrentAppVersion(), minimumVersion) >= 0) return null;
    return {
      version: value.version,
      minimumSupportedVersion:
        typeof value.minimumSupportedVersion === "string" &&
        validatePolicyVersion(value.minimumSupportedVersion)
          ? value.minimumSupportedVersion
          : null,
      requiresUpdate: true,
      releaseNotes: typeof value.releaseNotes === "string" ? value.releaseNotes : null,
    };
  } catch (error) {
    log.warn("Could not read cached app update decision", error);
    return null;
  }
}

/**
 * True when this device has a previously confirmed policy decision for this
 * platform, mandatory or not. Startup may use it to avoid waiting on the network;
 * the fresh policy check still runs and can apply a newer mandate.
 */
export async function hasCachedUpdateDecision(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(getPolicyCacheKey());
    if (!raw) return false;
    const cached: unknown = JSON.parse(raw);
    if (!cached || typeof cached !== "object") return false;
    const value = cached as Partial<CachedUpdatePolicy>;
    return (
      value.platform === getPolicyPlatform() &&
      typeof value.requiresUpdate === "boolean" &&
      typeof value.version === "string" &&
      validatePolicyVersion(value.version)
    );
  } catch (error) {
    log.warn("Could not read cached app update decision presence", error);
    return false;
  }
}

export async function cacheConfirmedUpdatePolicy(
  policy: ActiveAppVersionPolicy | null,
): Promise<void> {
  const platform = getPolicyPlatform();
  const record: CachedUpdatePolicy = {
    platform,
    version: policy?.version ?? null,
    minimumSupportedVersion: policy?.minimumSupportedVersion ?? null,
    requiresUpdate: policy?.requiresUpdate ?? false,
    releaseNotes: policy?.releaseNotes ?? null,
  };
  try {
    await AsyncStorage.setItem(getPolicyCacheKey(platform), JSON.stringify(record));
  } catch (error) {
    log.warn("Could not persist confirmed app update decision", error);
  }
}

function validatePolicyVersion(version: string): boolean {
  try {
    normalizeVersion(version);
    return true;
  } catch {
    return false;
  }
}

/** Read the policy and distinguish an empty active row from a transient read failure. */
export async function readActiveAppVersionPolicy(): Promise<ActiveAppVersionPolicyRead> {
  const client = supabase;
  if (!client) return { success: false, error: new Error("Supabase is not configured") };

  const platform = getPolicyPlatform();
  const query = () =>
    client
      .from("app_versions")
      .select("version,minimum_supported_version,release_notes,requires_update")
      .eq("platform", platform)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
  const fallbackQuery = () =>
    client
      .from("app_versions")
      .select("version,release_notes,requires_update")
      .eq("platform", platform)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
  const versionOnlyFallbackQuery = () =>
    client
      .from("app_versions")
      .select("version")
      .eq("platform", platform)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

  const validateVersion = (version: unknown): version is string => {
    if (typeof version !== "string") return false;
    try {
      normalizeVersion(version);
      return true;
    } catch {
      return false;
    }
  };

  const { data, error } = await query();
  if (!error) {
    if (!data) return { success: true, policy: null };
    if (!validateVersion(data.version) || typeof data.requires_update !== "boolean") {
      const validationError = new TypeError("Active app update policy is malformed");
      log.warn("readActiveAppVersionPolicy returned malformed data", validationError);
      return { success: false, error: validationError };
    }
    const minimumSupportedVersion =
      data.minimum_supported_version == null
        ? null
        : validateVersion(data.minimum_supported_version)
          ? data.minimum_supported_version
          : undefined;
    if (
      minimumSupportedVersion === undefined ||
      (minimumSupportedVersion && compareVersions(minimumSupportedVersion, data.version) > 0)
    ) {
      const validationError = new TypeError("Active app update policy has an invalid minimum version");
      log.warn("readActiveAppVersionPolicy returned invalid minimum version", validationError);
      return { success: false, error: validationError };
    }
    return {
      success: true,
      policy: {
        version: data.version,
        minimumSupportedVersion,
        requiresUpdate: data.requires_update,
        releaseNotes:
          typeof data.release_notes === "string" && data.release_notes.trim().length > 0
            ? data.release_notes.trim()
            : null,
      },
    };
  }

  // Older local schemas have only a version field. They cannot safely activate a mandatory gate.
  if (/does not exist|column/i.test(String(error.message ?? ""))) {
    const fallback = await fallbackQuery();
    if (fallback.error && /does not exist|column/i.test(String(fallback.error.message ?? ""))) {
      const versionOnly = await versionOnlyFallbackQuery();
      if (versionOnly.error) return { success: false, error: versionOnly.error };
      if (!versionOnly.data) return { success: true, policy: null };
      if (!validateVersion(versionOnly.data.version)) {
        const validationError = new TypeError("Fallback app version is malformed");
        log.warn("readActiveAppVersionPolicy returned invalid fallback version", validationError);
        return { success: false, error: validationError };
      }
      return {
        success: true,
        policy: {
          version: versionOnly.data.version,
          minimumSupportedVersion: null,
          requiresUpdate: false,
          releaseNotes: null,
        },
      };
    }
    if (fallback.error) return { success: false, error: fallback.error };
    if (!fallback.data) return { success: true, policy: null };
    if (!validateVersion(fallback.data.version)) {
      const validationError = new TypeError("Fallback app version is malformed");
      log.warn("readActiveAppVersionPolicy returned invalid fallback version", validationError);
      return { success: false, error: validationError };
    }
    return {
      success: true,
      policy: {
        version: fallback.data.version,
        minimumSupportedVersion: null,
        requiresUpdate: Boolean(fallback.data.requires_update),
        releaseNotes:
          typeof fallback.data.release_notes === "string" && fallback.data.release_notes.trim()
            ? fallback.data.release_notes.trim()
            : null,
      },
    };
  }

  log.warn("readActiveAppVersionPolicy failed", error);
  return { success: false, error };
}

/** Backwards-compatible nullable accessor for callers that do not need failure distinction. */
export async function getActiveAppVersionPolicy(): Promise<ActiveAppVersionPolicy | null> {
  const result = await readActiveAppVersionPolicy();
  return result.success ? result.policy : null;
}

export function isCurrentBuildOutdated(latestVersion: string): boolean {
  try {
    return compareVersions(getCurrentAppVersion(), latestVersion) < 0;
  } catch (error) {
    log.warn("App version comparison skipped due to invalid version", error);
    return false;
  }
}
