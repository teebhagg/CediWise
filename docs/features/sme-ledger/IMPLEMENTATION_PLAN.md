# SME ledger: implementation plan

**Feature ID:** CW-MOB-10
**Last reviewed:** 2026-12-06
**Status (rechecked 2026-12-02):** C1 correction and audit history are verified locally: audit/mutation pgTAP suites pass 14/35 assertions, ten focused mobile suites pass 63 tests, TypeScript/scoped ESLint pass, and the simulator showed a saved correction with before/after history. C2 single printed-receipt OCR was exercised with a synthetic receipt in the local app; OCR text was reviewed and a transaction saved only after confirmation. C2.3 now supports adding multiple scanned receipts to the persisted review list, editing/removing drafts and confirming through the existing batch-save path; source/type checks pass, while full multi-receipt device E2E and partial-batch retry QA remain open. Quotas (15 pgTAP assertions), raw-text minimization, retry/error behavior and export are locally tested. No remote deployment occurred. Full VoiceOver/Dynamic Type, account-switch and partial-batch checks remain separate QA; specialist accounting and provider terms/privacy reviews are not claimed. D2 imports pasted MoMo messages and explicit-direction statement CSV into editable review drafts; PDF/file import is unsupported. D3 offers export before deletion and clears the SME cache after server deletion; server cascade/device cleanup were not runtime-tested. D1.2/D1.3 remain source-backed estimate logic behind a disabled flag. A1 remains an estimate; supply classification and specialist confirmation remain outside scope. D4 is source/test verified; device account-switch QA remains open.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

**Section 6 rank 7 recheck (2026-12-06):** Per-user sync serialization and account guards are present in source; persisted multi-receipt drafts and partial-save recovery are wired through the existing batch flow. These paths still need device tests. The VAT rate formula agrees with current GRA guidance; the threshold rule remains gated because the current GRA summary conflicts with Act 1177's reproduced text and the estimate uses recorded sales rather than classified taxable supplies. No source code or remote state was changed.

## Purpose and current implementation

**Current behavior:** SME VAT calculator, profile/category/transaction store, queue/sync, CSV export and Supabase ownership/RLS. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers the 4 approved recommendations in IMPROVEMENTS.md and C2 (preparatory progress authorized 2026-11-28; implementation gates remain); unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream verified VAT applicability, user ownership/RLS and SME queue characterization; do not extract queue logic before parity.

**Open decisions that block the affected work package:**
- Which business types, VAT supplies and accounting outputs are explicitly supported?
- Is the SME ledger for bookkeeping estimates, or is tax/compliance reliance expected?
- What does an export need to contain, and which correction/audit guarantees are required?

## Data, compatibility, synchronization and offline

Preserve SME-specific ordering, selected-ID flushes, retry and analytics rules; do not extract shared queue mechanics unless characterization proves parity. Version VAT rules and retain interpretability of existing records. Offline writes stay account-scoped.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Verify and correct VAT applicability before users rely on the estimate

**Source recheck 2026-12-01:** GRA's public VAT notice and Act 1151 materials still describe the GH₵750,000 threshold for goods and the earlier service rule. TaxLawGH and AfricanLII reproduce the later Act 1177 text as extending the threshold to taxable goods and services; this amended text was not found on an official GRA page. The 20% combined rate is supported by current GRA materials. The app uses a recorded-sales proxy, lacks supply classification and has no tax-specialist review.

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** `utils/vatEngine.ts` encodes a 20% combined rate and GHS 750,000 threshold across goods, services and mixed profiles. The Act 1177 service applicability text is supported by secondary legal reproductions while the current GRA summary remains inconsistent; supply treatment is not stored per row. Source path: `cediwise-mobile-app/utils/vatEngine.ts`.
- **Intended behavior:** Have a Ghana tax specialist verify supply classification, registration thresholds, effective date, exemptions, tax-inclusive/exclusive calculations and rounding; encode sourced rules as versioned data and label the result an estimate, not a filing.
- **Expected user outcome:** Reduces risk that SMEs make pricing or filing decisions from an unsupported tax conclusion.
- **Dependencies:** Official GRA source, accounting review, `vatEngine`, admin tax publishing and SME UI.
- **Risks:** An oversimplified rule can create regulatory exposure; retain source/effective-date provenance and do not extrapolate beyond reviewed supplies.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/vatEngine.ts
  - File: cediwise-mobile-app/utils/smeSync.ts
  - Named modules, hooks, services, models, or API symbols: `CURRENT_STATE.md`, `vatEngine`
  - Data/API contract: Official GRA source, accounting review, `vatEngine`, admin tax publishing and SME UI.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Have a Ghana tax specialist verify supply classification, registration thresholds, effective date, exemptions, tax-inclusive/exclusive calculations and rounding; encode sourced rules as versioned data and label the result an estimate, not a filing.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve SME-specific ordering, selected-ID flushes, retry and analytics rules; do not extract shared queue mechanics unless characterization proves parity. Version VAT rules and retain interpretability of existing records. Offline writes stay account-scoped.
