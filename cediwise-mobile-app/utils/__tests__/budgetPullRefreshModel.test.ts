import {
  BUDGET_PULL_REFRESH_HIDE_DISTANCE,
  BUDGET_PULL_REFRESH_INDICATOR_HEIGHT,
  BUDGET_PULL_REFRESH_ROW_HEIGHT,
  BUDGET_PULL_REFRESH_SHOW_DISTANCE,
  BUDGET_PULL_REFRESH_THRESHOLD,
  getBudgetPullRefreshPhase,
  getBudgetPullRefreshProgress,
  getBudgetPullRefreshRowHeight,
  shouldStartBudgetRefreshOnRelease,
  shouldShowBudgetPullRefreshIndicator,
} from "../budgetPullRefreshModel";

describe("budget pull-to-refresh indicator model", () => {
  it("clamps progress to the native refresh threshold", () => {
    expect(getBudgetPullRefreshProgress(-12)).toBe(0);
    expect(getBudgetPullRefreshProgress(0)).toBe(0);
    expect(getBudgetPullRefreshProgress(BUDGET_PULL_REFRESH_THRESHOLD / 2)).toBe(
      0.5,
    );
    expect(getBudgetPullRefreshProgress(BUDGET_PULL_REFRESH_THRESHOLD)).toBe(1);
    expect(getBudgetPullRefreshProgress(BUDGET_PULL_REFRESH_THRESHOLD * 2)).toBe(
      1,
    );
  });

  it("moves through pull, release, and refreshing phases", () => {
    expect(getBudgetPullRefreshPhase(0, false)).toBe("pull");
    expect(
      getBudgetPullRefreshPhase(BUDGET_PULL_REFRESH_THRESHOLD - 0.01, false),
    ).toBe("pull");
    expect(
      getBudgetPullRefreshPhase(BUDGET_PULL_REFRESH_THRESHOLD, false),
    ).toBe("release");
    expect(
      getBudgetPullRefreshPhase(BUDGET_PULL_REFRESH_THRESHOLD, true),
    ).toBe("refreshing");
    expect(getBudgetPullRefreshPhase(0, true)).toBe("refreshing");
  });

  it("starts immediately on release at the ready-label threshold", () => {
    expect(BUDGET_PULL_REFRESH_THRESHOLD).toBe(44);
    expect(
      shouldStartBudgetRefreshOnRelease(
        BUDGET_PULL_REFRESH_THRESHOLD - 0.01,
        false,
      ),
    ).toBe(false);
    expect(
      shouldStartBudgetRefreshOnRelease(BUDGET_PULL_REFRESH_THRESHOLD, false),
    ).toBe(true);
    expect(
      shouldStartBudgetRefreshOnRelease(BUDGET_PULL_REFRESH_THRESHOLD, true),
    ).toBe(false);
  });

  it("uses hysteresis to keep the row stable as iOS settles", () => {
    expect(BUDGET_PULL_REFRESH_SHOW_DISTANCE).toBeGreaterThan(
      BUDGET_PULL_REFRESH_HIDE_DISTANCE,
    );
    expect(
      shouldShowBudgetPullRefreshIndicator(
        BUDGET_PULL_REFRESH_SHOW_DISTANCE - 0.01,
        false,
        false,
      ),
    ).toBe(false);
    expect(
      shouldShowBudgetPullRefreshIndicator(
        BUDGET_PULL_REFRESH_SHOW_DISTANCE,
        false,
        false,
      ),
    ).toBe(true);
    expect(
      shouldShowBudgetPullRefreshIndicator(4, false, true),
    ).toBe(true);
    expect(
      shouldShowBudgetPullRefreshIndicator(
        BUDGET_PULL_REFRESH_HIDE_DISTANCE,
        false,
        true,
      ),
    ).toBe(false);
    expect(shouldShowBudgetPullRefreshIndicator(0, true, false)).toBe(true);
  });

  it("eases the reserved content row between collapsed and expanded heights", () => {
    expect(getBudgetPullRefreshRowHeight(-0.5)).toBe(0);
    expect(getBudgetPullRefreshRowHeight(0)).toBe(0);
    expect(getBudgetPullRefreshRowHeight(0.5)).toBe(
      BUDGET_PULL_REFRESH_ROW_HEIGHT / 2,
    );
    expect(getBudgetPullRefreshRowHeight(1)).toBe(BUDGET_PULL_REFRESH_ROW_HEIGHT);
    expect(getBudgetPullRefreshRowHeight(1.5)).toBe(BUDGET_PULL_REFRESH_ROW_HEIGHT);
  });

  it("leaves clear trailing space after the header-aligned pill", () => {
    expect(BUDGET_PULL_REFRESH_ROW_HEIGHT).toBeGreaterThan(
      BUDGET_PULL_REFRESH_INDICATOR_HEIGHT,
    );
    expect(
      BUDGET_PULL_REFRESH_ROW_HEIGHT - BUDGET_PULL_REFRESH_INDICATOR_HEIGHT,
    ).toBe(18);
  });
});
