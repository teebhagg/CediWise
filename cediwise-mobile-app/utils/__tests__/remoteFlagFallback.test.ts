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
import { Platform } from "react-native";

const FLAG = "value_first_onboarding_v1" as const;
const CASH_FLOW_FLAG = "survive_the_month_cash_flow_v1" as const;
const CACHE_KEY = "@cediwise_remote_feature_flags_v1";
const TTL_MS = 5 * 60 * 1000;

function serverReturns(result: Result) {
  mockResult = result;
  mockSupabase = {
    from: () => ({
      select: () => Promise.resolve(mockResult),
    }),
  };
}

function serverThrows() {
  const from = jest.fn(() => { throw new Error("network unavailable"); });
  mockSupabase = { from };
  return from;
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

  it("keeps the last known value after cache age when offline", async () => {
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
    await expect(isFeatureEnabled(FLAG)).resolves.toBe(true);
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

  it("allows the server to disable the existing cash-flow experience", async () => {
    serverReturns({
      data: [{ flag_key: CASH_FLOW_FLAG, enabled: false, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      error: null,
    });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(CASH_FLOW_FLAG, "user1")).resolves.toBe(false);
  });

  it("keeps the existing cash-flow experience available when no remote row exists", async () => {
    serverReturns({ data: [], error: null });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(CASH_FLOW_FLAG, "user1")).resolves.toBe(true);
  });

  it("does not fall through to an enabled build default on an excluded platform", async () => {
    process.env.EXPO_PUBLIC_VALUE_FIRST_ONBOARDING_V1 = "true";
    const excludedPlatform = Platform.OS === "ios" ? "android" : "ios";
    serverReturns({
      data: [{ flag_key: FLAG, enabled: true, rollout_percentage: 100, platform: excludedPlatform, minimum_app_version: null }],
      error: null,
    });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(FLAG, "user1")).resolves.toBe(false);
  });

  it("keeps a previously disabled flag off after cache expiry while offline", async () => {
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now);
    await AsyncStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        fetchedAt: now - TTL_MS - 1,
        flags: [{ flag_key: CASH_FLOW_FLAG, enabled: false, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      }),
    );
    serverReturns({ data: null, error: new Error("fetch failed") });
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(CASH_FLOW_FLAG, "user1")).resolves.toBe(false);
    jest.restoreAllMocks();
  });

  it("uses a disabled last-known flag if the Supabase client throws", async () => {
    await AsyncStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        fetchedAt: Date.now() - TTL_MS - 1,
        flags: [{ flag_key: CASH_FLOW_FLAG, enabled: false, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      }),
    );
    const from = serverThrows();
    const { refreshFeatureFlag } = loadFlags();
    await expect(refreshFeatureFlag(CASH_FLOW_FLAG, "user1")).resolves.toBe(false);
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("uses the last-known disabled flag when the remote request stalls", async () => {
    await AsyncStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        fetchedAt: Date.now() - TTL_MS - 1,
        flags: [{ flag_key: CASH_FLOW_FLAG, enabled: false, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      }),
    );
    mockSupabase = { from: () => ({ select: () => new Promise(() => undefined) }) };
    const { isFeatureEnabled } = loadFlags();
    await expect(isFeatureEnabled(CASH_FLOW_FLAG, "user1")).resolves.toBe(false);
  });

  it("keeps an in-memory server disable if writing the cache fails", async () => {
    const { isFeatureEnabled, refreshFeatureFlag } = loadFlags();
    const setItem = jest.spyOn(AsyncStorage, "setItem").mockRejectedValueOnce(new Error("storage full"));
    serverReturns({
      data: [{ flag_key: CASH_FLOW_FLAG, enabled: false, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      error: null,
    });
    await expect(isFeatureEnabled(CASH_FLOW_FLAG, "user1")).resolves.toBe(false);

    serverThrows();
    await expect(refreshFeatureFlag(CASH_FLOW_FLAG, "user1")).resolves.toBe(false);
    setItem.mockRestore();
  });

  it("coalesces overlapping refreshes so stale responses cannot overwrite a newer flag", async () => {
    let resolveRequest: ((result: Result) => void) | undefined;
    const from = jest.fn(() => ({
      select: () => new Promise<Result>((resolve) => { resolveRequest = resolve; }),
    }));
    mockSupabase = { from };
    const { refreshFeatureFlag } = loadFlags();
    const first = refreshFeatureFlag(CASH_FLOW_FLAG, "user1");
    const second = refreshFeatureFlag(CASH_FLOW_FLAG, "user1");
    expect(from).toHaveBeenCalledTimes(1);
    resolveRequest?.({
      data: [{ flag_key: CASH_FLOW_FLAG, enabled: false, rollout_percentage: 100, platform: "all", minimum_app_version: null }],
      error: null,
    });
    await expect(Promise.all([first, second])).resolves.toEqual([false, false]);
  });
});
