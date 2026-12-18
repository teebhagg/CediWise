# Spending insights and cash-flow: implementation plan

**Feature ID:** CW-MOB-06
**Last reviewed:** 2026-12-12
**Status:** Owner approved the conservative local forecast model on 2026-12-12. Local implementation is complete; ten focused mobile Jest suites (269 tests) pass, along with scoped ESLint for the calculator, forecast, setup widget and store modules. An independent financial review approved the forecast scope. The source feature flag is enabled locally. On 2026-12-12 the app built, installed and launched on iPhone 17 Pro (iOS 26.3.1). The Budget entry and setup form were visible; synthetic GHS 0 income kept “Start tracking” enabled. The app targets a non-local Supabase host, so the form was canceled without saving. Persisted forecast presentation remains open. The broader Budget tab lint reports hook/compiler errors. No schema, hosted setting, or deployment was changed.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Insights/cash-flow routes, spendingPatternsLogic, cashFlow, budget history, recurring expenses and feature flags. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 3 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream CW-MOB-04 complete history/sync freshness and CW-MOB-05 recurring semantics; CW-MOB-03 may surface results.

**Resolved for the local implementation (owner decision, 2026-12-12):** Use a conservative model from current balance, observed spending, payday, monthly income and scheduled recurring expenses; show a range and list exclusions. Persisted output still needs a local API-backed simulator run.

## Data, compatibility, synchronization and offline

Use complete paginated history where available; derive freshness from sync metadata. The local flag is enabled only for the approved conservative model. Do not treat setup entry as forecast acceptance; persisted success/error, restart, offline and stale-data behavior still need local API-backed verification.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Reconcile advertised cash-flow entry points with the disabled route

- **Priority / effort:** P1 / S-M for copy/gating; L for safe release of forecasting..
- **Current behavior (evidence):** cediwise-mobile-app/constants/featureFlags.ts sets SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED to false; app/budget/cash-flow.tsx returns no UI/redirects while disabled and the Budget entry is gated.
- **Intended behavior:** Confirm launch intent; if off, remove/label every visible entry and keep a clear explanation. If on, validate assumptions and enable only after the route has complete states.
- **Expected user outcome:** Avoids sending users into a dead end or promising an unavailable forecast.
- **Dependencies:** Budget history completeness, recurring expenses, profile balance, feature entitlement and forecast QA.
- **Risks:** Enabling early can present misleading runway estimates; removing an intended pilot can hide useful functionality.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/constants/featureFlags.ts
  - File: cediwise-mobile-app/app/budget/cash-flow.tsx
  - Data/API contract: Budget history completeness, recurring expenses, profile balance, feature entitlement and forecast QA.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Route/flag behavior matches enabled, disabled, signed-out and old-client matrix; no dead CTA; do not enable without approved forecast fixtures.
- **Architecture decision:**
  - Preferred approach: Confirm launch intent; if off, remove/label every visible entry and keep a clear explanation. If on, validate assumptions and enable only after the route has complete states.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Use complete paginated history where available; derive freshness from sync metadata. The local flag exposes the approved forecast model; hosted configuration and release remain unchanged. Persisted/retry/offline behavior is unverified.
- **Dependency-ordered task checklist:**
  - [ ] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Route/feature-gate matrix for enabled, disabled, signed-out and old-client states; forecast fixtures before enabling.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** `SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED` is true in this local working tree after owner approval, focused tests, and independent review. This does not change a hosted setting or release. Recheck startup, entry visibility, and empty/error/offline states in a fresh simulator build before claiming device validation.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Show the data window and meaning behind every insight

