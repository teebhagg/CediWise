import {
  canShowCashFlowDetail,
  shouldRedirectCashFlowDetail,
  shouldTrackCashFlowDetailView,
  type CashFlowAccessState,
} from "../cashFlowAccess";

const allowed: CashFlowAccessState = {
  isFocused: true,
  flagResolved: true,
  flagEnabled: true,
  canAccessBudget: true,
};

describe("cash-flow screen access", () => {
  it("shows the detail only after the flag resolves, is enabled, and access is granted", () => {
    expect(canShowCashFlowDetail(allowed)).toBe(true);
    expect(canShowCashFlowDetail({ ...allowed, flagResolved: false })).toBe(false);
    expect(canShowCashFlowDetail({ ...allowed, flagEnabled: false })).toBe(false);
    expect(canShowCashFlowDetail({ ...allowed, canAccessBudget: false })).toBe(false);
  });

  it("redirects only a focused route after a resolved denial", () => {
    expect(shouldRedirectCashFlowDetail({ ...allowed, flagEnabled: false })).toBe(true);
    expect(shouldRedirectCashFlowDetail({ ...allowed, canAccessBudget: false })).toBe(true);
    expect(shouldRedirectCashFlowDetail({ ...allowed, isFocused: false, flagEnabled: false })).toBe(false);
    expect(shouldRedirectCashFlowDetail({ ...allowed, flagResolved: false, flagEnabled: false })).toBe(false);
  });

  it("tracks a view only when the visible screen has a forecast and analytics client", () => {
    const view = { ...allowed, hasForecast: true, hasAnalyticsClient: true };
    expect(shouldTrackCashFlowDetailView(view)).toBe(true);
    expect(shouldTrackCashFlowDetailView({ ...view, isFocused: false })).toBe(false);
    expect(shouldTrackCashFlowDetailView({ ...view, flagResolved: false })).toBe(false);
    expect(shouldTrackCashFlowDetailView({ ...view, flagEnabled: false })).toBe(false);
    expect(shouldTrackCashFlowDetailView({ ...view, canAccessBudget: false })).toBe(false);
    expect(shouldTrackCashFlowDetailView({ ...view, hasForecast: false })).toBe(false);
    expect(shouldTrackCashFlowDetailView({ ...view, hasAnalyticsClient: false })).toBe(false);
  });
});