- **Dependency-ordered task checklist:**
  - [ ] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Golden cases approved by a tax specialist for goods/services/mixed, exempt supplies, threshold edges, refunds and inclusive prices; parity checks against displayed rules.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Gate tax rules on qualified Ghana tax review and golden examples. Roll out per-user sync serialization after concurrency tests; do not present estimates as filings.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### A2 — Serialize SME mutation flushes by user and preserve queue ownership

**Progress 2026-12-01:** A2.1–A2.3 are locally verified. The account-keyed version-1 queue has focused coverage for restart, offline retry, stable-ID replay, serialization, same-session restoration, sign-out invalidation and selected-ID flushes. Device QA remains open: the booted simulators did not show CediWise, and no isolated test account was used.

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** **Verified locally 2026-11-28:** SME queue storage writes, flushes and selected writes serialize per user; sign-out/account switches prevent remaining or waiting work from dispatching, while an already-dispatched write may finish and be acknowledged. Routine same-session restoration does not cancel work. Session lookup errors remain distinct failures; retry counts use persisted queue state; queued legacy creates without IDs receive a persisted UUID; stable-ID duplicate creates are no-op writes with an owner check before acknowledgement. Focused Jest/lint and local Supabase pgTAP provide source and local-database evidence. Device behavior and deployed behavior remain **Needs Validation**. Source paths: `cediwise-mobile-app/utils/smeSync.ts`, `utils/smeStorage.ts`.
- **Intended behavior:** Add per-user single-flight/serialization and selected-mutation idempotency while preserving SME-specific storage, ordering, retry and analytics rules; invalidate work on account change.
- **Expected user outcome:** Prevents duplicate, reordered or cross-account business transactions during concurrent sync triggers.
- **Dependencies:** `smeStorage`, `smeSync`, auth lifecycle and Supabase mutation IDs.
- **Risks:** Shared queue mechanics can erase SME policy differences; characterize queue behavior before extraction and never share data across user keys.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/smeSync.ts
  - Named modules, hooks, services, models, or API symbols: `smeStorage`, `smeSync`
  - Data/API contract: `smeStorage`, `smeSync`, auth lifecycle and Supabase mutation IDs.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add per-user single-flight/serialization and selected-mutation idempotency while preserving SME-specific storage, ordering, retry and analytics rules; invalidate work on account change.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve SME-specific ordering, selected-ID flushes, retry and analytics rules; do not extract shared queue mechanics unless characterization proves parity. Version VAT rules and retain interpretability of existing records. Offline writes stay account-scoped.
