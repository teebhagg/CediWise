# Debt management: implementation plan

**Feature ID:** CW-MOB-08
**Last reviewed:** 2026-12-07
**Status:** A1, A2, B1 and D1 source changes are implemented. Current local evidence: 19 focused mobile tests pass, mobile TypeScript passes, repayment-ledger pgTAP passes 22 assertions, and loan-term pgTAP passes 18 assertions after the migration backfilled four local rows. Interactive device/E2E/accessibility review and linked-project/release validation remain open. C1 remains deferred as previously directed and gated on a separately approved, supported comparable-cost model.
**Completion boundary:** A1/A2/B1/D1 implementation is present locally; unchecked `.4` items are validation and release gates. C1 strategy calculations are deferred implementation, not complete.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

**Section 6 rank 6 recheck (2026-12-05):** Current source confirms principal-only estimates and an atomic, ownership-scoped repayment RPC. Existing SQL assertions cover partial failure rollback and idempotency; not rerun. Expo/device validation remains open, and interest-aware strategy work remains gated on the documented loan convention decisions.

**Section 6 rank 6 follow-up (2026-12-07):** Fixed debt RPC dispatch, terminal linked-ledger rollback, same-debt queue ordering, pesewa normalization, duplicate submissions, aggregate invalidation, and refresh races. Terminal refusal now replays remaining same-debt intents from the server balance; confirmed duplicate voids retain their voided payment and zero expense; acknowledged background payments must reconcile and persist the authoritative ledger before queue removal. Five focused mobile suites passed (89 tests), mobile TypeScript passed, and local rollback-wrapped debt pgTAP passed 22 assertions. The booted iPhone 17 Pro simulator's backend target remains unconfirmed, so payment/retry/void E2E remains open; no hosted write, migration, or deployment occurred.

## Purpose and current implementation

**Current behavior:** Debt calculations, useDebts, debtStore, repayment history, shared outbox and debt/budget linkage. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. A1/A2/B1 and D1 pass focused local mobile/database checks; D1's migration is applied only to the local database. Device and linked-project behavior are not established.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- CW-MOB-04 D5 shared outbox is present in current source and is used for the debt-payment RPC mutation.
- D1 captures loan type and contract terms without inferring rate conventions; interest-aware projections and C1 ranking remain blocked until a separate calculation design is approved and supported by comparable inputs.

**Open decisions that block the affected work package:**
- **Resolved for A1:** use a balance tracker with a clearly labelled principal-only estimate until lender conventions are verified.
- **Preserved existing behavior:** recording a debt payment also creates a linked Needs budget transaction; the RPC enforces that link atomically.
- **Resolved for D1 data capture:** loan types, quoted total, term, installment frequency/amount, rate period, next due date, and prepayment treatment are captured as user-entered terms. Annual/ambiguous rates are not converted.
- **Still open for C1:** formula conventions, compounding and fees, payment timing details needed by the calculation model, comparable strategy ranking, and advice copy.

## Data, compatibility, synchronization and offline

