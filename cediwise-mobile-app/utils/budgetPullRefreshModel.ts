export const BUDGET_PULL_REFRESH_THRESHOLD = 44;
export const BUDGET_PULL_REFRESH_ROW_HEIGHT = 52;
export const BUDGET_PULL_REFRESH_INDICATOR_HEIGHT = 34;
export const BUDGET_PULL_REFRESH_SHOW_DISTANCE = 8;
export const BUDGET_PULL_REFRESH_HIDE_DISTANCE = 2;

export type BudgetPullRefreshPhase = "pull" | "release" | "refreshing";

export function getBudgetPullRefreshProgress(pullY: number): number {
  "worklet";
  return Math.min(Math.max(pullY / BUDGET_PULL_REFRESH_THRESHOLD, 0), 1);
}

export function getBudgetPullRefreshPhase(
  pullY: number,
  refreshing: boolean,
): BudgetPullRefreshPhase {
  "worklet";
  if (refreshing) return "refreshing";
  return pullY >= BUDGET_PULL_REFRESH_THRESHOLD ? "release" : "pull";
}

/** Start refresh on release at the same distance used by the ready label. */
export function shouldStartBudgetRefreshOnRelease(
  pullY: number,
  isBusy: boolean,
): boolean {
  "worklet";
  return !isBusy && pullY >= BUDGET_PULL_REFRESH_THRESHOLD;
}

/**
 * Uses separate show and hide distances so small scroll noise cannot make the
 * reserved row flash while iOS settles the rubber-band after release.
 */
export function shouldShowBudgetPullRefreshIndicator(
  pullY: number,
  refreshing: boolean,
  currentlyVisible: boolean,
): boolean {
  "worklet";
  if (refreshing) return true;
  return currentlyVisible
    ? pullY > BUDGET_PULL_REFRESH_HIDE_DISTANCE
    : pullY >= BUDGET_PULL_REFRESH_SHOW_DISTANCE;
}

/** Converts the eased row reveal value into the reserved content height. */
export function getBudgetPullRefreshRowHeight(revealProgress: number): number {
  "worklet";
  const reveal = Math.min(Math.max(revealProgress, 0), 1);
  return BUDGET_PULL_REFRESH_ROW_HEIGHT * reveal;
}
