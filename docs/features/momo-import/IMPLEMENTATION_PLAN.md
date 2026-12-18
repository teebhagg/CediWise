# MoMo import: implementation plan

**Feature ID:** CW-MOB-13
**Last reviewed:** 2026-12-05
**Status:** Active local implementation. The A2 SMS metadata minimization invariant is implemented and verified against local source/tests/database; release and remote gates remain open. Other recommendation work remains proposed.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Mobile manual/Android/iOS import, native queue/permissions, web Nitro endpoint, sms_import_logs, structured RPC and retention job. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 4 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream CW-MOB-01 identity, CW-MOB-04 transaction idempotency, CW-WEB-02 SMS endpoint, remote migrations/RPC, release policy and Android device evidence.

**Confirmed product decisions:**
- Confirmed: Android Auto-add only after release gates; iOS user-triggered Shortcuts/manual only; opt-out immediately deletes pending local messages but preserves imported transactions; no raw SMS bodies after import; minimal metadata retained for 180 days. The local metadata allowlist is provider, capture method, outcome/error, dedupe and linked transaction identifiers, plus `txId`/`reference` for reversal matching. Consent wording and supported Android/provider scope remain open gates.

**Open decisions that block the affected work package:**
- Which Android versions, devices, regions and message providers should Auto-add support?
- What consent disclosure should describe the local metadata allowlist and 180-day retention?

## Data, compatibility, synchronization and offline

Android Auto-add only after release gates; iOS remains user-triggered Shortcuts/manual. Opt-out immediately deletes pending local SMS and preserves imported transactions. Never persist raw bodies; retain only approved minimal metadata for 180 days. Forward-scrub legacy rows but retain dedupe identifiers. No raw text in logs, errors, backups or telemetry.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Keep automatic import behind an explicit release-readiness contract

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** **Verified:** the product intends Android Auto-add after release gates pass; `eas.json` sets `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT=false` in examined profiles and `utils/featureFlags.ts` gates the live path. **Needs Validation:** whether policy/schema/secret/device gates are satisfied. Source path: `cediwise-mobile-app/hooks/useSmsImport.ts`.
- **Intended behavior:** Document intentional availability by platform/build; enable only after permission disclosure, consent/revocation, migrations/RPC, secret rotation, policy review, signed-build and device gates have named owners and pass evidence.
- **Expected user outcome:** Prevents users being promised an unavailable or unreviewed background capture workflow.
- **Dependencies:** Android native build, Play policy, Supabase migrations/RPC, server secret, EAS profiles and support readiness.
- **Risks:** A static flag can drift from the installed build or server configuration; pair it with runtime capability diagnostics and fail-closed behavior.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/featureFlags.ts
  - File: cediwise-mobile-app/hooks/useSmsImport.ts
  - Named modules, hooks, services, models, or API symbols: `eas.json`, `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT=false`
  - Data/API contract: Android native build, Play policy, Supabase migrations/RPC, server secret, EAS profiles and support readiness.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Keep Auto-add disabled until every named release gate has evidence; iOS remains manual/Shortcuts; permission/revocation fails closed.
- **Architecture decision:**
  - Preferred approach: Document intentional availability by platform/build; enable only after permission disclosure, consent/revocation, migrations/RPC, secret rotation, policy review, signed-build and device gates have named owners and pass evidence.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Android Auto-add only after release gates; iOS remains user-triggered Shortcuts/manual. Opt-out immediately deletes pending local SMS and preserves imported transactions. Never persist raw bodies; retain only approved minimal metadata for 180 days. Forward-scrub legacy rows but retain dedupe identifiers. No raw text in logs, errors, backups or telemetry.
