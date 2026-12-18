# CW-MOB-06 — Spending insights and cash-flow improvements

**Last reviewed:** 2026-11-25  
**Evidence basis:** [Current state](CURRENT_STATE.md), insights route/calculations and cash-flow feature gate. No forecast validation or chart accessibility session was run.

## A. Fix existing defects

### A1. Reconcile advertised cash-flow entry points with the disabled route — P1

- **Evidence:** cediwise-mobile-app/constants/featureFlags.ts sets SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED to false; app/budget/cash-flow.tsx returns no UI/redirects while disabled and the Budget entry is gated.
- **User benefit:** Avoids sending users into a dead end or promising an unavailable forecast.
- **Approach:** Confirm launch intent; if off, remove/label every visible entry and keep a clear explanation. If on, validate assumptions and enable only after the route has complete states.
- **Complexity:** S-M for copy/gating; L for safe release of forecasting.
- **Dependencies:** Budget history completeness, recurring expenses, profile balance, feature entitlement and forecast QA.
- **Risks:** Enabling early can present misleading runway estimates; removing an intended pilot can hide useful functionality.
- **Test strategy:** Route/feature-gate matrix for enabled, disabled, signed-out and old-client states; forecast fixtures before enabling.
- **Priority:** P1 if externally advertised; otherwise P2.

## B. Refine existing capabilities and workflows

### B1. Show the data window and meaning behind every insight — P2

- **Evidence:** spendingPatternsLogic derives category/time summaries from loaded budget transactions; hydration is capped at 500 (CW-MOB-04). Existing spec docs include accessibility/zero-spend expectations but approval status is unknown. Relevant source: `cediwise-mobile-app/utils/spendingPatternsLogic.ts`.
- **User benefit:** Users can judge whether a trend reflects a full period or incomplete local history.
- **Approach:** Display selected dates, transaction count, last sync and empty/zero distinction; provide text summaries alongside charts and do not rely on color alone.
- **Complexity:** M.
- **Dependencies:** Paginated budget history, range semantics, transaction timestamps and chart component.
- **Risks:** A freshness label can be stale itself unless driven by sync metadata.
- **Test strategy:** Zero-spend, missing categories, mixed currency/rounding, period boundaries, screen reader and color-blind checks.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Add a transparent cash-runway forecast when product intent is confirmed — P2

- **Evidence:** utils/cashFlow.ts accepts balance, cycle spend, recurring expense and cycle dates; the screen contains a forecast path but is disabled. Source path: `cediwise-mobile-app/utils/spendingPatternsLogic.ts`.
- **User benefit:** Turns retrospective charts into a practical estimate of whether cash will last to the next income date.
- **Approach:** Include scheduled income, recurring due dates and known commitments, show assumptions and a range/confidence rather than a definitive date, and allow user correction.
- **Complexity:** L.
- **Dependencies:** Complete transaction history, verified recurring semantics, variable-payday rules and profile freshness.
- **Risks:** False precision may cause financial harm; make exclusions explicit and avoid high-stakes recommendations.
- **Test strategy:** Scenario fixtures for irregular income, no income, zero/negative balance, leap months, missing history, time zones and expense shocks.
- **Priority:** P2 after the flag decision and model validation.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Compute insight totals on the server

- **Downside:** Deriving insights from on-device transactions either needs full-history download (data cost) or stays limited to the local window.
- **Alternative:** Aggregate by period and category with server-side RPCs, and keep on-device calculation for the current cycle and offline use. Pairs with CW-MOB-04 D4.

## Requirements to resolve

- Is “Survive the Month” intentionally disabled or awaiting release?
- Should 1W/1M/6M/1Y mean calendar ranges or rolling periods?
- What future income/expense information can the forecast assume?
- How should uncertainty and stale/incomplete data be communicated?

