export type CashFlowAccessState = {
  isFocused: boolean;
  flagResolved: boolean;
  flagEnabled: boolean;
  canAccessBudget: boolean;
};

export function canShowCashFlowDetail(state: CashFlowAccessState): boolean {
  return state.flagResolved && state.flagEnabled && state.canAccessBudget;
}

export function shouldRedirectCashFlowDetail(state: CashFlowAccessState): boolean {
  return state.isFocused && state.flagResolved && (!state.flagEnabled || !state.canAccessBudget);
}

export function shouldTrackCashFlowDetailView(
  state: CashFlowAccessState & {
    hasForecast: boolean;
    hasAnalyticsClient: boolean;
  },
): boolean {
  return state.isFocused && canShowCashFlowDetail(state) && state.hasForecast && state.hasAnalyticsClient;
}