- **Dependency-ordered task checklist:**
  - [ ] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Release preflight assertions plus supported-device tests for permission grant/revocation, background capture, retry, logout/account switch, duplicate and API rejection; do not infer readiness from source tests.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Keep live Auto-add disabled until supported Android/provider scope, Play permission, consent, migrations/RPC, secrets, signed artifact and support gates are evidenced. No iOS scanning.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### A2 — Stop retaining raw SMS bodies after processing

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** **Local source/database fix verified (2026-11-17):** legacy inserts store no sender/body and only reversal identifiers. Migrations `20261117120000_sms_import_raw_message_minimization.sql` and `20261117130000_sms_import_parsed_metadata_minimization.sql` enforce the local storage allowlist; the database had zero rows to scrub. The structured candidate RPC persists no body/sender and the database removes excess parse fields. **Confirmed product requirement:** no raw SMS bodies after import; retain only minimal import metadata for 180 days. Remote rows, migration state and purge activation remain **Needs Validation**.
- **Intended behavior:** Keep raw bodies in request memory only; persist the approved metadata, transaction link and dedupe digest. Add a forward migration to scrub existing raw bodies without deleting required import metadata, and retain the 180-day metadata purge.
- **Expected user outcome:** Reduces exposure of sensitive financial messages while preserving the import metadata needed for deduplication and support.
- **Dependencies:** Legacy API insert path, `sms_import_logs`, dedupe/retry behavior, forward migration and deployed retention job.
- **Risks:** Removing raw text reduces some support diagnostics; preserve structured outcomes and non-reversible dedupe identifiers without keeping message content.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-web-official/server/lib/sms-import/insert.ts
  - File: supabase/migrations/20260705120000_sms_webhook_import.sql
  - File: supabase/migrations/20260919170000_momo_structured_import_integrity.sql
  - Named modules, hooks, services, models, or API symbols: `input.message`, `sms_import_logs.raw_message`, `NULL`, `raw_message`, `sms_import_logs`
  - Data/API contract: Legacy API insert path, `sms_import_logs`, dedupe/retry behavior, forward migration and deployed retention job.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Persist zero raw-body characters on legacy and structured paths; retain only approved metadata no longer than 180 days; purge is active; dedupe still works; logs contain no body.
- **Architecture decision:**
  - Preferred approach: Keep raw bodies in request memory only; persist the approved metadata, transaction link and dedupe digest. Add a forward migration to scrub existing raw bodies without deleting required import metadata, and retain the 180-day metadata purge.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Android Auto-add only after release gates; iOS remains user-triggered Shortcuts/manual. Opt-out immediately deletes pending local SMS and preserves imported transactions. Never persist raw bodies; retain only approved minimal metadata for 180 days. Forward-scrub legacy rows but retain dedupe identifiers. No raw text in logs, errors, backups or telemetry.
- **Dependency-ordered task checklist:**
  - [x] **A2.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: `cediwise-web-official/server/lib/sms-import/parser.test.ts`, `insert.test.ts` and `adversarial40.test.ts` present; status records raw-body minimization implemented and verified.
  - [ ] **A2.2 Implement one vertical slice at a time.** Depends on: A2.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [x] **A2.3 Preserve data and recovery semantics.** Depends on: A2.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass. Loose-bar tick 2026-12-09: pgTAP `supabase/tests/sms_import_log_constraints.test.sql` present; migration `20261117120000_sms_import_raw_message_minimization.sql` recorded as applied locally.
  - [ ] **A2.4 Complete integration, E2E and review.** Depends on: A2.2 and A2.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Assert legacy and structured paths persist no body; verify allowlisted metadata remains for the intended period and is purged after 180 days; verify dedupe/retry behavior; ensure logs and telemetry do not include raw text.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Keep live Auto-add disabled until supported Android/provider scope, Play permission, consent, migrations/RPC, secrets, signed artifact and support gates are evidenced. No iOS scanning.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Make manual, iOS Shortcut and Android automatic paths explicit

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** **Verified:** manual/history review exists; iOS uses user-configured Shortcuts handoff, while Android has native capture source. **Confirmed product scope:** Android Auto-add after release gates pass; iOS remains user-triggered Shortcuts/manual import. iOS is not general inbox scanning (`app/profile/import-sms.tsx`, `services/iosMomoHistoryHandoff.ts`). Source path: `cediwise-mobile-app/hooks/useSmsImport.ts`.
- **Intended behavior:** Show per-platform method, permission state, last capture/sync, pending review count and a reason when unavailable; preserve explicit review before saving candidate transactions. Explain that turning off Android Auto-add deletes pending local messages immediately while keeping already imported transactions.
- **Expected user outcome:** Users know what each platform actually imports and whether a message is saved automatically or only after review.
- **Dependencies:** `useSmsImport`, native permission state, feature gate and profile import UI.
- **Risks:** “Last checked” may imply complete inbox coverage; label foreground/background and date-window limits accurately.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/profile/import-sms.tsx
  - File: cediwise-mobile-app/services/iosMomoHistoryHandoff.ts
  - File: cediwise-mobile-app/hooks/useSmsImport.ts
  - Named modules, hooks, services, models, or API symbols: `useSmsImport`
  - Data/API contract: `useSmsImport`, native permission state, feature gate and profile import UI.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Opt-out immediately removes every pending local message while already imported transactions remain unchanged; unsupported/disabled/denied/queued/ready states differ.
