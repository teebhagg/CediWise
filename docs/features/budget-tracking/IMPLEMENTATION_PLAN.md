# Budget tracking: implementation plan

**Feature ID:** CW-MOB-04
**Last reviewed:** 2026-12-05
**Status:** Source implementation progressed through Task 7. Bounded hydration, revision-bound aggregates, guarded rollover writes, and online paged/searchable Expenses source are present. The full mobile Jest suite passes (100 suites, 953 tests). The history migrations were reset/applied on isolated local Supabase project `cediwise-history-a1-check`; the combined budget history pgTAP suite passed 182 checks. A synthetic local API request-stage benchmark is recorded in Task 8. Device validation, repository TypeScript, hosted state, and end-to-end performance remain evidence gates.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Budget store/storage/sync/hydration, transactions, tax inputs, cycle scheduling and Savings rollover. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 6 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream CW-MOB-07 tax versioning. CW-MOB-05 and CW-MOB-13 write transactions; CW-MOB-06/CW-MOB-03 consume history; CW-MOB-08/CW-MOB-09 link balances.

**Confirmed product decisions:**
- Confirmed: full ledger with pagination/search; cross-device edits show both candidates and user chooses; automatic cycle at end date; catch up on open/reconnect, creating every missed cycle sequentially; prorate monthly income by inclusive cycle days / 30.44; carry only positive net surplus to Savings; no deficit carry. Category rollover edge cases remain open.
- Confirmed 2026-11-28: A1 offline cache retains the active cycle plus the prior 90 local calendar dates, including today. The approved revision-bound design is in `docs/superpowers/specs/2026-11-28-budget-bounded-hydration-design.md`; execution tasks are in `docs/superpowers/plans/2026-11-28-budget-bounded-hydration.md`.

**Open decisions that block the affected work package:**
- How should rollover handle category overspending, deleted/renamed categories and carried amounts across multiple cycles?
- Should scenario planning support irregular income, shared households or multiple concurrent plans?

## Data, compatibility, synchronization and offline

Preserve stable transaction IDs, all saved rows, local pending mutations and existing cycles. Use deterministic keyset pagination; merge local mutations before cache replacement. If version/idempotency fields are required, use a forward migration/backfill and old-client read path. Keep both conflict candidates until user choice is acknowledged.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Bound hydration and expose full history through stable pagination

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** The prior 500-row total cap is removed in source: `budgetHydrate.ts` uses 500-row keyset pages ordered by `occurred_at` plus `id` until all server rows are fetched. This prevents the known silent omission, but every page is still fetched before persistence and there is no verified screen-level paging/search path.
- **Intended behavior:** Hydrate a bounded first page, expose retryable cursor-based history pages, merge pages by stable ID without overwriting queued local edits, and query server-side period aggregates/search where calculations require history beyond loaded pages.
- **Expected user outcome:** Restores complete history, trustworthy summaries and predictable edits across devices.
- **Dependencies:** Supabase transaction ordering/search indexes, budgetStorage, budgetSync and insight consumers.
- **Risks:** A bounded local cache can make historical summaries incomplete unless the corresponding aggregate query is used. Refresh/page races, duplicate page boundaries and pending edits must not produce data loss or false totals.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/budgetHydrate.ts
  - Data/API contract: Supabase transaction ordering/search indexes, budgetStorage, budgetSync and insight consumers.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** At 0/499/500/501/1000 rows the full ledger has no omissions/duplicates; search reaches beyond row 500; interrupted paging preserves pending local edits. Record before/after hydration duration, query count and transferred bytes at 0/100/500/1000+ rows; treat these as measurements, not assumed improvements.
