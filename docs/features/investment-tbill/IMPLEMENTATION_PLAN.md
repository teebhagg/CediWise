# T-Bill and investment education: implementation plan

**Feature ID:** CW-MOB-17
**Last reviewed:** 2026-12-02  
**Status:** A1/B1 local source implementation is complete; local database integration and device verification remain partial. Focused calculator/dashboard tests passed. The migration was applied to the project’s local Supabase test database and its four provenance columns/check constraint were confirmed. A simulator attempt showed the screen, loading state, and read-error/manual fallback, but the local REST API was unreachable; a successful rate lookup remains unverified. Hosted changes and deployment were not performed.
**Completion boundary:** A1/B1 source implementation is complete locally. A successful live-rate lookup, remaining local integration/device checks, hosted migration and deployment are explicitly incomplete validation/release gates. C1 remains deferred.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** T-Bill simulator and admin rate entry existed, but no mobile read of `live_tbill_rates` was found. Local source now adds input validation, a mobile read path, rate provenance/freshness assessment, and action-level dashboard admin checks. Use CURRENT_STATE.md for evidence boundaries. A1/B1 are the current local slice; C1 remains deferred.

## Cross-feature order and decision gates

1. Product decisions were confirmed on 2026-11-29. Authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream CW-ADM-02 rate publishing/provenance; keep education separate from account execution.

**Confirmed decisions (2026-11-29):** educational-only scope; BoG Government T-Bill auction results; published interest rate (not discount rate); 14-day freshness; keep and disclose current `/365` simple-interest formula. D1 and D2 are deferred proposals.

## Data, compatibility, synchronization and offline

Keep the educational simple-interest model and existing rate rows. Add nullable provenance metadata compatibly; do not backfill unverifiable old rows. Missing provenance produces unavailable/stale state, not an invented rate. No durable local rate cache or brokerage execution data is added. The target migration is applied locally; unrelated pending migrations remain unapplied.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Bound and label the simulator inputs and outputs

- **Priority / effort:** P1 / S.
- **Current behavior (evidence):** The helper now rejects non-finite/non-positive principal, unsupported tenor, rates outside 0–100%, and non-finite outputs. The screen uses a fresh provenance-complete BoG interest rate or a labeled manual estimate. The `/365` simple-interest model still excludes auction pricing, taxes, fees and reinvestment. Source paths: `cediwise-mobile-app/calculators/tbill-simulator.ts` and `app/literacy/calculator/[calcId].tsx`.
- **Intended behavior:** Validate positive principal, supported tenor and nonnegative rate; show formula, assumptions, rate source/as-of date and excluded costs beside the result.
- **Expected user outcome:** Prevents an educational estimate from being mistaken for a guaranteed maturity value or executable quote.
- **Dependencies:** `live_tbill_rates`, admin rate publishing and literacy calculator UI.
- **Risks:** A disclaimer alone cannot correct a wrong/stale rate; show unavailable/stale state when provenance is missing.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/calculators/tbill-simulator.ts
  - Named modules, hooks, services, models, or API symbols: `live_tbill_rates`
  - Data/API contract: `live_tbill_rates`, admin rate publishing and literacy calculator UI.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Validate positive principal, supported tenor and nonnegative rate; show formula, assumptions, rate source/as-of date and excluded costs beside the result.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep the educational simple-interest model and existing rate rows. Add provenance/effective/fetched metadata compatibly. Missing provenance produces unavailable/stale state, not an invented rate. No brokerage execution data.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the failing behavior test first.** Local calculator tests cover formula, rounding, input bounds and overflow.
  - [x] **A1.2 Implement one vertical slice at a time.** Local source rejects invalid calculation inputs and exposes bounded tenor choices and estimate disclosures.
  - [x] **A1.3 Preserve data and recovery semantics.** An additive migration preserves existing rows and does not invent provenance. Applied to the local Supabase test database; provenance columns and constraint confirmed. Hosted application remains unverified.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Boundary tests for zero/negative/large amounts, tenor and rates; golden examples independently calculated using the displayed formula; stale/missing rate UI tests.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Stage rate metadata first. Keep scenarios educational and non-executing; use a narrow flag only if new scenario comparison needs staging.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Surface rate provenance and rate age in the journey

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** Local source manually records source URL, issue date and interest-rate basis; mobile source reads the newest matching row and applies a 14-day freshness check. There was no mobile read before this change. Neither the new schema nor hosted rows have been verified.
- **Intended behavior:** Store source name, effective/publication date and fetch timestamp with each rate; show them in the rate selector and result, with a clear stale/unavailable message.
- **Expected user outcome:** Learners can tell whether the estimate uses a current published rate or a saved educational example.
- **Dependencies:** Dashboard rate-entry fields, `live_tbill_rates`, mobile public read policy and calculator UI. No existing mobile rate cache was found; no durable cache is added.
- **Risks:** A displayed source/date can itself be inaccurate; require editorial validation and audit history.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/calculators/tbill-simulator.ts
  - Named modules, hooks, services, models, or API symbols: `live_tbill_rates`
  - Data/API contract: Dashboard rate-entry fields, `live_tbill_rates`, cache metadata and calculator UI.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Store source name, effective/publication date and fetch timestamp with each rate; show them in the rate selector and result, with a clear stale/unavailable message.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep the educational simple-interest model and existing rate rows. Add provenance/effective/fetched metadata compatibly. Missing provenance produces unavailable/stale state, not an invented rate. No brokerage execution data.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define the seam and write the failing behavior test first.** Validation, freshness and action tests now cover the pure contract and guarded action boundary.
  - [x] **B1.2 Implement one vertical slice at a time.** Local source adds provenance fields, guarded dashboard actions and mobile lookup states.
  - [x] **B1.3 Preserve data and recovery semantics.** Nullable provenance migration applied locally with no backfill; schema confirmed. Successful runtime reads remain unverified.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Fixtures for fresh, stale, absent and future-dated rows; admin validation tests and a screen-reader review of result context.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Stage rate metadata first. Keep scenarios educational and non-executing; use a narrow flag only if new scenario comparison needs staging.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Compare maturity scenarios without implying account execution