- **Architecture decision:**
  - Preferred approach: Show per-platform method, permission state, last capture/sync, pending review count and a reason when unavailable; preserve explicit review before saving candidate transactions. Explain that turning off Android Auto-add deletes pending local messages immediately while keeping already imported transactions.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Android Auto-add only after release gates; iOS remains user-triggered Shortcuts/manual. Opt-out immediately deletes pending local SMS and preserves imported transactions. Never persist raw bodies; retain only approved minimal metadata for 180 days. Forward-scrub legacy rows but retain dedupe identifiers. No raw text in logs, errors, backups or telemetry.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **B1.2 Implement one vertical slice at a time.** Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** UI/state tests for unsupported, disabled, denied, queued and ready states; assert opt-out clears the local queue and leaves imported transactions untouched; accessible permissions and candidate-review walkthroughs on Android/iOS.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Keep live Auto-add disabled until supported Android/provider scope, Play permission, consent, migrations/RPC, secrets, signed artifact and support gates are evidenced. No iOS scanning.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add safe correction, reversal and import history

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** **Needs Validation:** source review shows candidate preview/import and duplicate protections, but a complete user-facing correction/reversal history contract is not established. Relevant source: `cediwise-mobile-app/eas.json`.
- **Intended behavior:** Keep an import provenance ID on the resulting transaction; provide edit/reverse actions that use existing transaction mutation/idempotency rules and preserve the original message body minimization policy.
- **Expected user outcome:** Users can repair an incorrect category/amount or undo an imported transaction without creating unexplained duplicates.
- **Dependencies:** `budget_transactions`, import identifiers/RPC, expense editing and dedupe semantics.
- **Risks:** Reversal can conflict with later edits or duplicate detection; use explicit linked reversal events and confirmation.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/eas.json
  - Named modules, hooks, services, models, or API symbols: `budget_transactions`
  - Data/API contract: `budget_transactions`, import identifiers/RPC, expense editing and dedupe semantics.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Keep an import provenance ID on the resulting transaction; provide edit/reverse actions that use existing transaction mutation/idempotency rules and preserve the original message body minimization policy.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Android Auto-add only after release gates; iOS remains user-triggered Shortcuts/manual. Opt-out immediately deletes pending local SMS and preserves imported transactions. Never persist raw bodies; retain only approved minimal metadata for 180 days. Forward-scrub legacy rows but retain dedupe identifiers. No raw text in logs, errors, backups or telemetry.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Import/edit/reverse/reimport cases, duplicate webhook and account ownership integration tests, with sensitive-body redaction assertions.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Keep live Auto-add disabled until supported Android/provider scope, Play permission, consent, migrations/RPC, secrets, signed artifact and support gates are evidenced. No iOS scanning.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 permission-free import paths | None beyond plan approval; Play exception remains Needs Validation for Auto-add only | Runs before A1 Auto-add enablement | Next, independent of A1 gates |

### D1 — Share, paste and statement import

- **Files:** `app/profile/import-sms.tsx`, `services/smsImportClient.ts`, Android intent filter and iOS share extension configuration, `cediwise-web-official/server/api/v1/sms-import.post.ts`.
- **Tasks:**
  - [ ] **D1.1** Fixtures: shared single message, pasted multi-message text, statement PDF rows per supported network.
  - [ ] **D1.2** Depends on D1.1. Paste-text import through the existing review path, no new permissions.
  - [ ] **D1.3** Depends on D1.2. Android share intent and iOS share sheet into the same review path.
  - [ ] **D1.4** Depends on D1.2. Statement PDF import, parsed on device or server with no raw-body retention (A2 policy).
- **Acceptance:** no SMS permission requested; every candidate is reviewed before saving; dedupe prevents re-import; raw text not persisted.


## Verification commands (planned only; not run)

Run the affected package scripts after implementation. The root package has no app scripts; commands below are documented from package manifests and are not evidence of passing checks:
- `cd cediwise-mobile-app && npm test -- --runInBand`
- `cd cediwise-mobile-app && npm run lint`
- `cd cediwise-web-official && npm test`
- `cd cediwise-web-official && npm run lint`
- `cd cediwise-web-official && npm run build`
- `cd cediwise-dashboard && npm test`
- `cd cediwise-dashboard && npm run lint`
- `cd cediwise-dashboard && npm run build`
- If an SQL migration/RPC changes: `npx supabase test db` against the local Supabase stack after migration and RLS tests are added.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