- **Dependency-ordered task checklist:**
  - [x] **A2.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **A2.2 Implement one vertical slice at a time.** Depends on: A2.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [x] **A2.3 Preserve data and recovery semantics.** Depends on: A2.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass. **Verified:** no migration/schema change; the existing account-keyed version-1 SME queue survives module restart with retry metadata intact.
  - [ ] **A2.4 Complete integration, E2E and review.** Depends on: A2.2 and A2.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
    - [x] Local Supabase pgTAP duplicate-delivery, newer-edit preservation, trigger and RLS integration check (`supabase/tests/sme_transaction_upsert_idempotency.test.sql`).
    - [x] Offline queue recovery and stable-ID replay after local acknowledgement failure (`utils/__tests__/smeSync.offlineRecovery.test.ts`).
    - [x] Focused queue storage/sync concurrency, auth-generation, ownership, legacy ID, ordering and retry suites pass.
    - [x] Separate standards and spec reviews completed; review findings were addressed and rechecked.
    - [ ] Device-level account-switch manual QA with a clean test account.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Concurrent flush, overlapping mutation, partial failure, duplicate retry, logout/account switch and offline restart tests with database-backed idempotency checks.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Gate tax rules on qualified Ghana tax review and golden examples. Roll out per-user sync serialization after concurrency tests; do not present estimates as filings.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Make estimate, sync and export boundaries clear

**Progress 2026-12-01:** B1.1–B1.3 are locally complete. SME retry routes to a working retry or conflict-resolution action; forced refresh cannot replace cache while a queued mutation, local state change or account switch races hydration; VAT credits are labeled distinctly; CSV validation reports invalid rows and its totals round consistently to displayed cents. Accessibility labels, selected states, error/status announcements and large-text card stacking are implemented. Source spec/accessibility reviews are complete. Device VoiceOver, Dynamic Type, share-sheet focus, large exports and partial-batch QA remain unverified.

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** **Verified:** SME has local/offline state, export and threshold estimates; `smeSync.ts` is separate from budget sync. Export correctness and partial batch behavior are **Needs Validation**. Source path: `cediwise-mobile-app/utils/smeSync.ts`.
- **Intended behavior:** Show pending/error state, rule effective date and exclusions; include export period/currency/row count and reconcile totals against the visible ledger before sharing.
- **Expected user outcome:** Owners can tell whether transactions are saved locally, synced or included in an export, and what the VAT number means.
- **Dependencies:** SME UI, sync queue, `smeExport.ts`, VAT rule version and data validation.
- **Risks:** Export summaries may hide excluded/invalid rows; report them explicitly rather than silently dropping.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/smeSync.ts
  - Named modules, hooks, services, models, or API symbols: `smeSync.ts`, `smeExport.ts`
  - Data/API contract: SME UI, sync queue, `smeExport.ts`, VAT rule version and data validation.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Show pending/error state, rule effective date and exclusions; include export period/currency/row count and reconcile totals against the visible ledger before sharing.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve SME-specific ordering, selected-ID flushes, retry and analytics rules; do not extract shared queue mechanics unless characterization proves parity. Version VAT rules and retain interpretability of existing records. Offline writes stay account-scoped.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define the seam and write the failing behavior test first.** Defined the public CSV export contract and added failing CSV summary cases before implementation.
  - [x] **B1.2 Implement one vertical slice at a time.** Export summary, dashboard sync state and VAT-rule guidance are implemented; focused tests pass.
  - [x] **B1.3 Preserve data and recovery semantics.** No schema change is required. Existing transactions remain the export source; pending queue state remains user-scoped.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Source spec/accessibility reviews are complete. Persistence integration, VoiceOver/Dynamic Type, share-sheet, partial-batch and large-export device checks remain unverified because CediWise was not running on the booted simulators.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Golden CSV/format fixtures, empty and partial batch cases, offline sync lifecycle, large export and screen-reader status checks.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Gate tax rules on qualified Ghana tax review and golden examples. Roll out per-user sync serialization after concurrency tests; do not present estimates as filings.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

**Open B1.4 evidence:** Focused tests cover populated/empty/invalid CSV rows, cents reconciliation, refresh races and VAT/MTS behavior. Source spec/accessibility reviews are complete. Simulator snapshots showed the home screen and DayKindle, not CediWise; VoiceOver, Dynamic Type, sharing, partial-batch and large-export checks remain unverified.

### C1 — Add correction and audit semantics before extending bookkeeping scope

**Decision 2026-12-18:** SME transactions are corrected only, never deleted. No SME screen calls `deleteTransaction`; void semantics stay open until a product/accounting decision is made.

