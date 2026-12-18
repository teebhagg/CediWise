# Savings vault: implementation plan

**Feature ID:** CW-MOB-09
**Last reviewed:** 2026-12-02
**Status:** A1 and B1 implementation complete and locally verified. Hosted multi-device reconciliation and accessibility scaling remain unverified. C1 is closed as out of scope by the owner’s deposit-tracker decision.
**Completion boundary:** A1/B1 local implementation is complete. The two unchecked items below are hosted multi-device and accessibility/comprehension validation, not missing source work. C1 is out of scope.
**Scope source:** CURRENT_STATE.md and the approved A1/B1 recommendations in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Vault store/deposit history/calculator, budget rollover mapping and local-user scoping. See CURRENT_STATE.md for current behavior and evidence labels. A1 and B1 are implemented; C1 was not selected for this deposit-tracker scope.

## Cross-feature order and decision gates

1. The owner resolved the product gate on 2026-11-28: Savings Vault is a cumulative deposit tracker.
2. A1 reconciliation precedes the B1 copy update; withdrawals/goals are outside the approved work package.

**Cross-feature dependencies:**
- Upstream CW-MOB-04 cycle rollover/Savings mapping; withdrawals/goals wait for vault semantics.

**Open decisions:** None block A1/B1. A future ledger, withdrawals, transfers, goals, or scheduled contributions require a new product decision.

## Data, compatibility, synchronization and offline

Treat a successful empty remote read as authoritative while retaining identified pending local mutations. Keep historical deposit/rollover rows immutable. The approved scope remains a cumulative deposit tracker; no schema or queue format change was needed.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Resolve stale cached deposits against a successful empty remote result

**Status:** Implemented and locally verified on 2026-11-28. Hosted multi-device behavior and deployment were not verified.

- **Priority / effort:** P2 / M.
- **Prior behavior (source evidence):** A successful empty result could leave stale cache rows visible. A1 now adopts empty remote results and overlays identified pending queue mutations.
- **Intended behavior:** Reconcile server-confirmed rows and local pending mutations separately; treat an authoritative empty result as empty, retain only identified unsynced writes, and report partial failures.
- **Expected user outcome:** Prevents a removed/cleared remote history from appearing as a current balance while preserving legitimate offline entries.
- **Dependencies:** `vaultStore` local cache, `budgetSync` mutation IDs and user/account scoping.
- **Risks:** Incorrect merge can erase offline deposits or double count rollovers; define ownership and mutation ordering before changing behavior.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/stores/vaultStore.ts
  - Named modules, hooks, services, models, or API symbols: `vaultStore`, `budgetSync`
  - Data/API contract: `vaultStore` local cache, `budgetSync` mutation IDs and user/account scoping.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Successful empty remote read shows zero confirmed deposits while retaining identified offline inserts; retries never double count.
- **Architecture decision:**
  - Preferred approach: Reconcile server-confirmed rows and local pending mutations separately; treat an authoritative empty result as empty, retain only identified unsynced writes, and report partial failures.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Treat a successful empty remote read as authoritative while retaining identified pending local mutations. Keep historical deposit/rollover rows immutable. Add withdrawals only if product confirms available-balance semantics; reconcile opening balances and prior deposits in a migration.
- **Dependency-ordered task checklist:** See the implementation and verification status below.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Store tests for empty/nonempty remote result, pending local insert, deletion, account switch, duplicate rollover and failed refresh; database integration for multiple devices.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** No flag or schema change. Local implementation is complete; hosted multi-device and production behavior were not exercised.
- **Manual QA:** Emulator screenshot verified tracker labeling and successful-sync status. ADB access and a pull-to-refresh interaction were not verified. Large-text/screen-reader and hosted multi-device checks remain open.
- **Verification evidence:** Focused store suite passed (25 tests); mobile `tsc --noEmit` passed. Scoped lint on changed UI passed. Tests ran with ts-jest diagnostics disabled because existing unrelated `debtStore.ts` TypeScript diagnostics prevent the default focused Jest invocation.
- **Task checklist:**
  - [x] **A1.1** Approved reconciliation contract and added public-store behavior coverage.
  - [x] **A1.2** Implemented startup/refresh reconciliation, pending FIFO updates, and owner/logout guards.
  - [x] **A1.3** Confirmed no schema/queue format change; cache and pending-write recovery cases pass locally.
  - [ ] **A1.4** Hosted multi-device integration and device refresh verification remain unverified. Local multi-device evidence 2026-12-09 (local Supabase, not hosted): iOS and Android both signed into iosuser.qa2@example.test. Starting balance changed on iOS from 0 to 1,000.00; Android showed 20,693.10 after relaunch (was 19,693.10); iOS showed 20,693.10 after relaunch with a fresh sync timestamp. Screenshots in docs/audits/evidence/2026-12-09-savings-vault-multidevice/. Hosted multi-device checks remain deferred (D-Q6), so the box stays open.

### B1 — Name the current total according to what it measures

**Status:** Implemented and locally verified on 2026-11-28. Accessibility scaling and comprehension research were not performed.

- **Priority / effort:** P1 / S.
- **Current behavior (evidence):** **Verified limitation:** no withdrawal/outflow flow was found; `vaultCalculator.ts` totals starting balance and deposits (`app/vault.tsx`, `stores/vaultStore.ts`). Source path: `cediwise-mobile-app/stores/vaultStore.ts`.
- **Intended behavior:** Until outflows are supported, label the number as “tracked savings deposits” and explain that it does not reconcile with a bank/mobile-money balance; show the last update state.
- **Expected user outcome:** Users do not mistake cumulative recorded deposits for cash currently available to spend.
- **Dependencies:** Vault copy, design system and accessibility labels.
- **Risks:** The copy may be revised if product scope changes from the confirmed deposit tracker.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/vault.tsx
  - File: cediwise-mobile-app/stores/vaultStore.ts
  - Named modules, hooks, services, models, or API symbols: `vaultCalculator.ts`
  - Data/API contract: Vault copy, design system and accessibility labels.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Until outflows are supported, label the number as “tracked savings deposits” and explain that it does not reconcile with a bank/mobile-money balance; show the last update state.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Treat a successful empty remote read as authoritative while retaining identified pending local mutations. Keep historical deposit/rollover rows immutable. Add withdrawals only if product confirms available-balance semantics; reconcile opening balances and prior deposits in a migration.