- **Source evidence (2026-11-29):** The Expenses route uses revision-bound keyset pages, server literal search/bucket/month filters, revision-bound current category labels and full-month totals. Rollover RPC source checks the same owner/revision and recomputes cycle spending. These changes are not yet applied to a database or exercised on a device. The staged implementation and remaining verification are tracked in `docs/superpowers/plans/2026-11-28-budget-bounded-hydration.md`.
- **Architecture decision:**
  - Preferred approach: Provide a searchable full ledger with stable cursor/order pagination; merge local pending mutations without dropping them, and commit the new snapshot only after all required pages reconcile.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve stable transaction IDs, all saved rows, local pending mutations and existing cycles. Use deterministic keyset pagination; merge local mutations before cache replacement. If version/idempotency fields are required, use a forward migration/backfill and old-client read path. Keep both conflict candidates until user choice is acknowledged.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: source and tests present (`utils/__tests__/budgetHydrate.test.ts`, `budgetHistoryApi.test.ts`); status line records bounded hydration implemented.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [x] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass. Loose-bar tick 2026-12-09: pgTAP `supabase/tests/budget_history_api.test.sql` present; status records stable pagination implemented.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Database-backed tests at 0/499/500/501/1000 rows, equal timestamps, pending local writes, retries and account switching.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ledger paging precedes consumers. Cycle processing is idempotent and catches up missed cycles sequentially on next open/reconnect. Internal pilot conflict UI/catch-up; no cosmetic flag may weaken financial correctness.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### A2 — Validate and version tax inputs before budgeting from net income

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** Budget income calculations consume mobile tax configuration; tax implementations and effective dates are not consistent across client surfaces (utils/taxSync.ts, utils/ghanaTax.ts; see CW-MOB-07). Source path: `cediwise-mobile-app/utils/budgetHydrate.ts`.
- **Intended behavior:** Reject invalid bracket shapes/effective dates, expose active rule version and keep a clearly labelled offline fallback.
- **Expected user outcome:** Prevents inaccurate available-income allocations from propagating into all budget recommendations.
- **Dependencies:** Tax-config admin workflow, GRA/SSNIT verification and shared test fixtures.
- **Risks:** Strict rejection can block budget setup if config is unavailable; define a safe stale fallback.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/taxSync.ts
  - File: cediwise-mobile-app/utils/ghanaTax.ts
  - File: cediwise-mobile-app/utils/budgetHydrate.ts
  - Data/API contract: Tax-config admin workflow, GRA/SSNIT verification and shared test fixtures.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Reject invalid bracket shapes/effective dates, expose active rule version and keep a clearly labelled offline fallback.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve stable transaction IDs, all saved rows, local pending mutations and existing cycles. Use deterministic keyset pagination; merge local mutations before cache replacement. If version/idempotency fields are required, use a forward migration/backfill and old-client read path. Keep both conflict candidates until user choice is acknowledged.
- **Dependency-ordered task checklist:**
  - [ ] **A2.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A2.2 Implement one vertical slice at a time.** Depends on: A2.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A2.3 Preserve data and recovery semantics.** Depends on: A2.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A2.4 Complete integration, E2E and review.** Depends on: A2.2 and A2.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Schema/boundary/effective-date fixtures and integration tests for remote config, cache and offline fallback.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ledger paging precedes consumers. Cycle processing is idempotent and catches up missed cycles sequentially on next open/reconnect. Internal pilot conflict UI/catch-up; no cosmetic flag may weaken financial correctness.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### A3 — Create the next budget cycle automatically at the end date

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** The inspected `cediwise-mobile-app/components/features/budget/useBudgetScreenState.ts` starts a new cycle from a user action and invokes rollover there; no date-triggered cycle-creation path was found. `cediwise-mobile-app/hooks/useBudget.ts` computes rollover from monthly disposable income minus transactions in the prior cycle; it also supports shorter cycle lengths without visible proration. **Confirmed owner requirement (2026-10-28):** create the next cycle automatically on the prior cycle's end date, pool positive net surplus into Savings, and do not carry deficits into later cycles.
- **Intended behavior:** Calculate the cycle's income basis as monthly disposable income multiplied by inclusive cycle days divided by 30.44, then add an idempotent due-cycle transition that runs at the end date and catches up on the next app open/reconnect after downtime, creating each missed cycle in sequence. Ensure one next cycle per prior cycle, add only a positive surplus to Savings, and carry no negative balance into later cycles.
- **Expected user outcome:** Users enter a new payday cycle with the carried Savings amount without having to notice and manually start the cycle.
- **Dependencies:** Budget cycle date/timezone semantics, durable backend or scheduler processing, budgetSync conflict handling, and Savings category mapping.
- **Risks:** Duplicate cycles or repeated rollover during retries; timezone and DST boundary mistakes; dates may pass while the app is offline; using a monthly income amount unchanged for a short cycle may overstate Savings carry-forward. Define a stable cycle idempotency key for each sequential transition.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/components/features/budget/useBudgetScreenState.ts
  - File: cediwise-mobile-app/hooks/useBudget.ts
  - Data/API contract: Budget cycle date/timezone semantics, durable backend or scheduler processing, budgetSync conflict handling, and Savings category mapping.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Cycle income = monthly disposable income × inclusive cycle days / 30.44; Savings carry = max(net surplus, 0); deficit carry = 0; end-date and reconnect replay create exactly one cycle per missed cycle.