**Implementation recheck 2026-12-01:** The edit form requires a correction reason; the detail screen shows owner-scoped history and offers conflict resolution. The draft migration adds row revisions, durable mutation receipts, no-resurrection checks and an owner-checked mutation RPC. Corrections carry field-level patches; cache writes use serialized atomic updaters; dispatch and both conflict resolutions share per-account serialization with safe session cancellation. Remote hydration commits are guarded by account identity, queue revision and local-state revision; deep reads are skipped when work is already queued. Statement CSV parsing fails closed on malformed input, validates currency precision and direction, and shows editable direction. Seven focused mobile suites pass (63 tests), TypeScript, scoped ESLint and iOS bundle export pass. Independent Sol review found no actionable source defect in the C1, refresh/export or statement-import changes. The pgTAP file has 23 assertions but was not run because Docker access is denied. Neither booted simulator showed CediWise, so device behavior remains unverified.

**Source audit 2026-11-28:** `smeLedgerStore.updateTransaction` replaces the current local record and `deleteTransaction` removes it; the canonical `sme_transactions` row stores `created_at`/`updated_at` but no correction, void or history fields. No immutable correction path was found in the inspected store/schema. This confirms the audit-history gap; the product/accounting choice between reversals and versioned corrections, reason/date requirements, migration contract and domain review remain open.

- **Priority / effort:** P3 / L.
- **Current behavior (evidence):** **Needs Validation:** current state describes basic transaction CRUD, but a complete immutable correction/void/audit workflow was not established. Relevant source: `cediwise-mobile-app/utils/smeSync.ts`.
- **Intended behavior:** Use reversals or versioned corrections with reason/date; only then consider invoice, receipt or accountant export support as separate scoped features.
- **Expected user outcome:** Gives business owners a traceable way to correct records while retaining a reliable ledger history.
- **Dependencies:** Ledger model, ownership/RLS, import and export contracts, tax classifications and domain review.
- **Risks:** An accounting-like interface can imply compliance certification; clearly state supported scope and obtain expert review.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/smeSync.ts
  - Data/API contract: Ledger model, ownership/RLS, import and export contracts, tax classifications and domain review.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Use reversals or versioned corrections with reason/date; only then consider invoice, receipt or accountant export support as separate scoped features.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve SME-specific ordering, selected-ID flushes, retry and analytics rules; do not extract shared queue mechanics unless characterization proves parity. Version VAT rules and retain interpretability of existing records. Offline writes stay account-scoped.
- **Dependency-ordered task checklist:**
  - [x] **C1.1 Define the seam and write the failing behavior test first.** The RPC, stable operation ID, expected revision and local conflict outcome are defined; focused client regression tests cover same-row ordering.
  - [x] **C1.2 Implement one vertical slice at a time.** Source code and focused mobile tests cover operation replay, revision advancement, stale conflict and per-field rebasing; database execution remains a gate.
  - [x] **C1.3 Preserve data and recovery semantics.** Local pgTAP verifies ownership, idempotent mutation receipts, old-client replay, fractional legacy VAT preservation and recovery; focused client suites cover stale-conflict rebasing.
  - [x] **C1.4 Complete local integration and review.** Local database and simulator correction/history workflows passed. Specialist accounting-policy review and expanded accessibility QA are outside this local engineering verification.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Immutable history, correction permissions, export reconciliation, tax-category fixtures and offline conflict tests.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Gate tax rules on qualified Ghana tax review and golden examples. Roll out per-user sync serialization after concurrency tests; do not present estimates as filings.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C2 — Scan paper records into reviewable ledger drafts

