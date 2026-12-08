/** @jest-environment node */

import { log } from "@/utils/logger";
import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  compareVersions,
  cacheConfirmedUpdatePolicy,
  getActiveAppVersionPolicy,
  hasCachedUpdateDecision,
  isCurrentBuildOutdated,
  readCachedMandatoryUpdate,
} from "@/services/versionUpdatePolicy";

let mockSupabase: { from: jest.Mock } | null = null;

jest.mock("@/utils/supabase", () => ({
  get supabase() {
    return mockSupabase;
  },
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: { version: "0.3.2" },
  },
}));

jest.mock("expo-application", () => ({
  nativeApplicationVersion: "0.2.0",
}));

function createSupabaseChain(
  maybeSingleResults: { data: unknown; error: { message?: string } | null }[],
) {
  let idx = 0;
  const firstEq = jest.fn();
  const secondEq = jest.fn();
  const maybeSingle = jest.fn(() => {
    const next = maybeSingleResults[idx] ?? { data: null, error: { message: "no mock" } };
    idx += 1;
    return Promise.resolve(next);
  });
  const limit = jest.fn(() => ({ maybeSingle }));
  const order = jest.fn(() => ({ limit }));
  secondEq.mockImplementation(() => ({ order }));
  firstEq.mockImplementation(() => ({ eq: secondEq }));

  const select = jest.fn(() => ({ eq: firstEq }));
  const from = jest.fn(() => ({ select }));

  return {
    client: { from },
    firstEq,
    secondEq,
    maybeSingle,
  };
}