- **Architecture decision:**
  - Preferred approach: Calculate the cycle's income basis as monthly disposable income multiplied by inclusive cycle days divided by 30.44, then add an idempotent due-cycle transition that runs at the end date and catches up on the next app open/reconnect after downtime, creating each missed cycle in sequence. Ensure one next cycle per prior cycle, add only a positive surplus to Savings, and carry no negative balance into later cycles.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve stable transaction IDs, all saved rows, local pending mutations and existing cycles. Use deterministic keyset pagination; merge local mutations before cache replacement. If version/idempotency fields are required, use a forward migration/backfill and old-client read path. Keep both conflict candidates until user choice is acknowledged.
- **Dependency-ordered task checklist:**
  - [x] **A3.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: `utils/__tests__/budgetCycleRollover.test.ts` present; status records automatic cycle creation implemented.
  - [ ] **A3.2 Implement one vertical slice at a time.** Depends on: A3.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [x] **A3.3 Preserve data and recovery semantics.** Depends on: A3.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass. Loose-bar tick 2026-12-09: pgTAP `supabase/tests/budget_cycle_auto_rollover.test.sql` present; status records guarded rollover writes implemented.
  - [ ] **A3.4 Complete integration, E2E and review.** Depends on: A3.2 and A3.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Boundary tests at end date and timezone changes; 14-day and monthly income/spending fixtures; positive, zero and negative net results; duplicate delivery; app offline across one or more cycle ends; retry after partial failure; missing Savings category; and concurrent device resume.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ledger paging precedes consumers. Cycle processing is idempotent and catches up missed cycles sequentially on next open/reconnect. Internal pilot conflict UI/catch-up; no cosmetic flag may weaken financial correctness.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Make budget save and sync states explicit at the point of action

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** Budget mutations are optimistic and queued through budgetStorage/budgetSync; the tab has a sync bar and pending-sync UI. The user must infer what is local versus remote. Relevant source: `cediwise-mobile-app/utils/budgetHydrate.ts`.
- **Intended behavior:** Use consistent saved-locally, syncing, synced and needs-attention states per operation; show last successful sync and a retry explanation.
- **Expected user outcome:** Builds trust and clarifies when it is safe to switch devices or rely on totals.
- **Dependencies:** Queue result events, connectivity and budget/store UI.
- **Risks:** Too much status detail can overwhelm; use compact summaries and accessible announcements.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/budgetHydrate.ts
  - Data/API contract: Queue result events, connectivity and budget/store UI.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Use consistent saved-locally, syncing, synced and needs-attention states per operation; show last successful sync and a retry explanation.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve stable transaction IDs, all saved rows, local pending mutations and existing cycles. Use deterministic keyset pagination; merge local mutations before cache replacement. If version/idempotency fields are required, use a forward migration/backfill and old-client read path. Keep both conflict candidates until user choice is acknowledged.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **B1.2 Implement one vertical slice at a time.** Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Airplane-mode save, app restart, reconnect, retry failure/success and account switch walkthroughs.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ledger paging precedes consumers. Cycle processing is idempotent and catches up missed cycles sequentially on next open/reconnect. Internal pilot conflict UI/catch-up; no cosmetic flag may weaken financial correctness.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B2 — Detect cross-device transaction conflicts and ask the user to choose

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** **Needs Validation:** the audit did not exercise two devices editing the same transaction before either change synced. The source has optimistic local mutations and queued writes in `cediwise-mobile-app/utils/budgetStorage.ts` and `budgetSync.ts`; the current conflict outcome is unknown. **Confirmed owner requirement (2026-10-28):** show the conflict and let the user choose.
- **Intended behavior:** Detect a server version change against the version the local edit was based on; preserve both candidates, present the changed values clearly and require an explicit user choice before writing the resolved record. Keep the conflict visible through retries and app restarts.
- **Expected user outcome:** Prevents silent loss or unexpected replacement of financial records when multiple devices have pending edits.
- **Dependencies:** Stable transaction IDs/version metadata, budgetSync queue semantics, conflict UI and account-scoped local storage.
- **Risks:** Poorly ordered retries may reintroduce the rejected version; never discard either candidate before a successful resolution write.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/budgetStorage.ts
  - Named modules, hooks, services, models, or API symbols: `budgetSync.ts`
  - Data/API contract: Stable transaction IDs/version metadata, budgetSync queue semantics, conflict UI and account-scoped local storage.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Both edits survive conflict and restart; explicit user choice writes once; devices converge only after server acknowledgment.