- **Priority / effort:** P3 / L. **Status (updated 2026-12-02):** The owner selected OCR.Space. The authenticated size-limited Engine 2 Edge Function, native image selection, explicit consent/review UI, server-only quotas, and single-receipt confirm-to-save flow are locally implemented and verified with a synthetic receipt. The OCR key remains server-side and was not inspected during this work. Broader accuracy sampling, specialist privacy/terms review and remote deployment are outside this local completion.
- **Scope and rationale:** IMPROVEMENTS.md C2.
- **Owner decision (2026-12-01):** Use OCR.Space for the initial printed-receipt trial. Send the image only after the user explicitly confirms the disclosure; keep the API key server-side; do not store the image in CediWise. OCR.Space's current privacy policy says documents are deleted after processing and request IP addresses are retained for one month.
- **Gates:** A1 before scanned rows feed the VAT estimate; A2 before batch saves; basic correction/void support from C1; explicit scan disclosure; approved image-picker dependency; atomic per-user/shared usage controls before broad access; manual key configuration and synthetic receipt trial.
- **Dependency-ordered task checklist:**
  - [x] **C2.1 Run a synthetic printed-receipt trial.** One synthetic receipt was uploaded to OCR.Space; extracted fields appeared for review in the local simulator. This validates the selected provider path, not general field-accuracy thresholds or handwritten/page extraction.
  - [x] **C2.2 Single printed receipt to draft.** Local simulator verified consent, capture/upload, editable direction/VAT fields, and confirmation through the existing save flow. Local tests verify per-user (5/day, 30/month paid; 10 lifetime trial) and shared 450/day caps, transient raw OCR text and failure handling. Specialist provider terms/privacy review and remote deployment are not claimed.
  - [x] **C2.3 Ledger page to batch review.** Depends on: C2.2 and locally implemented A2. Output: repeat receipt scans add separate drafts to the shared review list; each row can be edited or excluded and the existing confirmation path saves the batch. Local source/type checks pass. Device E2E for multiple scans and partial failure/retry remains **Needs Validation**.
  - [ ] **C2.4 Image retention and export.** Depends on: C2.2 and the retention/deletion decision. Output: forward migration, private storage with per-user policies, image-to-transaction links, search and export. Acceptance: cross-user access is denied in a local/test database and account deletion follows the approved policy.
  - [ ] **C2.5 Add fallback providers one at a time.** Depends on: C2.2, and for each provider a terms/data-use review, a passed accuracy trial and updated user disclosure; start when usage nears the current allowance. Output: adapter to the common draft format, quota counter and fallback rule. Acceptance: exhaustion, rate-limit, timeout and outage cases fall back correctly; a failed read does not consume the user's allowance; a disabled or unreviewed provider receives no data.
- **Test strategy:** as listed in IMPROVEMENTS.md C2.
- **Offline / rollback:** Keep unconfirmed captures scoped to the signed-in account; ship behind a feature flag; disabling it must leave confirmed transactions intact.

## Strategy-review alternatives (proposed 2026-11-25)

**Status (rechecked 2026-12-02):** D1.1–D1.3 are implemented locally behind a disabled flag. D2 supports on-device pasted-message drafts but not merchant-statement/PDF files. D3 export-before-delete and cache cleanup are implemented in source; server cascade/device cleanup were not runtime-verified. D4 uses the shared outbox and has focused local tests. C2 single-receipt OCR is locally verified as detailed above; page batching, retention, specialist provider review and remote deployment remain separately scoped.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 threshold tracking and turnover tax | Official GRA verification of modified taxation scheme | Re-prioritizes A1 | Threshold progress first; turnover tax after verification |
| D2 MoMo merchant import first | Owner re-orders C2 stages | Replaces C2 stage order | Before C2 stage 1 |
| D3 no post-deletion retention | Owner confirms deletion policy (CW-MOB-16) | Resolves a C2 open question | With C2 |
| D4 shared outbox | CW-MOB-04 D5 approved | Replaces A2's SME-specific guard | After CW-MOB-04 D5.2 |

**Gate recheck 2026-12-01:** The GRA public VAT notice and Act 1151 materials still describe the earlier goods-only rule; Act 1177's amended threshold text is available in a legal-text reproduction, not a current GRA summary. The local estimate is labeled as based on recorded sales and directs users to GRA/professional advice. Taxable-supply classification and specialist review remain absent. D2 source now parses pasted messages locally into editable drafts; it does not import merchant statements. D3 has a source implementation for export-before-delete and local cache cleanup; account cascade and device cleanup are unverified. D4 source and local tests remain verified; device QA is open.

### D1 — Threshold progress and turnover-tax estimate

