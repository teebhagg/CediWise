# Feature CW-MOB-06 — Spending insights and “Survive the Month” cash flow

**Last reviewed:** 2026-12-12
**Status:** Spending insights are present. The conservative cash-runway forecast is implemented locally, independently reviewed, and enabled by the local source flag. On 2026-12-12, ten focused mobile Jest suites passed (269 tests), and scoped ESLint passed for the calculator, forecast, setup widget and store modules. The broader Budget tab lint still reports hook/compiler errors in `app/(tabs)/(budget)/index.tsx`. On iPhone 17 Pro (iOS 26.3.1), Spending Insights displayed totals, averages, checked time, accessible period summary, recurring-bill context and category breakdown; 1-week and 1-month selections loaded updated totals after a brief history-check state. Budget displayed “Survive the Month,” and the setup form accepted synthetic GHS 0 income and kept “Start tracking” enabled. Setup was canceled without saving because the app targets a non-local Supabase host. The scheduled Edge warning that previously inferred runway from saved balance and income is disabled in local source until it uses the same history-based forecast; this Edge Function change could not be runtime-tested. Forecast output after persistence remains unverified; no hosted configuration or deployment was changed.

## 1. Purpose and problem solved

**Verified:** Insights summarize transaction patterns over selected periods; cash-flow projection is intended to estimate when a current balance may run out.

## 2. Target user and expected outcome

**Inferred:** Budget users need to understand category/time trends and whether available cash is likely to last until payday.

## 3. Current capabilities and journey

Insights route provides period/range selection, chart-type toggle, total/average summary, chart, and category breakdown from budget transactions. The iPhone simulator verified 1-week and 1-month selections, checked time, text summary, recurring-bill context and category totals on 2026-12-12. Cash-flow has a local forecast path for a typical average-spend case and a high-spend case, setup/reset, stale-data states, payday and recurring expense scheduling. The local source flag is enabled after independent review; the entry and setup form render on device. Persisted forecast output remains unverified because the app targets a non-local Supabase host.

## 4. Screens, components, hooks, state, services, and persistence

- Screens: `cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/budget/insights.tsx`, `app/(tabs)/(home,budget,learn,business)/budget/cash-flow.tsx`.
- UI/data: `components/features/budget/SpendingInsightsChart.tsx`, insight range/chart components, `utils/spendingPatterns.ts`, `utils/spendingPatternsLogic.ts`, `utils/cashFlow.ts`.
- State: `stores/cashFlowStore.ts`, budget store and recurring expense store.
- Persistence: transaction history in budget tables; cash balance/monthly income/reset date in `profiles` and user-keyed AsyncStorage; mutations use budget queue.

## 5. Rules, validation, calculations, and edge cases

**Verified (source, focused tests and simulator screen entry, 2026-12-12):** The forecast requires complete transaction history and seven full cycle days. It reconciles the saved balance against later non-savings transactions, uses only a locally confirmed net income amount, applies payday income, and schedules recurring bills from their start-date anchors. Exact dated recurring charges are not counted again in observed variable spending. It pauses when balance timing or recurring-expense data is unavailable. The device entry and setup form were verified; persisted output and error/retry states remain unverified because local Supabase is stopped and the app targets a non-local host. Financial estimates are scenarios, not a bank balance.

## 6. Loading, empty, success, error, and offline states

Insights shows a setup/empty message when there are no usable categories/transactions and chart content when data exists. Cash-flow now distinguishes loading, setup, stale, incomplete history, unavailable recurring schedules, missing/out-of-window balance dates, and forecast states. The local feature gate is enabled under the owner-approved conservative model; persisted forecast states remain unverified because the local API is unavailable and the app targets a non-local backend.

## 7. Dependencies and integrations

Depends on Budget transactions/cycles/income, recurring expenses, cash-flow profile fields, subscription budget entitlement, feature flag, PostHog, AsyncStorage, and Supabase.

## 8. Limitations and confusing flows

**Verified:** The local source flag is enabled after the owner approved the conservative model and the independent financial review approved the reviewed scope. The estimate starts on the day after today because the app does not track whether a scheduled bill due today was paid. It assumes the next configured payday's income is not already in the balance; early or advance deposits can otherwise be counted twice. Legacy income values are excluded until explicitly confirmed as net take-home pay. Insights quality is bounded by available local/remote history, including the 500-row hydration cap. On the fresh iPhone 17 Pro simulator build, the Budget entry and setup form render; synthetic GHS 0 net income enables “Start tracking.” **Needs Validation:** Persisted forecast success/error states and forecast visual presentation. The app configuration targets a non-local Supabase host, so setup was canceled to avoid sending synthetic financial values to that account. Design requirements in `docs/superpowers/specs/2026-03-12-spending-insights-improvements-requirements.md` include chart accessibility and zero-spend behavior; implementation against the whole spec was not revalidated here.

## 9. Confirmed defects and unverified failure modes

- **Verified:** The “Survive the Month” entry appears in Budget, setup opens, and GHS 0 monthly net income is accepted without disabling “Start tracking.”
- **Needs Validation:** Forecast success and failure views with persisted data. The form was canceled without saving synthetic values.
- **Needs Validation:** Chart labels/aggregation and projection outputs for boundary dates, empty values, recurring changes, and more than 500 transactions.
- No numeric performance or forecast-accuracy defect was measured.

## 10. Performance, accessibility, security, and testability

Insights recomputes series from transaction arrays; no profiling was performed. A design spec calls for screen-reader summaries and non-color-only legends; conformance was not checked on device. Cash-flow balance and income are cached in AsyncStorage. Calculation helper tests exist for patterns/cash flow, but no forecast-validity or route-level integration test was run.

## 11. Missing capabilities and requirements to confirm

Validate persisted forecast success/error/retry and offline behavior with a local API-backed simulator run. Check 6M/1Y period semantics and accessibility against the draft requirements. The owner approved the conservative inputs, range display and exclusions on 2026-12-12; that approval is reflected in the local feature flag only.

## 12. Proposed improvements

- **Quick wins:** Keep “estimate” and freshness labels visible, and confirm disabled-state behavior for builds where the local feature flag is off.
- **Medium effort:** Verify range boundaries, chart accessibility, and forecast assumptions with representative fixtures and users.
- **Substantial:** Verify the reconciled projection that models scheduled income/recurring occurrences and shows uncertainty with persisted local data and complete-history fixtures.

## Source map

`cediwise-mobile-app/constants/featureFlags.ts`; `app/(tabs)/(home,budget,learn,business)/budget/insights.tsx`; `app/(tabs)/(home,budget,learn,business)/budget/cash-flow.tsx`; `app/(tabs)/(budget)/index.tsx`; `utils/spendingPatternsLogic.ts`; `utils/cashFlow.ts`; `stores/cashFlowStore.ts`.