describe("versionUpdatePolicy", () => {
  beforeEach(async () => {
    mockSupabase = null;
    globalThis.__JEST_RN_PLATFORM_OS__ = "ios";
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  describe("compareVersions", () => {
    it("returns -1 when a < b", () => {
      expect(compareVersions("1.0.0", "1.0.1")).toBe(-1);
      expect(compareVersions("0.9.9", "1.0.0")).toBe(-1);
    });

    it("returns 0 when equal", () => {
      expect(compareVersions("2.3.4", "2.3.4")).toBe(0);
    });

    it("returns 1 when a > b", () => {
      expect(compareVersions("2.0.0", "1.9.9")).toBe(1);
    });

    it("rejects malformed versions", () => {
      expect(() => compareVersions("1.x.0", "1.0.0")).toThrow("Invalid app version");
    });
  });

  describe("isCurrentBuildOutdated", () => {
    it("compares the installed native version instead of the JS bundle version", () => {
      expect(isCurrentBuildOutdated("0.3.2")).toBe(true);
    });

    it("returns false when the installed native version equals latest", () => {
      expect(isCurrentBuildOutdated("0.2.0")).toBe(false);
    });

    it("returns false when the installed native version is higher than latest", () => {
      expect(isCurrentBuildOutdated("0.1.9")).toBe(false);
    });
  });

  describe("confirmed update decision cache", () => {
    it("restores a confirmed mandatory gate for an older installed binary", async () => {
      const policy = {
        version: "0.3.0",
        minimumSupportedVersion: "0.3.0",
        requiresUpdate: true,
        releaseNotes: "Security fixes",
      };
      await cacheConfirmedUpdatePolicy(policy);

      await expect(readCachedMandatoryUpdate()).resolves.toEqual(policy);
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        "cediwise_confirmed_update_policy_v1:ios",
        expect.stringContaining('"requiresUpdate":true'),
      );
    });

    it("does not gate a build that already meets the confirmed version", async () => {
      await cacheConfirmedUpdatePolicy({
        version: "0.2.0",
        minimumSupportedVersion: "0.2.0",
        requiresUpdate: true,
        releaseNotes: null,
      });

      await expect(readCachedMandatoryUpdate()).resolves.toBeNull();
    });

    it("uses the configured minimum instead of blocking every version below latest", async () => {
      await cacheConfirmedUpdatePolicy({
        version: "0.3.2",
        minimumSupportedVersion: "0.2.0",
        requiresUpdate: true,
        releaseNotes: null,
      });
      await expect(readCachedMandatoryUpdate()).resolves.toBeNull();
    });

    it("ignores corrupt and cross-platform cached decisions", async () => {
      await AsyncStorage.setItem(
        "cediwise_confirmed_update_policy_v1:ios",
        JSON.stringify({
          platform: "android",
          version: "0.3.0",
            minimumSupportedVersion: "0.3.0",
          requiresUpdate: true,
          releaseNotes: null,
        }),
      );

      await expect(readCachedMandatoryUpdate()).resolves.toBeNull();
      await AsyncStorage.setItem("cediwise_confirmed_update_policy_v1:ios", "not-json");
      await expect(readCachedMandatoryUpdate()).resolves.toBeNull();
    });

    it("remembers a confirmed non-mandatory decision so startup need not wait on the network", async () => {
      await expect(hasCachedUpdateDecision()).resolves.toBe(false);
      await cacheConfirmedUpdatePolicy({
        version: "0.3.2",
        minimumSupportedVersion: null,
        requiresUpdate: false,
        releaseNotes: null,
      });

      await expect(readCachedMandatoryUpdate()).resolves.toBeNull();
      await expect(hasCachedUpdateDecision()).resolves.toBe(true);
    });

    it("does not count corrupt or cross-platform cached decisions as confirmed", async () => {
      await AsyncStorage.setItem("cediwise_confirmed_update_policy_v1:ios", "not-json");
      await expect(hasCachedUpdateDecision()).resolves.toBe(false);
      await AsyncStorage.setItem(
        "cediwise_confirmed_update_policy_v1:ios",
        JSON.stringify({ platform: "android", version: "0.3.0", requiresUpdate: false }),
      );
      await expect(hasCachedUpdateDecision()).resolves.toBe(false);
    });
  });

  describe("getActiveAppVersionPolicy", () => {
    it("returns null when supabase is not configured", async () => {
      mockSupabase = null;
      await expect(getActiveAppVersionPolicy()).resolves.toBeNull();
    });

    it("returns mapped policy when full row loads", async () => {
      const chain = createSupabaseChain([
        {
          data: {
            version: "2.0.0",
            minimum_supported_version: "1.5.0",
            release_notes: "  Fixes  ",
            requires_update: true,
          },
          error: null,
        },
      ]);
      mockSupabase = chain.client;
      await expect(getActiveAppVersionPolicy()).resolves.toEqual({
        version: "2.0.0",
        minimumSupportedVersion: "1.5.0",
        requiresUpdate: true,
        releaseNotes: "Fixes",
      });
      expect(chain.firstEq).toHaveBeenCalledWith("platform", "ios");
      expect(chain.secondEq).toHaveBeenCalledWith("is_active", true);
    });

    it("uses android platform when OS is android", async () => {
      globalThis.__JEST_RN_PLATFORM_OS__ = "android";
      const chain = createSupabaseChain([
        {
          data: { version: "1.2.3", minimum_supported_version: null, release_notes: null, requires_update: false },
          error: null,
        },
      ]);
      mockSupabase = chain.client;
      await getActiveAppVersionPolicy();
      expect(chain.firstEq).toHaveBeenCalledWith("platform", "android");
    });

    it("falls back to version-only row when columns are missing", async () => {
      const chain = createSupabaseChain([
        {
          data: null,
          error: { message: 'column "release_notes" does not exist' },
        },
        {
          data: { version: "3.1.0" },
          error: null,
        },
      ]);
      mockSupabase = chain.client;
      await expect(getActiveAppVersionPolicy()).resolves.toEqual({
        version: "3.1.0",
        minimumSupportedVersion: null,
        requiresUpdate: false,
        releaseNotes: null,
      });
      expect(chain.maybeSingle).toHaveBeenCalledTimes(2);
    });

    it("returns null and logs on non-column errors", async () => {
      const chain = createSupabaseChain([
        { data: null, error: { message: "network error" } },
      ]);
      mockSupabase = chain.client;
      await expect(getActiveAppVersionPolicy()).resolves.toBeNull();
      expect(log.warn).toHaveBeenCalled();
    });

    it("returns null when version is missing on success row", async () => {
      const chain = createSupabaseChain([{ data: { version: null }, error: null }]);
      mockSupabase = chain.client;
      await expect(getActiveAppVersionPolicy()).resolves.toBeNull();
    });

    it("returns null for malformed version or non-boolean update policy", async () => {
      const malformedVersion = createSupabaseChain([
        {
          data: { version: "1.latest", release_notes: null, requires_update: true },
          error: null,
        },
      ]);
      mockSupabase = malformedVersion.client;
      await expect(getActiveAppVersionPolicy()).resolves.toBeNull();

      const malformedFlag = createSupabaseChain([
        {
        data: { version: "1.2.3", minimum_supported_version: null, release_notes: null, requires_update: "false" },
          error: null,
        },
      ]);
      mockSupabase = malformedFlag.client;
      await expect(getActiveAppVersionPolicy()).resolves.toBeNull();
    });
  });
});