Preserve debt IDs. `debt_payments` backfills legacy history from linked budget transactions without inventing balance snapshots. New payment and void operations use stable client IDs, one outbox mutation, and one database transaction. Local pending entries are visible until sync; linked transaction IDs remain stable. The migration is local-tested but has not been deployed.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Make payoff estimate account for interest or label it principal-only

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** Verified hooks/useDebts.ts estimates months using ceiling(remainingAmount / monthlyPayment) and ignores stored interestRate; aggregate estimate also divides principal by total payment. Source path: `cediwise-mobile-app/hooks/useDebts.ts`.
- **Intended behavior:** Confirm APR/period/compounding conventions; implement amortization with payment timing and disclose assumptions, or clearly rename current output as principal-only.
- **Expected user outcome:** Prevents users interpreting a principal-only approximation as an interest-aware payoff date.
- **Dependencies:** Debt model, UI copy and Ghanaian lender conventions.
- **Risks:** Incomplete APR/fees data can create false precision; reject impossible payments below accrued interest or show no payoff date.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/hooks/useDebts.ts
  - Data/API contract: Debt model, UI copy and Ghanaian lender conventions.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Confirm APR/period/compounding conventions; implement amortization with payment timing and disclose assumptions, or clearly rename current output as principal-only.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve debt IDs/balances. If repayment events become canonical, forward-migrate existing history with legacy provenance; make retries idempotent and keep linked transaction IDs stable. Offline payments remain visibly pending until reconciled.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and test behavior.** Verified by `utils/__tests__/debtPayoff.test.ts`.
  - [x] **A1.2 Implement one vertical slice at a time.** Debt card and aggregate labels disclose principal-only estimates; month-end dates are clamped.
  - [x] **A1.3 Preserve data and recovery semantics.** No schema change; existing debt IDs and entered rates remain readable.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
  - Evidence 2026-12-10 (iOS simulator, local stack, `docs/audits/evidence/2026-12-10-debt-a14-offline-payment/NOTES.md`): a payment recorded with the API down was saved locally, queued once, and synced exactly once when the API returned (server rows 800→700 and 700→600). Jest debt suites pass (6 suites, 36 tests). Offline void also synced once (server 1 active + 1 voided, remaining 700; pending badge shown). DB suite debt_payment_ledger 22/22 passes. Offline edit also synced once (installment ₵100→₵120). Lost-response retry is covered by a unit test with the same client id, plus the server replay test. Add-debt flow verified on device (one server row). Sync-boundary tests added for offline and success. A refused-payment sync test is still open. VoiceOver/accessibility review is on hold at the owner's request.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Principal-only date fixtures, missing/zero payment, month-end boundaries, and valid final partial payment horizon. Interest/fee behavior is explicitly outside this implementation.
- **Implementation evidence (2026-11-28):** `calculatePrincipalOnlyPayoffDate` has deterministic finite-input checks and month-end clamping. Rate values are labelled as entered, not APR.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Resolve APR, compounding and payment timing first. Never apply what-if strategies or rewrite balances without explicit user confirmation.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### A2 — Reconcile debt balance and linked budget expense atomically

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** app/debt-dashboard.tsx records the debt payment, then separately creates a budget transaction; no cross-domain rollback/atomic server operation is visible. Source path: `cediwise-mobile-app/hooks/useDebts.ts`.
- **Intended behavior:** Introduce one idempotent repayment record as the source of truth and derive/update balance plus linked budget entry from that event; expose partial failure recovery if atomicity is unavailable.
- **Expected user outcome:** Prevents balance and budget history disagreeing after network loss or queue failure.
- **Dependencies:** debts schema, budget_transactions.debt_id, queue ownership, RLS and migrations.
- **Risks:** Migration must reconcile existing payments/expenses and avoid duplicate ledger entries.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/debt-dashboard.tsx
  - File: cediwise-mobile-app/hooks/useDebts.ts
  - Data/API contract: debts schema, budget_transactions.debt_id, queue ownership, RLS and migrations.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Injected failure between debt and ledger writes leaves one recoverable repayment and no orphan/double expense after retry.
- **Architecture decision:**
  - Preferred approach: Introduce one idempotent repayment record as the source of truth and derive/update balance plus linked budget entry from that event; expose partial failure recovery if atomicity is unavailable.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve debt IDs/balances. If repayment events become canonical, forward-migrate existing history with legacy provenance; make retries idempotent and keep linked transaction IDs stable. Offline payments remain visibly pending until reconciled.
- **Dependency-ordered task checklist:**
  - [x] **A2.1 Define the seam and write the failing behavior test first.** RPC contract and focused store/sync tests are present.
  - [x] **A2.2 Implement one vertical slice at a time.** One queue item invokes `record_debt_payment`; it atomically writes event, balance, and budget row.
  - [x] **A2.3 Preserve data and recovery semantics.** Migration adds owner-scoped history, legacy backfill, retry idempotency, and an old-queue compatibility path. Local pending entries remain visible.
  - [ ] **A2.4 Complete integration, E2E and review.** Depends on: A2.2 and A2.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Inject failure between writes, retry same payment ID, cross-device refresh, undo/delete and RLS ownership integration cases.