- **Priority / effort:** P3 / M.
- **Current behavior (evidence):** **Verified scope limit:** no investment holding, transaction or brokerage workflow was found in the inspected route tree. Relevant source: `cediwise-mobile-app/calculators/tbill-simulator.ts`.
- **Intended behavior:** Add side-by-side saved scenarios using the same disclosed formula; do not show a purchase action or claim a live offer.
- **Expected user outcome:** Lets learners compare tenor/rate/amount trade-offs while keeping the tool educational.
- **Dependencies:** Calculator state, rate provenance and product-content review.
- **Risks:** Comparisons can be interpreted as personalized investment advice; keep assumptions visible and avoid ranked recommendations.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/calculators/tbill-simulator.ts
  - Data/API contract: Calculator state, rate provenance and product-content review.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add side-by-side saved scenarios using the same disclosed formula; do not show a purchase action or claim a live offer.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep the educational simple-interest model and existing rate rows. Add provenance/effective/fetched metadata compatibly. Missing provenance produces unavailable/stale state, not an invented rate. No brokerage execution data.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Deterministic scenario tests, stale-rate comparison tests, accessibility review and copy review for advice boundaries.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Stage rate metadata first. Keep scenarios educational and non-executing; use a narrow flag only if new scenario comparison needs staging.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 day-count and pricing convention | Owner decision: deferred 2026-11-29 | Would change A1 formula | Deferred unless explicitly reopened |
| D2 real return | Source and date for inflation rate | Would extend A1/B1 output | Deferred unless explicitly reopened |

### D1 — Correct convention

- **Files:** `cediwise-mobile-app/calculators/tbill-simulator.ts` (`:38` uses `/ 365`).
- **Tasks:**
  - [ ] **D1.1** Record the official discount/interest-rate convention, day basis and tax treatment with sources.
  - [ ] **D1.2** Depends on D1.1. Golden fixtures for 91/182/364-day tenors; update the formula and displayed assumptions.
- **Acceptance:** fixtures match independently calculated official-convention values.

### D2 — Return after inflation

- **Tasks:**
  - [ ] **D2.1** Store inflation rate with source and as-of date (admin-entered like T-bill rates).
  - [ ] **D2.2** Depends on D2.1. Show nominal and real return side by side, labelled as estimates.
- **Acceptance:** missing or stale inflation data hides the real-return figure instead of guessing.


## Verification evidence (2026-12-01)

- Passed: mobile `npx jest calculators/__tests__/tbill-simulator.test.ts --runInBand` (10 tests).
- Passed: dashboard `npx vitest run lib/tbillRateValidation.test.ts lib/actions/tbill-rates.test.ts` (9 tests).
- Passed: mobile and dashboard `npx tsc --noEmit --pretty false` after fixing the Supabase query timeout typing.
- Passed: dashboard targeted ESLint.
- Passed with one existing warning: mobile targeted ESLint reports unused `DEFAULT_EXPANDED_HEIGHT` in the already-modified calculator route; no lint errors.
- Passed: migration execution against a disposable PostgreSQL 16 database with synthetic schema/rows; legacy-row preservation, valid provenance, invalid PDF/rate-basis rejection, and migration idempotency assertions passed.
- Passed: target migration `20261129120000` applied to the project’s local Supabase test database; confirmed columns `issue_date`, `rate_basis`, `source_name`, `source_url` and `live_tbill_rates_provenance_state_check`.
- Partial: iOS simulator reached the T-Bill Projection screen and displayed the educational notice, loading state, then the read-error/manual-rate fallback. A synthetic local rate row was prepared, but successful retrieval was not observed because the local REST API became unreachable. The synthetic row was removed and its absence verified.
- Not run: accessibility session, hosted/production verification, or deployment. Unrelated local migrations were left pending.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- Read-only independent review found and the implementation addressed freshness-on-refocus, URL canonicalization/constraint parity, and year-zero date validation. The reviewer confirmed no actionable findings remain; delayed screen refocus with a pending live query is still unverified on device.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