**Phase 5 source review (2026-12-12):** The current insights screen displays the selected range, transaction count, checked time and a text summary beside the chart. Simulator verification covered the 1-week and 1-month ranges. The owner-approved conservative forecast is implemented locally and the feature flag is enabled; setup renders on the simulator, but saving was intentionally canceled because the app targets a non-local Supabase host. Persisted forecast UI and failure/retry states remain open.

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** spendingPatternsLogic derives category/time summaries from loaded budget transactions; hydration is capped at 500 (CW-MOB-04). Existing spec docs include accessibility/zero-spend expectations but approval status is unknown. Relevant source: `cediwise-mobile-app/utils/spendingPatternsLogic.ts`.
- **Intended behavior:** Display selected dates, transaction count, last sync and empty/zero distinction; provide text summaries alongside charts and do not rely on color alone.
- **Expected user outcome:** Users can judge whether a trend reflects a full period or incomplete local history.
- **Dependencies:** Paginated budget history, range semantics, transaction timestamps and chart component.
- **Risks:** A freshness label can be stale itself unless driven by sync metadata.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/spendingPatternsLogic.ts
  - Data/API contract: Paginated budget history, range semantics, transaction timestamps and chart component.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Display selected dates, transaction count, last sync and empty/zero distinction; provide text summaries alongside charts and do not rely on color alone.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Use complete paginated history where available; derive freshness from sync metadata. The local flag exposes the approved forecast model; hosted configuration and release remain unchanged. Persisted/retry/offline behavior is unverified.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **B1.2 Implement one vertical slice at a time.** Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Zero-spend, missing categories, mixed currency/rounding, period boundaries, screen reader and color-blind checks.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** `SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED` is true in this local working tree after owner approval, focused tests, and independent review. This does not change a hosted setting or release. Recheck startup, entry visibility, and empty/error/offline states in a fresh simulator build before claiming device validation.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add a transparent cash-runway forecast when product intent is confirmed

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** utils/cashFlow.ts accepts balance, cycle spend, recurring expense and cycle dates; the screen contains a forecast path but is disabled. Source path: `cediwise-mobile-app/utils/spendingPatternsLogic.ts`.
- **Intended behavior:** Include scheduled income, recurring due dates and known commitments, show assumptions and a range/confidence rather than a definitive date, and allow user correction.
- **Expected user outcome:** Turns retrospective charts into a practical estimate of whether cash will last to the next income date.
- **Dependencies:** Complete transaction history, verified recurring semantics, variable-payday rules and profile freshness.
- **Risks:** False precision may cause financial harm; make exclusions explicit and avoid high-stakes recommendations.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/cashFlow.ts
  - File: cediwise-mobile-app/utils/spendingPatternsLogic.ts
  - Data/API contract: Complete transaction history, verified recurring semantics, variable-payday rules and profile freshness.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Include scheduled income, recurring due dates and known commitments, show assumptions and a range/confidence rather than a definitive date, and allow user correction.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Use complete paginated history where available; derive freshness from sync metadata. The local flag exposes the approved forecast model; hosted configuration and release remain unchanged. Persisted/retry/offline behavior is unverified.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Scenario fixtures for irregular income, no income, zero/negative balance, leap months, missing history, time zones and expense shocks.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** `SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED` is true in this local working tree after owner approval, focused tests, and independent review. This does not change a hosted setting or release. Recheck startup, entry visibility, and empty/error/offline states in a fresh simulator build before claiming device validation.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 server-side aggregates | CW-MOB-04 D4 approved | Changes B1's data source for older periods | After CW-MOB-04 D4.2 |

### D1 — Insight totals from server RPCs

- **Files:** `cediwise-mobile-app/utils/spendingPatternsLogic.ts`, `app/budget/insights.tsx`, new owner-scoped aggregate RPC migration.
- **Tasks:**
  - [ ] **D1.1** pgTAP: aggregates by period and category return only the caller's rows and match fixture totals.
  - [ ] **D1.2** Depends on D1.1. Use RPC totals for ranges beyond the local window; keep on-device calculation for the current cycle and offline.
- **Acceptance:** 6M/1Y totals equal the full ledger, not the local window; offline shows the local window with its date range.


## Verification commands (planned only; not run)

Run the affected package scripts after implementation. The root package has no app scripts; commands below are documented from package manifests and are not evidence of passing checks:
- `cd cediwise-mobile-app && npm test -- --runInBand`
- `cd cediwise-mobile-app && npm run lint`

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