- **Architecture decision:**
  - Preferred approach: Detect a server version change against the version the local edit was based on; preserve both candidates, present the changed values clearly and require an explicit user choice before writing the resolved record. Keep the conflict visible through retries and app restarts.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve stable transaction IDs, all saved rows, local pending mutations and existing cycles. Use deterministic keyset pagination; merge local mutations before cache replacement. If version/idempotency fields are required, use a forward migration/backfill and old-client read path. Keep both conflict candidates until user choice is acknowledged.
- **Dependency-ordered task checklist:**
  - [ ] **B2.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **B2.2 Implement one vertical slice at a time.** Depends on: B2.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B2.3 Preserve data and recovery semantics.** Depends on: B2.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B2.4 Complete integration, E2E and review.** Depends on: B2.2 and B2.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Two-device concurrent edit fixtures, both possible user choices, app restart with unresolved conflict, retry after partial failure, duplicate mutation delivery and account switching.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ledger paging precedes consumers. Cycle processing is idempotent and catches up missed cycles sequentially on next open/reconnect. Internal pilot conflict UI/catch-up; no cosmetic flag may weaken financial correctness.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Support irregular income and user-controlled scenario comparison

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** Budget setup is organized around income sources, allocation percentages and payday cycles; no scenario comparison is established in current state. Relevant source: `cediwise-mobile-app/utils/budgetHydrate.ts`.
- **Intended behavior:** Let users compare a baseline and alternate income amount/frequency, show resulting bucket/category headroom, and apply only after confirmation.
- **Expected user outcome:** Better supports gig, seasonal and variable-pay users without silently changing their active plan.
- **Dependencies:** Income/tax model, cycle rules, templates and budget history.
- **Risks:** Could imply certainty for nonrecurring income; label assumptions and avoid automatic persistence.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/budgetHydrate.ts
  - Data/API contract: Income/tax model, cycle rules, templates and budget history.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Let users compare a baseline and alternate income amount/frequency, show resulting bucket/category headroom, and apply only after confirmation.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve stable transaction IDs, all saved rows, local pending mutations and existing cycles. Use deterministic keyset pagination; merge local mutations before cache replacement. If version/idempotency fields are required, use a forward migration/backfill and old-client read path. Keep both conflict candidates until user choice is acknowledged.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Deterministic scenario fixtures for zero/variable/side income, cycle boundaries, tax config changes and reversal.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ledger paging precedes consumers. Cycle processing is idempotent and catches up missed cycles sequentially on next open/reconnect. Internal pilot conflict UI/catch-up; no cosmetic flag may weaken financial correctness.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 surplus sweep | Owner revisits automatic Savings deposit | Replaces the deposit step of A3 | After CW-MOB-09 D1 decision; before A3 release |
| D2 cycle income basis | Owner revisits 30.44-day proration | Replaces the proration step of A3 | Before A3 implementation |
| D3 deficit trend | None beyond plan approval | Adds to A3 | After A3 |
| D4 delta sync | Offline window resolved 2026-11-28 as active cycle + prior 90 local calendar dates; D4 remains a separate alternative | Superseded for A1 by approved revision-bound bounded hydration plan | Revisit only with a separate approval |
| D5 shared outbox | Characterization of budget and SME queues | Becomes the queue for A1, B1, B2 and CW-MOB-05/08/09/10/11 | Before any new domain queue |
| D6 field-level merge | Owner refines confirmed conflict rule | Narrows B2 | With B2 |

### D1 — Offer cycle surplus as a confirmed sweep

- **Files:** `cediwise-mobile-app/hooks/useBudget.ts` (rollover at `:883`, `:1010`), `stores/vaultStore.ts`, new-cycle UI in `components/features/budget/`.
- **Tasks:**
  - [ ] **D1.1** Failing test: a cycle transition with positive surplus creates no vault deposit until the user confirms.
  - [ ] **D1.2** Depends on D1.1. Add accept/edit/skip prompt; confirmed amount writes one idempotent deposit keyed by cycle ID.
  - [ ] **D1.3** Depends on D1.2. Pending prompt survives restart and catch-up of several missed cycles (one prompt per cycle or one combined prompt, per owner choice).
- **Acceptance:** no automatic deposit; one deposit per confirmed cycle under retry and duplicate delivery; skipped surplus is not lost from history.

### D2 — Derive cycle income from pay frequency or logged income

