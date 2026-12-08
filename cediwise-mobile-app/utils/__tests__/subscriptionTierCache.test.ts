import { getTierInfo } from "../tierGate";
import {
  getUsableOfflineTier,
  MAX_OFFLINE_TIER_CACHE_AGE_MS,
  parseCachedSubscriptionTier,
  SUBSCRIPTION_TIER_CACHE_VERSION,
  type CachedSubscriptionTier,
} from "../subscriptionTierCache";

const now = Date.parse("2026-11-28T12:00:00.000Z");

function activeBudgetCache(overrides: Partial<CachedSubscriptionTier> = {}): CachedSubscriptionTier {
  return {
    version: SUBSCRIPTION_TIER_CACHE_VERSION,
    userId: "user-1",
    tierInfo: {
      ...getTierInfo("budget", null, null, null, false, "active"),
      billingCycle: "monthly",
    },
    currentPeriodEnd: "2026-12-15T00:00:00.000Z",
    cachedAt: new Date(now - 60_000).toISOString(),
    ...overrides,
  };
}

describe("offline subscription tier cache", () => {
  // getTierInfo reads the clock, so pin it or the fixtures expire for real.
  beforeAll(() => jest.useFakeTimers({ now }));
  afterAll(() => jest.useRealTimers());

  it("parses only the supported version and a valid user-scoped tier record", () => {
    const cached = activeBudgetCache();
    expect(parseCachedSubscriptionTier(cached)).toEqual(cached);
    expect(parseCachedSubscriptionTier({ ...cached, version: 2 })).toBeNull();
    expect(parseCachedSubscriptionTier({ ...cached, tierInfo: { tier: "gold" } })).toBeNull();
  });

  it("derives expense export access from caches created before the export flag", () => {
    const { canExportExpenses: _exportFlag, ...legacyTierInfo } = getTierInfo("budget", null, null, null, false, "active");
    const parsed = parseCachedSubscriptionTier({
      ...activeBudgetCache(),
      tierInfo: legacyTierInfo,
    });
    expect(parsed?.tierInfo.canExportExpenses).toBe(true);
  });

  it("retains the last confirmed paid tier only for the same user and before period end", () => {
    const cached = activeBudgetCache();
    expect(getUsableOfflineTier(cached, "user-1", now)?.effectiveTier).toBe("budget");
    expect(getUsableOfflineTier(cached, "user-2", now)).toBeNull();
    expect(getUsableOfflineTier({ ...cached, currentPeriodEnd: "2026-11-28T11:59:59.000Z" }, "user-1", now)).toBeNull();
  });

  it("does not trust a cache older than 24 hours or created in the future", () => {
    const cached = activeBudgetCache();
    expect(getUsableOfflineTier({
      ...cached,
      cachedAt: new Date(now - MAX_OFFLINE_TIER_CACHE_AGE_MS - 1).toISOString(),
    }, "user-1", now)).toBeNull();
    expect(getUsableOfflineTier({
      ...cached,
      cachedAt: new Date(now + 1).toISOString(),
    }, "user-1", now)).toBeNull();
  });

  it("uses a still-valid trial or grace window, then stops access at its recorded end", () => {
    const trial = activeBudgetCache({
      tierInfo: getTierInfo("budget", "2026-11-29T00:00:00.000Z", null, null, false, "trial"),
      currentPeriodEnd: null,
    });
    expect(getUsableOfflineTier(trial, "user-1", now)?.isOnTrial).toBe(true);
    expect(getUsableOfflineTier(trial, "user-1", Date.parse("2026-11-30T00:00:00.000Z"))).toBeNull();

    const grace = activeBudgetCache({
      tierInfo: getTierInfo("budget", null, null, null, false, "grace_period", "2026-11-29T00:00:00.000Z"),
      currentPeriodEnd: null,
    });
    expect(getUsableOfflineTier(grace, "user-1", now)?.isInGracePeriod).toBe(true);
    expect(getUsableOfflineTier(grace, "user-1", Date.parse("2026-11-30T00:00:00.000Z"))).toBeNull();
  });

  it("does not preserve access once a cached downgrade to Free is due", () => {
    const cached = activeBudgetCache({
      tierInfo: {
        ...getTierInfo("sme", null, "free", "2026-11-28T11:00:00.000Z", false, "active"),
        billingCycle: "quarterly",
      },
    });
    const result = getUsableOfflineTier(cached, "user-1", now);
    expect(result).toBeNull();
  });
});