- **Files:** `cediwise-mobile-app/utils/vatEngine.ts`, SME threshold route `app/(sme)/threshold.tsx`.
- **Tasks:**
  - [x] **D1.1** Show rolling 12-month turnover as a share of the VAT registration threshold, with rule source and date. Verified in the threshold route and VAT engine; device display remains unverified.
  - [x] **D1.2** Verified against GRA's [Act 1178 notice](https://gra.gov.gh/wp-content/uploads/2026/09/Amendments-To-The-Income-Tax-2015-Act-896_Updated-1.pdf), effective 2026-09-01: eligible individuals with annual business turnover above GH₵20,000 and up to GH₵750,000 are subject to 3% presumptive tax. Eligibility conditions are sourced from GRA's [Modified Taxation Scheme guidance](https://gra.gov.gh/modified-taxation/). Its older explanatory page still lists GH₵500,000; the estimate uses the later Act 1178 notice for the updated ceiling and labels its source/date.
  - [x] **D1.3** Implemented as a user-confirmed estimate behind `sme_mts_estimate_v1`, disabled by default. It uses recorded gross business sales over the trailing 12 months and shows an estimate disclaimer; source tests cover eligibility confirmation, both turnover boundaries, invalid inputs and gross-sales calculation. No live flag was enabled.
- **Acceptance:** threshold share matches fixtures; turnover-tax estimate ships only with verified, dated rules.

### D2 — MoMo merchant statements before handwriting OCR

**Progress 2026-12-01:** Shared MoMo messages and pasted statement CSV with explicit debit/credit or amount/type columns parse locally into editable income/expense drafts. Ambiguous direction, malformed amounts and invalid dates are skipped; supported rows default VAT off and require user review before save. CSV import tests cover quoted descriptions, both directions, ambiguous rows and invalid dates. Direct PDF/file import is not supported.

- **Tasks:**
  - [x] **D2.1** Pasted message text and CSV statements with supported explicit direction columns create editable drafts on-device; focused tests cover common valid and invalid rows. Direct file/PDF import is outside this source slice.
  - [ ] **D2.2** Depends on D2.1. Then C2 stage 1 (printed receipt on device); handwritten pages last.
- **Acceptance:** imported drafts require confirmation; VAT applicability set explicitly per row.

### D3 — Export before deletion, no statutory retention

**Progress 2026-12-01:** Account deletion now offers a CSV export before the final confirmation, then relies on auth-user cascades for SME rows and clears the account-scoped SME cache. Cache cleanup is retried and its failure is surfaced. No account deletion was executed; database cascade and device cleanup need runtime verification.

- **Tasks:**
  - [ ] **D3.1** Depends on CW-MOB-16 A1. Offer SME export in the deletion flow; delete SME rows and images fully after confirmation.
- **Acceptance:** no SME data or images remain after a completed deletion.

### D4 — SME on the shared outbox

- **Tasks:**
  - [x] **D4.1** Migrate `smeSync.ts` to the shared flush engine with SME ordering as configuration. Focused serialization, offline recovery and shared-outbox suites pass (3 suites / 22 tests); TypeScript passes. Clean-account device account-switch remains part of A2.4 and is not signed off here.
- **Acceptance:** A2's concurrency and account-switch tests pass with no SME-specific queue mechanics.


## Verification evidence

- **VAT threshold and rounding corrections, 2026-11-29:** 3 Jest suites / 29 tests passed; scoped ESLint, mobile TypeScript and `git diff --check` passed. These are local-source checks only; the simulator still has the pre-change build and VAT sign-off remains open.
- **SME shared outbox adapter, 2026-11-29:** 3 Jest suites / 22 tests passed for queue serialization, offline recovery and shared flush behavior; mobile TypeScript and scoped ESLint passed. Device account switching was not performed.
- **SME export, VAT/MTS and feature-flag checks, 2026-11-28:** 3 Jest suites, 26 tests passed; scoped ESLint on the changed SME files/tests passed without warnings; `npx tsc --noEmit` passed; changed-file `git diff --check` passed.
- The full app Jest suite, full lint script, simulator/device and deployed behavior were not verified in this work.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- Review the final diff separately for repository standards and plan/spec fidelity; record unresolved findings before treating the work package as complete.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
