/* U3: server-managed flags must fail safe when the config is missing, malformed, rolled back, or unreachable. */

jest.mock("@/services/versionUpdatePolicy", () => ({
  compareVersions: (left: string, right: string) => {
    const a = left.split(".").map(Number);
    const b = right.split(".").map(Number);
    for (let index = 0; index < 3; index += 1) {
      const delta = (a[index] ?? 0) - (b[index] ?? 0);
      if (delta !== 0) return delta;
    }
    return 0;
  },
  getCurrentAppVersion: () => "0.3.2",
}));

type Result = { data: unknown; error: unknown };
let mockResult: Result = { data: [], error: null };
let mockSupabase: unknown = null;

jest.mock("@/utils/supabase", () => ({
  get supabase() {
    return mockSupabase;
  },
}));

import AsyncStorage from "@react-native-async-storage/async-storage";

const FLAG = "value_first_onboarding_v1" as const;
const CACHE_KEY = "@cediwise_remote_feature_flags_v1";
const TTL_MS = 5 * 60 * 1000;

function serverReturns(result: Result) {
  mockResult = result;
  mockSupabase = {
    from: () => ({
      select: () => ({
        in: () => Promise.resolve(mockResult),
      }),
    }),
  };
}

function loadFlags() {
  let mod: typeof import("../featureFlags") | undefined;
  jest.isolateModules(() => {
    mod = require("../featureFlags");
  });
  return mod!;
}

describe("server-managed flags fail safe (U3)", () => {
  const originalEnv = process.env.EXPO_PUBLIC_VALUE_FIRST_ONBOARDING_V1;

  beforeEach(async () => {
    await AsyncStorage.clear();
    delete process.env.EXPO_PUBLIC_VALUE_FIRST_ONBOARDING_V1;
    mockSupabase = null;
    jest.useRealTimers();
  });

  afterAll(() => {
    if (originalEnv === undefined) delete process.env.EXPO_PUBLIC_VALUE_FIRST_ONBOARDING_V1;
    else process.env.EXPO_PUBLIC_VALUE_FIRST_ONBOARDING_V1 = originalEnv;
  });

  it("stays off when the config is missing and no cache exists", async () => {
    serverReturns({ data: [], error: null });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(false);
  });

  it("stays off when the server is unreachable, there is no cache, and the build default is off", async () => {
    serverReturns({ data: null, error: new Error("fetch failed") });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(false);
  });

  it("uses the last good server value while offline, within the cache window", async () => {
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now);
    await AsyncStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        fetchedAt: now - 60_000,
        flags: [{ flag_key: FLAG, enabled: true, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      }),
    );
    serverReturns({ data: null, error: new Error("fetch failed") });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(true);
    jest.restoreAllMocks();
  });

  it("does not trust an expired cache; falls back to the build default", async () => {
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now);
    await AsyncStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        fetchedAt: now - TTL_MS - 1,
        flags: [{ flag_key: FLAG, enabled: true, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      }),
    );
    serverReturns({ data: null, error: new Error("fetch failed") });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(false);
    jest.restoreAllMocks();
  });

  it("honours a rollback: a disabled server row wins over an enabled build default", async () => {
    process.env.EXPO_PUBLIC_VALUE_FIRST_ONBOARDING_V1 = "1";
    serverReturns({
      data: [{ flag_key: FLAG, enabled: false, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      error: null,
    });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(false);
  });

  it("treats a malformed rollout value as off rather than on", async () => {
    serverReturns({
      data: [{ flag_key: FLAG, enabled: true, rollout_percentage: "oops", platform: "all", minimum_app_version: null }],
      error: null,
    });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(false);
  });

  it("keeps a feature off for builds below its minimum app version", async () => {
    serverReturns({
      data: [{ flag_key: FLAG, enabled: true, rollout_percentage: 100, platform: "all", minimum_app_version: "0.4.0" }],
      error: null,
    });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(false);
  });

  it("ignores unknown extra fields from a newer schema", async () => {
    serverReturns({
      data: [{ flag_key: FLAG, enabled: true, rollout_percentage: 100, platform: "all", minimum_app_version: null, future_field: { x: 1 } }],
      error: null,
    });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(true);
  });
});
