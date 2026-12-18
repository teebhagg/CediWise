# Admin learning and tax configuration: implementation plan

**Feature ID:** CW-ADM-02
**Last reviewed:** 2026-12-11
**Status:** Tax-config local workflow and provenance fields are present; the migration is recorded in the local Supabase ledger and focused source preview tests pass. The local Edge Function now reaches the SSNIT host but rejects its malformed folded HTTP response headers; no draft or hosted rule was written. Dashboard `.env.local` now targets local Supabase. A2 remains blocked by the owner’s prior decision; device/hosted verification, web parity, tax audit history and other action-family authorization remain open.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Dashboard lesson/progress/T-Bill/tax actions, mobile/web/literacy consumers, rules and version caches. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 4 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Admin-only guards first. Tax contract feeds CW-MOB-07/CW-MOB-04/CW-MOB-11/CW-MOB-10/CW-WEB-01; content versions feed CW-MOB-11.

**Confirmed product decisions:**
- Confirmed: every privileged action is admin-only. Admins verify official GRA/SSNIT values and publish through tax-config. Mobile keeps the last validated server rule available offline without a fixed age limit.

**Open decisions that block the affected work package:**
- Which official sources, rounding rules, reliefs and effective-date semantics govern each tax value?

## Data, compatibility, synchronization and offline

All privileged actions are admin-only, including draft/review/publish/rollback. Version rule/content immutably; use forward migration with legacy readers and remove old writes only after parity. Mobile retains the latest validated server rule offline; a labeled bundled estimate covers first-run offline use.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Guard all service-role content and tax actions

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** **Verified source gap:** lesson, progress, T-Bill and tax-config action families do not consistently check admin identity locally. Live action exposure is **Needs Validation**. Relevant source: `cediwise-dashboard/lib/actions/tax-config.ts`.
- **Local progress (2026-12-01):** Per-action admin checks protect tax-config actions. Twelve focused dashboard tests pass for admin gating, provenance/rule validation, stale activation and draft edit/delete guards. This closes the tax-config source/unit-test portion only; lesson, progress and T-Bill actions remain open. Hosted authorization is unverified.
- **Intended behavior:** Require verified administrator identity at every privileged action and record immutable actor, before/after and reason metadata for rule changes. If two-person approval is adopted, both accounts must independently satisfy the admin-only policy.
- **Expected user outcome:** Prevents unauthorized viewing or mutation of lessons, progress and financial rules.
- **Dependencies:** Admin identity/role source, service-role client, audit storage and publication workflow.
- **Risks:** Admin-only access may slow content or tax updates; any exception would require a new explicit policy. Fail closed on missing or invalid admin identity.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/tax-config.ts
  - Data/API contract: Admin identity/role source, service-role client, audit storage and publication workflow.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Require verified administrator identity at every privileged action and record immutable actor, before/after and reason metadata for rule changes. If two-person approval is adopted, both accounts must independently satisfy the admin-only policy.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** All privileged actions are admin-only, including draft/review/publish/rollback. Version rule/content immutably; use forward migration with legacy readers and remove old writes only after parity. Mobile retains the latest validated server rule offline without an age limit; first-run offline uses a labeled bundled estimate.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: `cediwise-dashboard/lib/actions/admin-action-authorization.test.ts` and `tax-config.test.ts` present; status records per-action admin checks implemented.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Anonymous, ordinary-user, non-admin-staff and admin tests for all action families; verify audit record on success and no mutation on rejection.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Admin guards ship before privileged mutations. Activate tax only after official rule review, fixtures, staged activation and rollback proof. Any second approver must also be admin.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### A2 — Bring tax consumers onto one verified, effective-dated rule contract

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** **Verified:** mobile, web and literacy calculators use separate rule paths; checked-in fallback schedules were aligned to the GRA 2026-09-01 schedule in the working tree on 2026-11-25 (uncommitted, not deployed). Mobile active remote config is **Needs Validation** (see `docs/features/salary-and-tax/CURRENT_STATE.md`). Relevant source: `cediwise-dashboard/lib/actions/tax-config.ts`.
- **Intended behavior:** Define a canonical rule schema with jurisdiction, effective date, source/version, brackets, reliefs, SSNIT assumptions and rounding; publish immutable versions and consume or generate tested artifacts for every client.
- **Expected user outcome:** Prevents tax-rule edits from producing conflicting estimates across products.
- **Dependencies:** Official Ghana rule verification, admin authoring, mobile `taxSync`, web calculator, literacy PAYE/SSNIT and budget income calculations.
- **Risks:** One bad release can affect all clients; require reviewer approval, staged activation, rollback and independent expected-output fixtures.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/tax-config.ts
  - Named modules, hooks, services, models, or API symbols: `taxSync`
  - Data/API contract: Official Ghana rule verification, admin authoring, mobile `taxSync`, web calculator, literacy PAYE/SSNIT and budget income calculations.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Define a canonical rule schema with jurisdiction, effective date, source/version, brackets, reliefs, SSNIT assumptions and rounding; publish immutable versions and consume or generate tested artifacts for every client.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** All privileged actions are admin-only, including draft/review/publish/rollback. Version rule/content immutably; use forward migration with legacy readers and remove old writes only after parity. Mobile retains the latest validated server rule offline without an age limit; first-run offline uses a labeled bundled estimate.