- **Implementation evidence (2026-11-28):** `supabase/tests/debt_payment_ledger.test.sql` passes locally for atomic commit/rollback, duplicate replay, account ownership, and legacy writes. Focused mobile tests cover one outbox mutation and pending state. Device and cross-device behavior remain open.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Resolve APR, compounding and payment timing first. Never apply what-if strategies or rewrite balances without explicit user confirmation.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Show debt history and payoff assumptions alongside totals

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** Dashboard supports add/edit/delete/record payment and aggregate estimates; current state does not establish a complete payment timeline or explain the estimate's assumptions. Relevant source: `cediwise-mobile-app/hooks/useDebts.ts`.
- **Intended behavior:** Add dated payment ledger, original balance and rate assumptions; make correction/void distinct from delete.
- **Expected user outcome:** Makes it easier to audit balance changes and trust the remaining amount.
- **Dependencies:** Repayment event model and budget transaction linkage.
- **Risks:** Duplicated balance sources can drift if history is not canonical.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/hooks/useDebts.ts
  - Data/API contract: Repayment event model and budget transaction linkage.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add dated payment ledger, original balance and rate assumptions; make correction/void distinct from delete.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve debt IDs/balances. If repayment events become canonical, forward-migrate existing history with legacy provenance; make retries idempotent and keep linked transaction IDs stable. Offline payments remain visibly pending until reconciled.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define the seam and write the failing behavior test first.** Store tests cover payment history and void behavior; local pgTAP covers the ledger contract.
  - [x] **B1.2 Implement one vertical slice at a time.** History, balance/rate snapshots, pending/void states, and the void action are implemented.
  - [x] **B1.3 Preserve data and recovery semantics.** Migration backfills legacy history without inventing balance snapshots; legacy entries cannot be voided. Retry and void paths are idempotent.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Replay all payment events to reproduce balance; test edits, reversals, debt closure and cross-device reconciliation.
- **Implementation evidence (2026-11-28):** New entries retain amount, date, before/after balance, and entered-rate snapshot. History is expandable and includes pending/voided states. App-created payments can be voided atomically; legacy entries without known balance effects cannot. Local pgTAP covers void and idempotent replay. Device and cross-device behavior remain open.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Resolve APR, compounding and payment timing first. Never apply what-if strategies or rewrite balances without explicit user confirmation.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Compare debt payoff strategies with user-controlled extra payments

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** FRD design source proposes a debt interest optimizer, but approval/currentness is not verified; current route offers simple estimate and optional AI chat. Relevant source: `cediwise-mobile-app/hooks/useDebts.ts`.
- **Intended behavior:** Provide snowball/avalanche/target-debt what-if scenarios, never apply changes automatically, and use verified interest conventions.
- **Expected user outcome:** Helps users understand time/interest tradeoffs before changing actual budget allocations.
- **Dependencies:** Reliable rates/minimum payments, budget scenario engine and confirmed product scope.
- **Risks:** Could be interpreted as financial advice; label assumptions and avoid ranking when required rate data is missing.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/hooks/useDebts.ts
  - Data/API contract: Reliable rates/minimum payments, budget scenario engine and confirmed product scope.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Provide snowball/avalanche/target-debt what-if scenarios, never apply changes automatically, and use verified interest conventions.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve debt IDs/balances. If repayment events become canonical, forward-migrate existing history with legacy provenance; make retries idempotent and keep linked transaction IDs stable. Offline payments remain visibly pending until reconciled.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Compare against independently calculated amortization fixtures and verify unchanged active budgets unless user confirms.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Resolve APR, compounding and payment timing first. Never apply what-if strategies or rewrite balances without explicit user confirmation.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (D1 approved 2026-11-28)

