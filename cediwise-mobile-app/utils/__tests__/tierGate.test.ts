import {
  getTierInfo,
  getTrialDays,
  isTierLoadingForCurrentUser,
  shouldRedirectToBudgetForRestrictedUser,
} from "../tierGate";

describe("getTrialDays", () => {
  it("is 30 days through 19 December 2026", () => {
    expect(getTrialDays(Date.UTC(2026, 11, 19, 23, 59, 59, 999))).toBe(30);
  });

  it("is 15 days from 20 December 2026", () => {
    expect(getTrialDays(Date.UTC(2026, 11, 20))).toBe(15);
  });

  it("matches the server trial policy", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const server = require("../../../supabase/functions/_shared/trialPolicy");
    for (const t of [Date.UTC(2026, 11, 2), Date.UTC(2026, 11, 19, 23, 59, 59), Date.UTC(2026, 11, 20), Date.UTC(2027, 0, 5)]) {
      expect(getTrialDays(t)).toBe(server.trialDaysAt(t));
    }
  });
});

describe("getTierInfo", () => {
  it("allows AI chat on the free tier", () => {
    const info = getTierInfo("free", null);
    expect(info.canAccessBudget).toBe(false);
    expect(info.canAccessAIChat).toBe(true);
    expect(info.canExportExpenses).toBe(false);
  });

  it("allows expense export for Budget and SME access", () => {
    expect(getTierInfo("budget", null).canExportExpenses).toBe(true);
    expect(getTierInfo("sme", null).canExportExpenses).toBe(true);
  });

  it("allows AI chat on paid tiers", () => {
    expect(getTierInfo("budget", null).canAccessAIChat).toBe(true);
    expect(getTierInfo("sme", null).canAccessAIChat).toBe(true);
  });

  it("allows AI chat during SME trial", () => {
    const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const info = getTierInfo("free", trialEndsAt);
    expect(info.effectiveTier).toBe("sme");
    expect(info.canAccessAIChat).toBe(true);
  });

  it("does not grant paid access while the first payment is pending", () => {
    const info = getTierInfo("sme", null, null, null, false, "pending_payment");
    expect(info.tier).toBe("sme");
    expect(info.effectiveTier).toBe("free");
    expect(info.canAccessBudget).toBe(false);
    expect(info.canAccessSME).toBe(false);
    expect(info.canExportExpenses).toBe(false);
  });

  it("ends grace access at its recorded deadline even if the janitor has not run", () => {
    const info = getTierInfo(
      "budget",
      null,
      null,
      null,
      false,
      "grace_period",
      new Date(Date.now() - 60_000).toISOString(),
    );
    expect(info.isInGracePeriod).toBe(false);
    expect(info.effectiveTier).toBe("free");
    expect(info.canExportExpenses).toBe(false);
  });

  it("allows export during an active trial and an unexpired grace period", () => {
    expect(getTierInfo("free", new Date(Date.now() + 60_000).toISOString()).canExportExpenses).toBe(true);
    expect(getTierInfo("budget", null, null, null, false, "grace_period", new Date(Date.now() + 60_000).toISOString()).canExportExpenses).toBe(true);
  });
});

describe("tier access route readiness", () => {
  it("keeps the gate loading while auth or the current user's tier is unresolved", () => {
    expect(
      isTierLoadingForCurrentUser({
        authLoading: true,
        requestLoading: false,
        currentUserId: "user-a",
        resolvedUserId: "user-a",
      }),
    ).toBe(true);
    expect(
      isTierLoadingForCurrentUser({
        authLoading: false,
        requestLoading: false,
        currentUserId: "user-b",
        resolvedUserId: "user-a",
      }),
    ).toBe(true);
  });

  it("marks the gate ready only for the account whose tier finished loading", () => {
    expect(
      isTierLoadingForCurrentUser({
        authLoading: false,
        requestLoading: false,
        currentUserId: "user-a",
        resolvedUserId: "user-a",
      }),
    ).toBe(false);
    expect(
      isTierLoadingForCurrentUser({
        authLoading: false,
        requestLoading: true,
        currentUserId: "user-a",
        resolvedUserId: "user-a",
      }),
    ).toBe(true);
  });

  it("redirects only a signed-in user after a completed free-tier check", () => {
    expect(
      shouldRedirectToBudgetForRestrictedUser({
        hasUser: true,
        isLoading: true,
        canAccessBudget: false,
      }),
    ).toBe(false);
    expect(
      shouldRedirectToBudgetForRestrictedUser({
        hasUser: false,
        isLoading: false,
        canAccessBudget: false,
      }),
    ).toBe(false);
    expect(
      shouldRedirectToBudgetForRestrictedUser({
        hasUser: true,
        isLoading: false,
        canAccessBudget: false,
      }),
    ).toBe(true);
    expect(
      shouldRedirectToBudgetForRestrictedUser({
        hasUser: true,
        isLoading: false,
        canAccessBudget: true,
      }),
    ).toBe(false);
  });
});
