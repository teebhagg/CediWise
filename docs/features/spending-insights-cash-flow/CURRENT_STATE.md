# Feature CW-MOB-06 — Spending insights and “Survive the Month” cash flow

**Last reviewed:** 2026-10-28  
**Status:** Spending insights are present. The separate cash-flow detail screen and Home/Budget entry are hard-disabled by a source constant (`SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED = false`).

## 1. Purpose and problem solved

**Verified:** Insights summarize transaction patterns over selected periods; cash-flow projection is intended to estimate when a current balance may run out.

## 2. Target user and expected outcome

**Inferred:** Budget users need to understand category/time trends and whether available cash is likely to last until payday.

## 3. Current capabilities and journey

Insights route provides period/range selection, chart-type toggle, total/average summary, chart, and category breakdown from budget transactions. Cash-flow code offers setup, balance reset/update, recurring-obligation inputs, stale-data messaging, salary-day reset, projection, and run-out date. However, the route returns no UI and redirects while the constant is false; the Budget entry is also conditional on that constant.

## 4. Screens, components, hooks, state, services, and persistence

- Screens: `cediwise-mobile-app/app/budget/insights.tsx`, `app/budget/cash-flow.tsx`.
- UI/data: `components/features/budget/SpendingInsightsChart.tsx`, insight range/chart components, `utils/spendingPatterns.ts`, `utils/spendingPatternsLogic.ts`, `utils/cashFlow.ts`.
- State: `stores/cashFlowStore.ts`, budget store and recurring expense store.
- Persistence: transaction history in budget tables; cash balance/monthly income/reset date in `profiles` and user-keyed AsyncStorage; mutations use budget queue.

## 5. Rules, validation, calculations, and edge cases

**Verified:** Insights aggregate logged transactions by selected period/category. Cash-flow projection receives balance, active-cycle transactions, recurring expenses, and cycle start date. Staleness is shown after the reset age threshold; payday can prompt a reset. **Needs Validation:** projection assumptions for future income, irregular pay, inflation, fees, one-off expenses, and calendar/time-zone boundaries. Financial estimates are not a bank balance.

## 6. Loading, empty, success, error, and offline states

Insights shows a setup/empty message when there are no usable categories/transactions and chart content when data exists. Cash-flow source includes loading, setup, stale, and projection states, but those states are inaccessible while the feature gate is false. Cash-flow cache can render while remote profile refresh runs.

## 7. Dependencies and integrations

Depends on Budget transactions/cycles/income, recurring expenses, cash-flow profile fields, subscription budget entitlement, feature flag, PostHog, AsyncStorage, and Supabase.

## 8. Limitations and confusing flows

**Verified:** Cash-flow detail is currently unavailable in the checked-in build configuration because the flag is literally `false`. Insights quality is bounded by available local/remote history, including the 500-row hydration cap. Design requirements in `docs/superpowers/specs/2026-03-12-spending-insights-improvements-requirements.md` include chart accessibility and zero-spend behavior; implementation against the whole spec was not revalidated here.

## 9. Confirmed defects and unverified failure modes

- **Confirmed availability limitation (Verified):** “Survive the Month” UI is disabled by source flag; this is not evidence of a runtime bug if the release intentionally gates it.
- **Needs Validation:** Chart labels/aggregation and projection outputs for boundary dates, empty values, recurring changes, and more than 500 transactions.
- No numeric performance or forecast-accuracy defect was measured.

## 10. Performance, accessibility, security, and testability

Insights recomputes series from transaction arrays; no profiling was performed. A design spec calls for screen-reader summaries and non-color-only legends; conformance was not checked on device. Cash-flow balance and income are cached in AsyncStorage. Calculation helper tests exist for patterns/cash flow, but no forecast-validity or route-level integration test was run.

## 11. Missing capabilities and requirements to confirm

Confirm whether the cash-flow flag is intentionally off, what evidence is required to enable it, and whether user-visible forecasts should identify data freshness, confidence, and excluded assumptions. Validate the 1W/1M/6M/1Y semantics from the draft requirements against current product intent.

## 12. Proposed improvements

- **Quick wins:** Keep disabled-state behavior explicit and ensure no stale “cash flow” entry is advertised; add “estimate” and freshness labels when enabled.
- **Medium effort:** Verify range boundaries, chart accessibility, and forecast assumptions with representative fixtures and users.
- **Substantial:** Enable a reconciled projection that models scheduled income/recurring occurrences and shows uncertainty, after product acceptance and data-history completeness are defined.

## Source map

`cediwise-mobile-app/constants/featureFlags.ts`; `app/budget/insights.tsx`; `app/budget/cash-flow.tsx`; `app/(tabs)/budget.tsx`; `utils/spendingPatternsLogic.ts`; `utils/cashFlow.ts`; `stores/cashFlowStore.ts`.