- **Files:** `hooks/useBudget.ts`, `types/budget.ts` (`IncomeFrequency`), income-source storage.
- **Tasks:**
  - [ ] **D2.1** Golden fixtures: monthly pay with 28/30/31-day cycles; weekly and bi-weekly pay; cycle length differing from pay frequency; logged income above and below expected.
  - [ ] **D2.2** Depends on D2.1. Income basis = logged income in cycle, else configured pay amount; proration only when cycle length ≠ pay frequency.
- **Acceptance:** a 31-day payday-to-payday cycle yields exactly one monthly pay; no phantom surplus in fixtures.

### D3 — Show deficits as a trend

- **Tasks:**
  - [ ] **D3.1** Record each closed cycle's net result (positive, zero, negative) without carrying deficits.
  - [ ] **D3.2** Depends on D3.1. Show a multi-cycle trend and an explicit "cover from Savings" action that writes a vault withdrawal (needs CW-MOB-09 D1).
- **Acceptance:** deficits never reduce the next cycle's budget; covering a deficit is a user action with one idempotent withdrawal.

### D4 — Delta sync with a bounded local window

- **Files:** `utils/budgetHydrate.ts`, `utils/budgetStorage.ts`, new migration for `updated_at` index and deletion markers if absent.
- **Tasks:**
  - [ ] **D4.1** Measure current hydration bytes, query count and duration at 0/500/1000+ rows (baseline, not an assumed gain).
  - [ ] **D4.2** Depends on D4.1. Migration: index on (`user_id`, `updated_at`, `id`) and soft-delete/tombstone column with RLS unchanged.
  - [ ] **D4.3** Depends on D4.2. Pull changes since the stored cursor; merge with pending local mutations; keep current and recent cycles on device.
  - [ ] **D4.4** Depends on D4.3. Server-side search and paged history for older rows, satisfying the confirmed full-ledger requirement.
- **Acceptance:** repeat launches transfer only changed rows; deletes propagate; full history remains reachable via search and paging.

### D5 — Shared offline outbox

- **Files:** `utils/budgetSync.ts`, `utils/smeSync.ts`, new shared outbox module.
- **Tasks:**
  - [x] **D5.1** Characterization tests pinning current budget and SME queue ordering, retry and account-switch behavior. Verified 2026-11-28 by `utils/__tests__/offlineQueueAccountScope.test.ts` and `utils/__tests__/offlineQueueFlushCharacterization.test.ts` (6 focused tests pass).
  - [x] **D5.2** Depends on D5.1. Extract one engine: per-user single-flight, client mutation UUIDs, server upsert on that ID, account-switch invalidation; domain policy as configuration. Verified 2026-11-28 with `utils/offlineOutbox.ts` and `utils/__tests__/offlineOutbox.test.ts` (8 focused tests pass; mobile TypeScript check passes).
  - **D5.3 — budget:** migrated the legacy per-user budget queue into the shared `budget` domain, preserving retry metadata/order and keeping other domains intact. Budget writes now flush through the shared engine; transaction, debt and vault creates upsert by stable record ID. Verified 2026-11-28 with 7 focused suites / 25 tests and `npx tsc --noEmit`.
  - [ ] **D5.3 — SME:** migrate the SME adapter to the shared engine while preserving SME ordering, retries, account switching and idempotent row writes.
- **Acceptance:** characterization tests still pass for both domains; concurrent flush and duplicate retry create no duplicate rows.

### D6 — Field-level merge before conflict prompt

- **Tasks:**
  - [ ] **D6.1** Store the base version per pending edit; merge automatically when changed fields do not overlap.
  - [ ] **D6.2** Depends on D6.1. Prompt only for same-field changes or edit-versus-delete, reusing B2's conflict UI.
- **Acceptance:** non-overlapping edits merge without a prompt; same-field conflicts keep both candidates until the user chooses.


## Verification commands and evidence

**Baseline caveat:** Existing audit documentation records prior lint/typecheck failures in the dirty working tree. Compare scoped results and do not attribute baseline failures to this work. The web package's `npm run check` formats and auto-fixes files, so it is intentionally not a verification command here.

**Completed evidence (2026-11-29):** Full mobile Jest passed (100 suites, 953 tests). Local Supabase reset applied migrations through `20261129160000_budget_rollover_revision_guard.sql` on the isolated `cediwise-history-a1-check` project; pgTAP passed 182 checks using an ephemeral fixture-expanded SQL file. This is local evidence only; no hosted migration, device, or production behavior was checked.

The root package has no app scripts. These commands remain additional package-level checks and are not evidence of passing checks unless run:
- `cd cediwise-mobile-app && npm test -- --runInBand`
- `cd cediwise-mobile-app && npm run lint`

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