- **Dependency-ordered task checklist:**
  - [ ] **A2.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A2.2 Implement one vertical slice at a time.** Depends on: A2.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A2.3 Preserve data and recovery semantics.** Depends on: A2.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A2.4 Complete integration, E2E and review.** Depends on: A2.2 and A2.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Golden salary fixtures around every boundary/date across clients; invalid schema rejection; verify admin provenance and activation gates; verify mobile cache persistence, offline behavior, server refresh and rollback; compare remote/offline outputs.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Admin guards ship before privileged mutations. Activate tax only after official rule review, fixtures, staged activation and rollback proof. Any second approver must also be admin.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Record verified tax-rule provenance and effective date in admin

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** Local tax-config form/schema/actions record HTTPS source URL, legal effective date, rule version, NHIF transfer rate, validation timestamp and verifying admin ID; activation validates these values. Published edits create a new draft and only drafts can be deleted. Migration `20261128194919` is recorded in the local Supabase ledger; hosted behavior is unknown. Relevant source: `cediwise-dashboard/app/(dashboard)/tax-config/`, `cediwise-dashboard/lib/actions/tax-config.ts`, and `supabase/migrations/20261128194919_tax_config_verification_actor_and_active_rule_guard.sql`.
- **Status:** Local source implementation complete. Migration application, dashboard operation tests, deployment and client propagation remain open. Immutable tax before/after reason history is not implemented.
- **Intended behavior:** Require official source URL/document and legal effective date; record the verifying admin and verification/activation time; show provenance in the form, list, details and activation review. Report client propagation only if clients provide evidence; activation itself is not proof that every install has fetched the rule.
- **Expected user outcome:** Administrators and users can distinguish a draft from the current rule and identify stale clients.
- **Dependencies:** Tax/rate schema, admin routes and client cache/version metadata.
- **Risks:** Unreviewed URLs may create false authority; validate source ownership and preserve source snapshots or references.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/tax-config.ts
  - Data/API contract: Tax/rate schema, admin routes and client cache/version metadata.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add mandatory source URL/document, effective date, version, activation state and consumer propagation status to tax/rate records and previews; show the date and stale warning when a cached version is used after refresh failure.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** All privileged actions are admin-only, including draft/review/publish/rollback. Version rule/content immutably; use forward migration with legacy readers and remove old writes only after parity. Mobile retains the last validated server rule without a fixed age limit and uses a labeled bundled estimate only when no server rule has ever been fetched.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: `cediwise-dashboard/lib/actions/tax-config.test.ts` present; status records provenance and effective-date validation implemented.
  - [ ] **B1.2 Implement one vertical slice at a time.** Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Form validation, role/status transitions, generated client version checks and stale-cache UI tests.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Admin guards ship before privileged mutations. Activate tax only after official rule review, fixtures, staged activation and rollback proof. Any second approver must also be admin.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add staged approval, preview and rollback for rule/content publication

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** **Needs Validation:** source review did not establish two-person approval or complete rollback for tax and lesson edits. Relevant source: `cediwise-dashboard/lib/actions/tax-config.ts`.
- **Intended behavior:** Separate draft, review and activation; preview affected calculator outputs and lesson rendering; preserve immutable versions and allow audited rollback.
- **Expected user outcome:** Reduces publication mistakes and supports accountable correction.
- **Dependencies:** Admin identity, canonical rule/content versioning, client compatibility and audit retention.
- **Risks:** Approval slows urgent fixes; define a narrowly scoped, time-limited emergency path.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/tax-config.ts
  - Data/API contract: Admin identity, canonical rule/content versioning, client compatibility and audit retention.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Separate draft, review and activation; preview affected calculator outputs and lesson rendering; preserve immutable versions and allow audited rollback.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** All privileged actions are admin-only, including draft/review/publish/rollback. Version rule/content immutably; use forward migration with legacy readers and remove old writes only after parity. Mobile retains the latest validated server rule offline without an age limit; first-run offline uses a labeled bundled estimate.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** State-machine tests, unauthorized transition tests, rollback parity fixtures and mobile/web staged propagation checks.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Admin guards ship before privileged mutations. Activate tax only after official rule review, fixtures, staged activation and rollback proof. Any second approver must also be admin.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 rules as repo files | Owner chooses repo-versioned rules over admin publishing (existing open question in CW-WEB-01) | Replaces C1 staged approval; narrows A2 and B1 | Before A2 implementation |
| D2 structural admin guard | None beyond plan approval | Concrete design for A1 | First |

### D1 — Tax rules as versioned repository files

- **Files:** new canonical rules folder (location to be decided), CI workflow, seed or migration publishing to `tax_config`, `cediwise-dashboard/app/(dashboard)/tax-config/`.
- **Tasks:**
  - [ ] **D1.1** Define the JSON schema (jurisdiction, effective date, source, brackets, reliefs, SSNIT, rounding) and golden fixtures. **Needs Validation:** official GRA/SSNIT values.
  - [ ] **D1.2** Depends on D1.1. CI validates schema and fixtures on every change.
  - [ ] **D1.3** Depends on D1.2. Publish to `tax_config` through a migration or seed; generate client fallbacks (CW-MOB-07 D2).
  - [ ] **D1.4** Depends on D1.3. Dashboard tax page becomes read-only provenance and propagation status.
- **Acceptance:** every rule change has a reviewed pull request; published row equals the repo file; clients report the same version.

### D2 — `adminAction()` wrapper and lint rule

- **Files:** `cediwise-dashboard/lib/actions/{lessons,progress,lesson-feedback,tbill-rates,tax-config}.ts`, new wrapper module, ESLint config.
- **Tasks:**
  - [ ] **D2.1** Shared with CW-ADM-01 D1: build the wrapper once; wrap these modules.
  - [ ] **D2.2** Depends on D2.1. Move read-only actions to session client plus admin RLS policies where possible.
- **Acceptance:** lint fails on an unwrapped exported action; A1's anonymous/ordinary-user/admin tests pass.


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