**Status:** D1's data-capture design is approved and implemented in source. C1's calculation work remains gated. D2 was implemented with A2. Source: the D-series alternatives reviewed on 2026-11-25 and the D1 design spec dated 2026-11-28.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 loan terms | Owner approved explicit types and safe capture of unverified terms | Adds metadata and forms; does not change principal-only calculations | Source and local migration/store checks pass; device and linked-project validation pending |
| D2 single repayment RPC | A2 implementation authorized by the user; D5 shared outbox exists in source | Implemented inside A2; local validation passed | Done in source; deployment pending |

### D1 — Loan types and total-to-repay

- **Files:** `components/AddDebtModal.tsx`, `app/debt-dashboard.tsx`, `hooks/useDebts.ts`, `stores/debtStore.ts`, `types/budget.ts`, additive migration `20261128190000_debt_loan_terms.sql`.
- **Tasks:**
  - [x] **D1.1** Define loan-type and contract-term metadata; preserve entered rate units and do not infer legacy terms.
  - [x] **D1.2** Add an additive migration with legacy monthly schedule backfill and unspecified loan conventions.
  - [x] **D1.3** Add/edit forms and persistence for type, quote period, total repayable, term, repayment frequency/amount, due date, and prepayment treatment. Non-monthly debts do not receive monthly-only estimates.
  - [ ] **D1.4** Depends on D1.3. C1 strategy ranking only when every debt has a comparable cost.
- **Acceptance:** old debts preserve balance/history and remain labelled principal-only; optional quote terms are not inferred. Interest-aware formulas and ranking are deferred to C1.
- **Verification:** Loan-term migration applied to local Postgres and 18 pgTAP assertions pass. Focused store coverage confirms monthly compatibility and non-monthly mapping; add/edit UI source is type-checked. No interactive simulator/device check or linked-project deployment was performed.

### D2 — One repayment RPC and one outbox mutation

- **Files:** new migration with `record_debt_payment(client_id, …)`, `app/debt-dashboard.tsx`, `hooks/useDebts.ts`.
- **Tasks:**
  - [x] **D2.1** pgTAP verifies one call writes repayment event, balance update and linked budget transaction atomically; repeat call is a no-op; another user cannot write.
  - [x] **D2.2** Client enqueues one outbox mutation per payment.
- **Acceptance:** injected failure leaves neither write; duplicate delivery creates one payment and one expense.
- **Status (2026-11-28):** Implemented in the A2 path. Local pgTAP test validates transaction rollback and duplicate no-op. No linked-project deployment or production evidence.


## Verification evidence (2026-11-28)

- Focused Jest: 5 suites / 19 tests pass (`debtPayoff`, `debtPresentation`, `debtStore.payment`, `debtStore.logout-race`, `budgetSync.batch`).
- Local pgTAP: `supabase/tests/debt_payment_ledger.test.sql` passes 22 assertions; `supabase/tests/debt_loan_terms.test.sql` passes 18 assertions.
- Local database: `20261128190000_debt_loan_terms.sql` applied successfully and backfilled four local debt rows. This was not a full `db reset` and does not establish linked-project state.
- Mobile TypeScript: `npx tsc --noEmit` passes.
- Simulator UI: Release configuration built and installed on iPhone 17 Pro using current source (`SENTRY_DISABLE_AUTO_UPLOAD=true` for the local build). `cediwisemobileapp://debt-dashboard` opens the debt screen; the screenshot shows total debt, monthly installments, and the “Payoff time (principal only)” label. An onboarding coachmark overlays the screen; no add/edit/payment taps or accessibility interaction were performed. The configured Supabase hostname fails DNS resolution (-1003), and the dashboard displays its debt-load error while cached summary values remain visible.
- `git diff --check` passes for the debt implementation and feature documentation paths.
- Interactive add/edit/payment flows, complete user-journey E2E, accessibility, live persistence/sync, linked-project migration, and production behavior were not verified. A1.4/A2.4/B1.4 therefore remain open for these manual/release checks. D1.4 remains deferred with C1 strategy calculations, per the user's decision to skip C for now.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- Before release, review the final diff separately for repository standards and plan/spec fidelity; device, linked-project and production checks are still open.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