- **Verification evidence:** Four sync-status tests passed; emulator screenshot showed the tracked-deposit label, balance caveat, and successful-sync timestamp. Mobile TypeScript and scoped lint passed.
- **Dependency-ordered task checklist:**
  - [x] **B1.1** Confirmed cumulative deposit-tracker semantics.
  - [x] **B1.2** Added accurate total copy and sync status for loading, success, not-yet-synced, and failure states.
  - [x] **B1.3** No persistence or schema change; A1 continues to preserve queued writes and saved values on error.
  - [ ] **B1.4** Accessibility scaling and user-comprehension review remain unverified. Evidence 2026-12-09 (iOS simulator, iPhone 17 Pro, extra-extra-extra-large text): Home vault card and Savings Vault history screen render without clipping; the tracker label, record caveat, sync timestamp, filters and history rows are all visible (`docs/audits/evidence/2026-12-09-savings-vault-large-text/`). User-comprehension review with representative users is still not done, so the box stays open.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** UI/copy assertions, large-text and screen-reader review, and user comprehension testing with representative users.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** No flag or schema change. Withdrawals/goals are out of scope under the confirmed tracker decision.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Support withdrawals and savings goals if the vault represents a real balance

**Status:** Closed as out of scope on 2026-11-28 after the owner selected cumulative deposit-tracker behavior. Do not implement this package without a new product decision.

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** **Verified scope limitation:** route/store model deposits only. The owner confirmed deposit-tracker semantics on 2026-11-28 (`docs/features/savings-vault/CURRENT_STATE.md`). Relevant source: `cediwise-mobile-app/stores/vaultStore.ts`.
- **Intended behavior:** Add immutable withdrawal/adjustment events with reason, date, idempotency and audit history; optionally allow named goals and scheduled contributions. Do not mutate historical rollover rows in place.
- **Expected user outcome:** Keeps the displayed balance aligned with money moved out and helps users make progress toward a named goal.
- **Dependencies:** Product definition, budget transfer semantics, Supabase schema/RLS, offline queue and reconciliation rules.
- **Risks:** Double-counting transfers with expenses and cross-device conflicts; require a single ownership/event model and reversal workflow.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/stores/vaultStore.ts
  - Data/API contract: Product definition, budget transfer semantics, Supabase schema/RLS, offline queue and reconciliation rules.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add immutable withdrawal/adjustment events with reason, date, idempotency and audit history; optionally allow named goals and scheduled contributions. Do not mutate historical rollover rows in place.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Treat a successful empty remote read as authoritative while retaining identified pending local mutations. Keep historical deposit/rollover rows immutable. Add withdrawals only if product confirms available-balance semantics; reconcile opening balances and prior deposits in a migration.
- **Dependency-ordered task checklist:**
- Not scheduled; withdrawals, ledger reconciliation, and goals are outside the confirmed product scope.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Calculation invariants, duplicate/offline withdrawal retry, concurrent device and budget-transfer integration tests, accessibility review of goal progress.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** No flag or schema change. Withdrawals/goals are out of scope under the confirmed tracker decision.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Not selected. The owner’s 2026-11-28 deposit-tracker decision supersedes the ledger/goal alternatives below.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 withdrawals first | Not selected: tracker semantics confirmed | No withdrawal ledger in this work package | Closed |
| D2 goals and pots | Deferred outside tracker scope | No goal/pot model in this work package | Closed |

### D1 — Withdrawals before automatic deposits

**Disposition:** Not selected; the owner confirmed cumulative deposit-tracker semantics.

- **Files:** `stores/vaultStore.ts`, `utils/vaultCalculator.ts`, `app/vault.tsx`, new migration for withdrawal/adjustment events.
- **Tasks:** Not scheduled under the approved tracker scope.
- **Acceptance:** withdrawals reduce the total; retries create one event; historical rollover rows are never mutated.

### D2 — Goals and savings pots

**Disposition:** Deferred outside the approved tracker scope.

- **Tasks:** Not scheduled under the approved tracker scope.
- **Acceptance:** goal progress equals the sum of its events; the set-aside amount matches fixtures across month lengths.


## Verification evidence

- Passed: `npx jest --runInBand stores/__tests__/vaultStore.test.ts utils/__tests__/vaultSyncStatus.test.ts --globals='{"ts-jest":{"diagnostics":false}}'` (29 tests).
- Passed: `npx tsc --noEmit --pretty false` in `cediwise-mobile-app`.
- Passed: scoped ESLint on `app/vault.tsx`, `utils/vaultSyncStatus.ts`, and its tests.
- Passed: scoped `git diff --check` on Savings Vault implementation files.
- Not verified: hosted multi-device reconciliation, production deployment/runtime, pull-to-refresh on device, large text/screen reader behavior, and user comprehension.

## Review and release exit criteria

- A1/B1 code and local verification are complete; remaining external and accessibility checks are listed above.
- Preserve unrelated staged and unstaged work; no staging, commit, push, database write, or deployment was performed.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit for local implementation: A1/B1 evidence is recorded and C1 is closed by scope decision. Do not claim release readiness until the listed remote/device/accessibility checks are complete.
