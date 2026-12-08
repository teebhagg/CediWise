# Expenses and recurring expenses: implementation plan

**Feature ID:** CW-MOB-05
**Last reviewed:** 2026-12-05
**Status:** A1, B1 and C1 are implemented locally. iOS Files export reconciled with the local fixture. Batch recovery, recurring behavior, reconnect, large-history scrolling, Android parity and accessibility still have open acceptance cases.
**Completion boundary:** A1.4, B1.4 and C1.4 remain open. The [acceptance matrix](#phase-e-acceptance-matrix-2026-12-05) records the verified results and release blockers. Proposed D-series work remains unapproved.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Expense routes/modals, useBudget, transaction queues, recurring expense store and category/cycle data. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 3 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream CW-MOB-04 transaction IDs, queue/idempotency, cycles and categories; CW-MOB-06 depends on recurring semantics.

**Open decisions that block the affected work package:**
- Should recurring expenses only affect plans, or create due transaction drafts?
- Can users edit an imported transaction's date/category without losing import provenance?
- Is uncategorized entry acceptable after categories exist but do not match?
- Are receipts, exports and cross-cycle search in scope?

## Data, compatibility, synchronization and offline

Keep transaction IDs and pending queue semantics. Draft IDs are stable/account-scoped and saves idempotent. Do not materialize recurring ledger rows until product semantics and deduplication against manual/MoMo entries are approved.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Make partial batch-save recovery durable and unambiguous

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** BatchTransactionModal and app/expenses.tsx represent partial saves and unsaved rows, while ordinary transactions are optimistic/queued through useBudget. Duplicate retry and draft-restoration behavior was not exercised. Source path: `cediwise-mobile-app/app/expenses.tsx`.
- **Intended behavior:** Give each draft a stable client ID, persist unsaved drafts, show row-level success/failure and retry only failed rows with idempotent writes.
- **Expected user outcome:** Prevents missed or duplicated expenses after one row fails or the app closes mid-batch.
- **Dependencies:** budgetSync idempotency, batch modal state, transaction IDs and queue UI.
- **Risks:** Reusing IDs incorrectly could overwrite a prior transaction; define uniqueness and idempotency at the server seam.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/expenses.tsx
  - Data/API contract: budgetSync idempotency, batch modal state, transaction IDs and queue UI.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Only failed rows retry after a partial batch; successful rows produce zero duplicates on repeated submit; drafts survive restart and never cross accounts.
- **Architecture decision:**
  - Preferred approach: Give each draft a stable client ID, persist unsaved drafts, show row-level success/failure and retry only failed rows with idempotent writes.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep transaction IDs and pending queue semantics. Draft IDs are stable/account-scoped and saves idempotent. Do not materialize recurring ledger rows until product semantics and deduplication against manual/MoMo entries are approved.
- **Implementation status (2026-11-29):** Locally implemented with no schema or dependency change. Account-scoped AsyncStorage drafts, stable transaction/outbox IDs, retryable durable handoff, stale transaction-delta rebasing, conflict rejection, and protected recovery rows are covered by focused unit tests. Independent review rechecked the race fixes. No server or device integration was performed.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the failing behavior test first.** Focused store/outbox tests cover account isolation, restart restoration, durable failure, duplicate mutation IDs, transaction rebasing and stale same-row conflict.
  - [x] **A1.2 Implement one vertical slice at a time.** Local implementation covers durable drafts, row-level recovery state, stable IDs and idempotent shared-outbox retry.
  - [x] **A1.3 Preserve data and recovery semantics.** No schema change was needed; local persistence and account-scoped recovery are covered by unit tests.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Partial failure, offline, app restart, duplicate tap/retry, account switch and server conflict tests.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Pilot durable drafts if storage changes. Keep planned recurring obligations distinct from posted transactions until policy is confirmed.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Separate recurring obligations from actual ledger transactions

- **Priority / effort:** P1 / M-L depending on generation..
- **Current behavior (evidence):** recurringExpensesStore/useRecurringExpenses and recurringHelpers feed monthly-equivalent obligations into budget math; current route evidence does not establish auto-materialized transactions. Relevant source: `cediwise-mobile-app/app/expenses.tsx`.
- **Intended behavior:** Label planned recurring amounts clearly; if product intends transaction generation, create a due-item confirmation/skip workflow with idempotent occurrence IDs and reconciliation.
- **Expected user outcome:** Users can tell what is scheduled/expected versus what they actually paid.
- **Dependencies:** recurring_expenses, budget_cycles, categories, cash-flow model and queue semantics.
- **Risks:** Automatic generation can double count manually entered or imported expenses.
- **Scope decision (2026-11-29):** Keep recurring expenses plan-only. Their monthly equivalent affects budget planning; they do not create ledger transactions. Users log an expense separately when they pay. Due-item generation, reminders and occurrence reconciliation remain out of this change.
- **Local implementation (2026-11-29):** The recurring summary is now labeled “Planned monthly commitments” and explains that payments must be logged separately. No storage, calculation or schema behavior changed. Device rendering remains unverified.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/expenses.tsx
  - Data/API contract: recurring_expenses, budget_cycles, categories, cash-flow model and queue semantics.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Label planned recurring amounts clearly; if product intends transaction generation, create a due-item confirmation/skip workflow with idempotent occurrence IDs and reconciliation.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep transaction IDs and pending queue semantics. Draft IDs are stable/account-scoped and saves idempotent. Do not materialize recurring ledger rows until product semantics and deduplication against manual/MoMo entries are approved.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **B1.2 Implement one vertical slice at a time.** Local recurring-obligation labeling implementation is present; device and integration acceptance remain open. Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Monthly/weekly/annual cadence, end dates, due-day shifts, skipped occurrence, manual duplicate and offline replay cases.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Pilot durable drafts if storage changes. Keep planned recurring obligations distinct from posted transactions until policy is confirmed.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add transaction search and shareable/exportable history

- **Priority / effort:** P3 / M.
- **Current behavior (evidence):** app/expenses.tsx supported month/bucket filtering and grouped history. `utils/budgetHydrate.ts` already loads complete transaction history through stable cursor pages of 500 rows; SectionList virtualizes the rendered rows. Source paths: `cediwise-mobile-app/app/expenses.tsx`, `cediwise-mobile-app/utils/budgetHydrate.ts`.
- **Intended behavior:** Add category/date/text filters, pagination and CSV export with explicit time zone/currency/selection scope.
- **Expected user outcome:** Speeds up finding a purchase, reconciling statements and preparing records.
- **Dependencies:** Complete pagination, privacy/backup policy, Expo file/share APIs and receipt/attachment policy.
- **Risks:** Exporting sensitive financial data to untrusted apps; require user confirmation and safe temporary-file handling.
- **Local implementation (2026-11-29):** Added note/category search, category chips, existing month and bucket filters, matching count, and confirmed CSV sharing of the current filtered result. The confirmation states record count, filters, GHS, and UTC date handling. CSV omits internal IDs, guards spreadsheet formulas, writes to the existing Expo cache directory, and opens the native share sheet. Focused unit tests and existing cursor-pagination tests pass. Device share-sheet behavior and large-history export remain unverified.
- **Continuation (2026-11-30):** Category filtering and export fetch all matching pages at a fixed revision. Category results are keyed by owner, query, selected category and revision; partial empty views can load older pages or retry. The export confirmation retains owner, revision, category metadata, filters and records together, and sharing repeats the owner/generation check immediately before opening the share sheet. Successful CSV files remain in cache for up to 24 hours to let recipient apps read them; expiry sweeps run on Expenses mount and before later exports, and failed shares clean up immediately. Expiry across process shutdown is best-effort. Uncategorized can be filtered explicitly. Focused validation: 3 Jest suites / 15 tests pass. Full TypeScript check remains blocked by duplicate `seedMode` declarations at `hooks/useBudget.ts:210,220` (unrelated dirty source); local integration suite remains blocked by stale local schema; device share-sheet path remains behind first-run consent.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/expenses.tsx
  - Data/API contract: Complete pagination, privacy/backup policy, Expo file/share APIs and receipt/attachment policy.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add category/date/text filters, pagination and CSV export with explicit time zone/currency/selection scope.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep transaction IDs and pending queue semantics. Draft IDs are stable/account-scoped and saves idempotent. Do not materialize recurring ledger rows until product semantics and deduplication against manual/MoMo entries are approved.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **C1.2 Implement one vertical slice at a time.** Local search/export implementation is present; large-history and share-sheet validation remain open. Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Search/filter boundary fixtures, large list scroll, CSV escaping, time-zone and export-redaction tests.
- **Pagination evidence:** Existing stable cursor paging retrieves successive 500-row pages through all available transactions; existing cursor pagination tests pass. The expense screen retains `SectionList` virtualization.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Pilot durable drafts if storage changes. Keep planned recurring obligations distinct from posted transactions until policy is confirmed.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 savings pots and termly cadence | Owner decides recurring semantics (existing open question) | Changes B1's monthly-equivalent model for large bills | After CW-MOB-09 D2 model |
| D2 shared outbox for batches | CW-MOB-04 D5 approved | A1 uses the shared outbox | After CW-MOB-04 D5.2 |

### D1 — Savings pots for large periodic bills

- **Files:** `types/budget.ts` (`RecurringExpenseFrequency`), `stores/recurringExpensesStore`, `utils/recurringHelpers`, new migration if a `termly` value or pot link is stored.
- **Tasks:**
  - [ ] **D1.1** Fixtures: termly school fees, annual rent, two-year rent advance; monthly set-aside per pot.
  - [ ] **D1.2** Depends on D1.1. Add `termly` cadence with backward-compatible reads for old clients.
  - [ ] **D1.3** Depends on D1.2 and CW-MOB-09 D2. Paying the bill draws down the linked pot instead of hitting the cycle budget.
- **Acceptance:** old clients still read existing recurring rows; set-aside amounts match fixtures; payment reduces the pot once.

### D2 — Batch drafts through the shared outbox

- **Tasks:**
  - [ ] **D2.1** Implement A1's stable draft IDs as outbox mutation UUIDs; retry only failed rows.
- **Acceptance:** A1's acceptance criteria pass with no batch-specific queue code.


## Verification evidence (2026-11-29)

- Focused Jest passed: 4 suites / 24 tests (`budgetStore.batch`, `budgetStore.read-failure`, `budgetStore.logout-race`, `offlineOutboxStorage`).
- B1/C1 focused Jest passed: 2 suites / 9 tests (`expenseHistory`, `cursorPagination`); covers search filters, CSV escaping/formula neutralization, export metadata/share call/failure, and bounded cursor pagination.
- `npx tsc --noEmit` passed in `cediwise-mobile-app`.
- Targeted ESLint passed for the changed files. `react-hooks/preserve-manual-memoization` was disabled for `hooks/useBudget.ts` and `app/recurring-expenses.tsx` because the normal rule reports existing React Compiler/manual-dependency errors there; suppressed runs report existing warnings and no errors.
- `git diff --check` reports two trailing-whitespace lines in the already-modified `app/expenses.tsx`; they were preserved with the unrelated working-tree edits.
- No simulator/share-sheet interaction, network interruption/reconnect, authenticated server conflict, large-history UI pass, or end-to-end test was run. A1 received an independent review; B1/C1 did not.

## Verification evidence (2026-12-03)

iOS 26 simulator (iPhone 17 Pro), debug build, local Docker Supabase only. Screenshots: `docs/audits/evidence/expense-2026-12-03/`.

- Automated: 15 Jest suites / 122 tests, `npx tsc --noEmit`, and `budget_history_api.test.sql` 191/191 passed.
- A1: an added batch draft survived app termination (the amount still being typed, not yet added, did not). Two expenses saved with the API gateway stopped were queued, survived an app restart, and reached the database exactly once each.
- B1: adding a monthly recurring item created one `recurring_expenses` row and no `budget_transactions` row; the screen labels it as planned.
- C1: category filter, export confirmation, share sheet and the CSV contents were checked. The temporary file remains until its expiry, as designed.
- Fixed: at an accessibility text size the primary button clipped its label (`PrimaryButton` now sizes to content; export label shortened to "Export CSV").
- **Fixed finding:** offline Expenses lost synced rows and category chips. Cause: the automatic reconnect retry looped when the device had network but the server failed, resetting the saved history each time. It now retries only after an offline-to-online change; all 7 cached rows showed with the server stopped (`docs/audits/evidence/expense-offline-2026-12-03/`).
- **Fixed finding:** after launching with the server stopped, "Tap to retry" never recovered. Cause: the Supabase client does not persist sessions and restored one only at launch and on foreground. History loading now restores a missing session, and so does a network reconnect. Retry recovered on the iOS simulator without a restart. The reconnect path (real airplane mode) and Android are untested.
- Not done: Android, physical device, screen reader, account switch and server conflict in the UI, large-history UI pass, completing a share to another app, independent review of B1/C1. Checklist boxes are unchanged for these reasons.

## Native controls and keyboard (2026-12-03)

- iOS add menu is the SwiftUI menu; Android keeps the previous dropdown.
- Month filter: SwiftUI wheels on iOS, Compose dropdowns on Android; months without expenses disable Done.
- Recurring end date uses the shared native date picker. Verified on iOS and Android (local test account given a trial); on Android the dialog body now scrolls so Add stays reachable, and a saved item stored its end date.
- The expense list resizes above the keyboard; the export button is hidden while it is open. Scrolling to the last row was checked on iOS only.
- Screenshots: `docs/audits/evidence/expense-ui-2026-12-03/`.

## In-app tests (2026-12-03, iOS simulator, local Docker)

Screenshots: `docs/audits/evidence/expense-tests-2026-12-03/`.

- Partial server failure (temporary rejecting trigger, since removed): one of two saved; the other stayed queued, then synced once after relaunch. **Open:** the unsynced row looks the same as a saved one; only the month total and disabled export hint at it.
- Double tap on Save: one row per expense.
- Same expense changed elsewhere (direct database update) while the edit sheet was open: **the app's save overwrote it with no warning.** `budget_transactions` has no version or `updated_at` column. This fails A1's server-conflict expectation for online edits; a fix needs a migration and an owner decision.
- Account switch: a batch draft left on one account (app killed with the sheet open) did not appear on another. Return to the first account was not checked.
- Large history (1,053 rows): current-month count matched the database (70) and export reported 1,053. Scrolling to the oldest row and sharing that CSV were not done.

### Follow-up (2026-12-03)

- Added "Not synced yet" (waiting or no connection) and "Sync failed" (server rejected) markers. Both were seen on the iOS simulator and cleared after sync, with one database row each. The earlier "row looks saved" finding is closed on iOS; Android not checked.
- Large history: oldest month showed 83 rows matching the database and scrolled to the oldest row; the 1,053-row CSV matched the database count and sum and was saved to Files. Continuous scrolling across all months was not done.
- First account's batch draft was gone after sign-out and sign-in: sign-out clears all app storage.
- **Needs Validation (from code, not run):** that sign-out clearing includes the outbox, so unsynced expenses would be lost without a warning.
- Versioned expense updates with "Keep theirs / Use mine" were later approved; see "Edit conflicts" below.

### Sign-out data loss (2026-12-03)

- **Reproduced on iOS (local Docker):** an expense queued offline was deleted by sign-out with no warning and never reached the server.
- **Added:** the logout dialog now counts unsynced budget/SME queue entries and expense drafts and offers "Sign out and delete" or "Stay signed in". Verified: warning shown with one queued expense, staying kept it and it synced, a synced account got the normal dialog. Screenshots: `docs/audits/evidence/expense-signout-2026-12-03/`.
- **Fixed (2026-12-03):** forced sign-out now keeps that account's queued budget/SME changes and expense drafts for its next sign-in; the user's own sign-out and account deletion still delete them. Verified on iOS with local sessions revoked: one queued expense survived and synced once after the same user signed in. The different-user case is covered by unit tests only. Full Jest: 179 suites / 1631 tests passed before this note.
- **Observation:** right after the forced sign-out, a deep link to Expenses showed "No budget cycle set" rather than the sign-in screen until the app was relaunched.
- **Still open (from code, not run):** SME drafts and the learning-progress queue are not counted. Android not checked.

### Edit conflicts (2026-12-03, local only)

- Migration `20261203120000_budget_transaction_version_conflict.sql` adds `budget_transactions.version`, returns it in history, and refuses an edit whose `expected_version` is stale (`outcome = conflict`). **Applied to local Docker only**, directly with `psql` and recorded in the local migration table; a full `db reset` was not run.
- The app sends `expected_version` only for rows that came back with a version, so a new build against an old server behaves as before. Old builds are unaffected by the migration.
- A refused edit (including later queued edits of that expense) is set aside; Expenses asks "Keep theirs" or "Use mine". Sign-out counts it as unsynced; forced sign-out keeps it.
- Verified: pgTAP `budget_edit_conflict` (11) and `budget_history_api` (191), Jest 180 suites, and both choices on the iOS simulator.
- Limits: deletes are not version-checked; any server update to a row (including a category deletion clearing it) bumps the version and can cause a prompt; the prompt appears only on Expenses and shows amount, category and note, not date or bucket. Offline conflict and Android not checked on device.

### Recurring edge cases (2026-12-03, local only)

- Fixed: an end date before the start date was accepted although the database refuses it; the picker, form and store now reject it.
- Fixed: ended items disappeared from the screen, and paused items could not be edited or deleted. "Not counted now" lists paused, ended and upcoming items.
- Fixed: cash-flow projection counted active rows past their end date.
- Verified: Jest 181 suites / 1636 tests, TypeScript, and the list and picker lower bound on the iOS simulator. Saving an edit on device, Android and the cash-flow screen were not checked.
- Fixed: a reload replaced local recurring rows without unsynced changes. Queued adds, edits and deletes are now replayed over the server rows.
- Fixed: the automatic expiry shut-off could override a queued end-date extension. It now runs after the replay and only writes if the server end date is still past.
- Verified: failing tests first, then Jest 182 suites / 1639 tests, TypeScript; on the iOS simulator with updates blocked by a temporary local trigger, an unsynced pause survived relaunch, and an end-date removal synced with the item still active.
- Open (from code reading, not reproduced): a recurring row already queued with a bad date range stays failed; recurring edits have no version check.

### Android and accessibility checks (2026-12-03, local only)

- Checked on the Pixel 9 emulator (debug build): expense list, add and edit forms, recurring list and form, edit-conflict prompt ("Keep theirs"), at normal and 1.5x text size.
- Fixed: expense edit/delete buttons had no screen-reader label; selected chips, toggle and text fields were not announced correctly; recurring actions did not name the item.
- Fixed: Android dialogs stayed centred behind the keyboard, hiding the field being typed in (shared `AppDialog`).
- Open: with the keyboard open, Save/Update is off screen and the form does not scroll to it; close the keyboard first. "Recurring Expenses" header truncates at 1.5x. The list behind the conflict prompt is briefly empty while history refreshes. Edit/delete targets are 36dp plus hit slop.
- Not checked: TalkBack by ear (labels were read from the view tree), physical device, 2x text, "Use mine" on Android, other dialogs affected by the keyboard change, iOS after the label changes.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- Review the final diff separately for repository standards and plan fidelity. See E15 in the acceptance matrix and the execution log for findings and disposition.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.

## Phase E acceptance matrix (2026-12-05)

The [execution ledger](CODEX_LOG.md#ledger) contains the individual evidence paths and dates. Passes below are scoped to the platform and behavior listed. Unsupported recurring features follow the approved plan-only scope.

| Case | Status | Platform and evidence |
| --- | --- | --- |
| Baseline across every affected screen | Blocked | iOS and Android. Some keyboard, error and account-isolation checks ran. Full state, restart and accessibility coverage remains incomplete. |
| A/B regression pass | Partial | iOS and local database. Single edit/delete, search and filtered export have evidence. The complete three-row interrupted batch/retry, process-kill recovery and Budget-to-list reconciliation were not verified together. |
| A1 partial batch, offline retry, restart, duplicate submit and account isolation | Partial | Jest and iOS/local DB. Store/outbox recovery, a two-row batch, E4c and E7 have evidence. The real submit path still has the draft snapshot race in E15; full interruption and account-return journeys remain open. |
| B1 monthly, weekly and annual equivalents | Partial | Helper tests cover cadence math. Device evidence verifies selected cadences, with bi-weekly and quarterly in E10a. Full device cadence matrix remains open. |
| E1a Offline edit/delete with a server change | Passed | iOS and local DB. Both conflict choices, relaunch and single delete verified. |
| E1b Offline edit/delete without a server change | Passed | iOS and local DB. Both changes applied; the row stayed absent after relaunch. |
| E2a Failed Use mine and retry | Passed | iOS and local DB. Error visible and conflict retained, then retry applied once. |
| E2b Failed Delete anyway and retry | Passed | iOS and local DB. Error visible and row retained, then retry deleted it. |
| E3 Edit note at cursor | Passed | iOS. Existing note retained while inserting text. |
| E4a SME-only draft sign-out warning | Passed | iOS. Draft count shown and Stay signed in preserved it. |
| E4b Offline lesson completion at sign-out | Passed | iOS. Warning shown and queued work preserved after choosing Stay signed in. |
| E4c Forced sign-out and another account | Passed | iOS and local DB. Prior account's queue and marker expense were isolated in the recorded run. |
| E5 Recurring date range and offline conflicts | Partial | iOS/local DB exercise passed. E15 found a separate stale form version path during refresh. |
| E6 Conflict and keyboard layout recovery | Passed | iOS and local DB. List height and visible export control recovered. Android parity is tracked in E13. |
| E7 Prior-cycle draft category and single save | Passed | iOS and local DB. Original label, cycle and category verified for a persisted draft. |
| E8 Recurring add/edit keyboard and Save | Passed | iOS. Save was reachable in both forms. Android full traversal is tracked in E13. |
| E9 Combined filters and totals | Passed | iOS and local DB. December + Needs + Groceries + search matched 1 expense / ₵0.04. |
| E10a Bi-weekly and quarterly equivalents | Passed | iOS and local DB. ₵260.00 and ₵100.00 displayed with two decimals. |
| E10b Due-day shifts for short months and leap years | Outside approved scope | Plan-only model has no due-day or occurrence workflow. |
| E10c Skipped occurrence and manual duplicate | Passed for manual payment | iOS and local DB. One transaction and one separate plan. Occurrence skipping is outside approved scope. |
| E10d Active totals, pause/resume and date boundaries | Partial | iOS and local DB in the tested zone. E15 found a UTC/local-day mismatch during refresh. |
| E11a Month boundary and UTC CSV | Partial | Accra iOS and deterministic time-zone test. Nonzero-offset device and CSV proof remains open. |
| E11b CSV escaping and text preservation | Passed | iOS Files. Export parsed with formula prefixes neutralized and embedded text preserved. |
| E11c Save to Files, expiry and redaction | Partial | iOS Files copy and redaction verified. Expiry was tested deterministically; full device expiry interval was not observed. |
| E11d Continuous scroll and exact full-history export | Partial | iOS Files and local DB agreed on 1,268 rows / ₵446.47. Continuous scroll to the oldest row remains unverified. |
| E11e Export with an unsynced expense | Partial | Jest/source covers starting export with pending changes. E15 found missing rechecks after preparation. Offline device evidence is open. |
| E12a Offline add/edit/delete, reconnect without relaunch | Not run | Full iOS sequence and local DB reconciliation are open. |
| E12b Airplane mode, network loss and flapping | Blocked | iOS simulator controls did not provide the required network transitions. |
| E12c Cold start while the server hangs | Partial | Local startup tests and prior iOS launch evidence. The current build's timed hung-server launch and mandatory-update UI are open. |
| E12d Account A → B → A with queued drafts | Partial | iOS Phase A isolation evidence. Full return-to-A preservation remains open. |
| E13 Android parity | Partial | Pixel 9 evidence includes keyboard, recurring decimals and filtered export preview. Sync indicator, failed-save retry, offline conflicts, old-cycle draft, full recurring traversal and saved CSV contents remain open. |
| E14 Screen readers and 2x text | Blocked | Both platforms. Prior view-tree labels and partial large-text evidence do not cover the full dialog pass. |
| E15 Independent standards and spec reviews | Done | Two read-only reviews and source verification. [Findings and dispositions](CODEX_LOG.md#e15-independent-standards-and-spec-reviews--done-2026-12-05). |
| E16 Local database tests and owner isolation | Passed | [Edit conflict](../../../supabase/tests/budget_edit_conflict.test.sql) 20/20 and [history API](../../../supabase/tests/budget_history_api.test.sql) 191/191. Cross-account read, edit and delete were refused. |
| E17 Status and evidence for each case | Done | This matrix and the [execution ledger](CODEX_LOG.md#ledger). |
| E18a | Passed (iOS) | Free synthetic account opened the paid-feature sheet. No preview or share sheet appeared; source confirms the free branch returns before loading export rows. Android and request-level instrumentation remain unverified. [Latest run](CODEX_LOG.md#phase-f-simulator-follow-up--2026-12-05). |
| E18b | Passed (iOS) | Active trial, Budget, SME and unexpired grace each reached the 1,268-row export preview; trial and Budget also proceeded through the share action without selecting a destination. Android not attempted. [Latest run](CODEX_LOG.md#phase-f-e18-continuation--2026-12-05). |
| E18c | Passed (iOS + Jest) | Expired-trial UI showed the paid-feature gate; focused tier tests confirm expired grace and pending payment deny export. Android not attempted. [Latest run](CODEX_LOG.md#phase-f-e18-continuation--2026-12-05). |
| E18d | Passed (iOS + Jest) | Downgrading the local synthetic account while preview was open cleared it after refresh; no share followed. Four focused tests cover preview invalidation states. Android not attempted. [Latest run](CODEX_LOG.md#phase-f-e18-continuation--2026-12-05). |
| E18e | Partial (iOS + Jest) | Online cold start reached Home; focused tests cover unresolved tier loading and valid/expired/downgraded paid-tier cache. Offline cold start was skipped at the owner's direction; Expenses unresolved loading was not observed. Android not attempted. [Latest run](CODEX_LOG.md#phase-f-e18-continuation--2026-12-05). |
| E19a | Not run | Expense and recurring state transitions and input responsiveness. Phase G. |
| E19b | Not run | Reduce Motion and action availability. Phase G. |
| E19c | Not run | Pixel 9 list smoothness while filtering and syncing. Phase G. |
| E20a | Partial | iOS simulator: synthetic add saved and displayed synchronized; an edit surfaced a revision conflict before eventually appearing updated; delete removed the row from the UI but remained pending sync, so export correctly stayed blocked. Server state and successful export remain unverified. Android not attempted. [Run log](CODEX_LOG.md#phase-h-e20-2026-12-05). |
| E20b | Blocked | iOS simulator input did not reliably control the Dynamic Type slider; app screens at 2× and VoiceOver traversal were not verified. Slider may remain at its maximum setting and needs restoration before further device work. Android not attempted. [Run log](CODEX_LOG.md#phase-h-e20-2026-12-05). |

Ranked and unranked follow-on scenarios R1–R17 and U1–U4 have individual statuses in the [execution ledger](CODEX_LOG.md#ledger). They require separate authorization under the handoff.

## Independent review (2026-12-03, local only)

A separate read-only review agent compared the expense work with `528d9d5e`. Five findings were confirmed by source reading and fixed:

1. Batch save now uses the draft ID as the expense and intent ID, skips drafts already saved, and awaits draft removal. Until this fix, the "stable IDs" claim for batch drafts above did not hold on the real submit path.
2. Queued recurring changes now replay oldest first on reload.
3. Batch drafts keep the cycle they were written in.
4. "Use mine" removes the saved conflict only after the replacement write.
5. The single add/edit sheet stays open and shows the error when saving fails.

Checks: `tsc` passed; Jest 183 suites / 1641 tests passed; `budget_edit_conflict.test.sql` 11 tests passed. On the iOS simulator against local Supabase, a two-item batch created exactly two rows and a category edit saved (version 2). Evidence: `docs/audits/evidence/expense-review-2026-12-03/`.

**Not verified:** no unit test drives `submitBatchTransactions` itself; the interrupted-batch retry, failed "Use mine" and failed single save were not reproduced on a device; Android was not rechecked.

**Needs external verification:** transaction and category writes depend on `apply_budget_mutation` (`20261128180000`) as well as `20261203120000`. Confirm both are applied to the target database before releasing a build with these changes.

**Review coverage gaps:** expense history/export/cache, budget hydration, shared dialog/field/chip components, and the category select and add-menu components were not reviewed; cash-flow math, RLS and other transaction RPCs were only skimmed.

## Failure paths on iOS (2026-12-03, simulator, local Docker only)

- **Interrupted batch save (pass):** with the local API gateway paused, a two-item save was killed mid-request. The first item showed "Saved on this device · retry to finish". After reconnecting it had synced once, and retrying created the second item once (17 rows, ₵213; no duplicates).
- **Unsynced recurring changes (pass):** with a temporary local trigger rejecting writes, Netflix was paused then resumed; after relaunch it showed active (last change wins). The trigger was then removed and the queued changes synced.
- **Budget pull hint:** it overlapped the overview card on the iOS native header; it is now a row in the scroll content on both platforms.
- **Stuck "Loading..." (fixed):** startup waited on server calls with no limit. After 8 seconds a saved sign-in now opens the app, and a late server answer no longer navigates. Verified on iOS with the gateway paused; an earlier Android run also opened. The 8-second timing itself was not measured.
- **Budget syncing indicators (fixed, iOS verified):** the header indicators and the overlapping status banner were removed, and paid features use the cached tier while the server hangs. With the gateway paused, one "Syncing..." pill shows above the pending-sync card with no overlap; after reconnecting no pill remains (`8-ios-final-frozen.png`, `9-ios-final-reconnected.png`).
- **Android not verified for the final pill change:** the emulator's Android framework was killed by its own watchdog while the host was out of memory (about 8.7 of 9.2 GB swap used), so CediWise kept dropping to the home screen. The app was uninstalled and reinstalled from the existing debug APK; sign-in was not completed.
Evidence: `docs/audits/evidence/expense-failures-2026-12-03/`.

## Save failures, new cycle and keyboard (2026-12-03, iOS simulator, local Docker only)

- **Failed single save (pass):** with a temporary fault injected into the device write (since removed), the sheet stayed open with an error, the entry was kept as a draft, and retrying created one expense.
- **Failed "Use mine" (pass):** the failed attempt left the server row and the conflict in place; the second attempt saved. No error message was seen on screen after the failed attempt; not investigated.
- **Draft saved after a new cycle (pass):** a draft written before a newer cycle existed saved into its original cycle with its category. While the newer cycle was active the draft was labelled "Uncategorised" in the list.
- **Keyboard, add sheet:** Save stays above the keyboard; the draft list is reachable by scrolling. The earlier "list collapses" finding was it being scrolled out of view.
- **Keyboard, edit sheet (fixed):** Update was hidden behind the keyboard until scrolled. It now scrolls into view for the amount and note fields.
- **Keyboard, search:** works open and closed.
- **Open finding:** once, after an edit-conflict flow, the Expenses list stayed shrunk with empty space under Export CSV. Not reproduced by opening and closing the keyboard afterwards.
- **Not checked:** Android.

Evidence: `docs/audits/evidence/expense-keyboard-2026-12-03/`.

## Offline conflict and delete (2026-12-03, iOS simulator, local Docker only)

"Offline" means the local API gateway was stopped; the simulator's network stayed up.

- **Offline edit conflict (pass):** an edit queued as "Not synced yet"; the server row was changed meanwhile. After reconnect and relaunch the server kept its value and Expenses asked "Keep theirs / Use mine"; "Use mine" saved it.
- **Online delete (pass):** confirmation shown, row removed from the server, total updated.
- **Offline delete (pass):** the expense left the list while offline and was removed from the server after reconnect and relaunch.
- **Offline delete of an expense changed elsewhere (confirmed gap):** the newer server change (amount 12 to 13) was deleted with no warning. Deletes are not version-checked. Needs an owner decision.
- **Observation:** a queued delete has no "Not synced yet" marker, since the row is hidden.
- **Not checked:** Android, a real network loss, automatic sync without a relaunch.

Evidence: `docs/audits/evidence/expense-offline-conflict-delete-2026-12-03/`.

## Delete conflicts (2026-12-03, local only)

Closes the delete gap above. Owner approved the fix with a local migration.

- Migration `20261203130000_budget_transaction_delete_conflict.sql` refuses a delete whose `expected_version` is stale (`outcome = conflict`). **Applied to local Docker only.** Clients that send no version delete as before.
- The app sends the version the user saw. A refused delete asks "Delete anyway" or "Keep it". A delete queued behind a refused edit of the same expense is set aside instead of sent.
- **Release order:** apply `20261203120000` and `20261203130000` together before shipping this build. A server with only the first one rejects a versioned delete.
- Verified: pgTAP `budget_edit_conflict` (17) and `budget_history_api` (191), Jest 183 suites / 1645 tests, TypeScript. On the iOS simulator: refused online delete then "Keep it" (server kept ₵14); refused offline delete then "Delete anyway" (row removed).
- **Not checked:** Android, edit-then-delete of one expense offline on a device (unit test only), production.

Evidence: `docs/audits/evidence/expense-delete-conflict-2026-12-03/`.

## Recurring edit and filtered export (2026-12-03, iOS simulator, local Docker only)

- **Recurring edit (pass):** saving a weekly ₵20 item and an annual ₵1,200 item updated the server and showed ₵86.67 and ₵100.00 a month.
- **Fixed:** the item card showed the weekly monthly-equivalent with three decimals (₵86.667).
- **Open:** on the recurring form the keyboard hides Save (and the lower fields) until "Done" is tapped.
- **Filtered export (pass):** a Groceries export held 11 rows summing to ₵138, matching the database, with the filter in its header. A note with a leading `=`, quotes and a comma was neutralised and quoted correctly. The share sheet opened; sharing to another app was not completed.
- **Observation:** with a category filter, the month header says "full month total unavailable" although all matching rows are loaded.
- **Not tested:** cash-flow screen (disabled by `SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED = false`), bi-weekly and quarterly in the app, Android.

Evidence: `docs/audits/evidence/expense-recurring-export-2026-12-03/`.

## E5 — Recurring update versioning (2026-12-03, local only)

- Migration `20261203211324_recurring_expense_version_conflict.sql` adds a server-owned recurring row version and extends the existing `budget_mutation_receipts` / `apply_budget_mutation` contract for recurring updates only. The migration was applied to the local stack at `127.0.0.1:54322`; no remote database was changed.
- New writes include `expected_version` and a stable receipt intent. On a conflict, queued edits are folded into a saved choice; retry reuses its queued mutation and intent. Choosing the latest version reconciles any in-flight receipt, removes the queued retry, and only clears the saved choice after a successful refresh. Auto-expiry writes compare the server version and skip pending recurring updates.
- Legacy queued updates lack their original server version. Before sending one, the client reads the current owner-scoped version, persists that version and a stable intent to the existing queue item, then sends it through the receipt RPC. This preserves its pending field values and prevents it from being stranded. **Limitation:** the pre-upgrade edit cannot detect server changes made before this migration baseline was read; conflict checks apply to changes after the baseline. Sequential legacy updates are rebased one at a time.
- Recurring deletes remain last-write-wins and are not covered by the version conflict flow.
- **Release gate:** apply `20261203211324` before releasing a client that sends recurring versioned updates. Keep the additive version column, trigger, and RPC behavior during client rollback; do not drop them while version-aware clients may remain active. Roll back client behavior by shipping a compatible client correction, not by deleting schema or user data.
- **Handoff omission:** `CODEX_HANDOFF.md` did not describe this migration, the receipt-backed recurring update contract, the client rollout order, or this compatibility limitation. It was left unchanged as an instruction file; carry this release gate into deployment notes.
- Local validation: pgTAP `recurring_expense_version_conflict.test.sql` passed 12 assertions; focused E5 Jest passed 3 suites / 50 tests; the integrated recurring and expense-history focused run passed 4 suites / 58 tests; `npx tsc --noEmit` passed; full Jest passed 186 suites / 1,672 tests. Device, hosted database, and production behavior remain unverified.
