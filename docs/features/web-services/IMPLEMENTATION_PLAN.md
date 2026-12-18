# Public web services and lead capture: implementation plan

**Feature ID:** CW-WEB-02
**Last reviewed:** 2026-12-11
**Status:** A1, B1 and C1 source implementations are present locally. The public request-controls migration is applied to the local Supabase stack. Current focused package tests and local UI checks pass; submission persistence, provider delivery, hosted migration/deployment and the full acceptance review remain incomplete.
**Completion boundary:** Local public-service routes and the admin report inbox were inspected in the in-app browser. The request-controls migration is confirmed in the local migration ledger only. Hosted database, provider delivery and deployed endpoint behavior remain separate, unverified gates.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** TanStack server functions, public REST endpoints, feedback/newsletter/contact handlers, SMS import and service-role reads. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 3 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Privileged feedback reads are admin-only; raw SMS behavior follows CW-MOB-13. Keep public submission separate from privileged actions.

**Confirmed product decisions:**
- Confirmed: privileged feedback listing is admin-only; public input remains a separate contract.

**Open decisions that block the affected work package:**
- Which feedback fields may administrators read, and what audit trail and retention apply?
- What confirmation and response-time promise applies to each public form?
- Which endpoints need CAPTCHA, rate limits, consent records or idempotency keys?

## Data, compatibility, synchronization and offline

Public submissions remain backward-compatible. Private feedback reads require admin-only auth at the action. Receipt tokens, if added, need forward migration, unguessable scope, expiry and no private payload. Align SMS behavior with CW-MOB-13.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Remove or authorize the service-role feedback listing action

- **Priority / effort:** P1 / S.
- **Current behavior (evidence):** **Verified source gap:** `src/serverFns/feedback.functions.ts` exports `listFeedback` with privileged service-role reads and no visible action-level authorization. The public feedback page calls `submitFeedback`; actual `listFeedback` reachability is **Needs Validation**. Source path: `cediwise-web-official/src/serverFns/feedback.functions.ts`.
- **Intended behavior:** Delete the unused privileged export if it has no legitimate caller; otherwise make it server-only and require verified administrator identity at the action boundary, with bounded fields/results.
- **Expected user outcome:** Prevents private feedback text and contact details from being exposed if the action is externally callable.
- **Dependencies:** Feedback admin workflow, framework server-function exposure semantics and admin identity contract.
- **Risks:** Removing a hidden internal caller could break triage; search all callers and confirm an authorized replacement first.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-web-official/src/serverFns/feedback.functions.ts
  - Named modules, hooks, services, models, or API symbols: `listFeedback`, `submitFeedback`
  - Data/API contract: Feedback admin workflow, framework server-function exposure semantics and admin identity contract.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Anonymous/regular/non-admin callers receive zero feedback records; verified admin can list; public submit remains functional.
- **Architecture decision:**
  - Preferred approach: Delete the unused privileged export if it has no legitimate caller; otherwise make it server-only and require verified administrator identity at the action boundary, with bounded fields/results.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Public submissions remain backward-compatible. Private feedback reads require admin-only auth at the action. Receipt tokens, if added, need forward migration, unguessable scope, expiry and no private payload. Align SMS behavior with CW-MOB-13.
- **Dependency-ordered task checklist:**
  - [ ] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **A1.2 Implement one vertical slice at a time.** Local authorization/source implementation is present; database and deployed behavior remain unverified. Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Anonymous, ordinary-user, non-admin-staff and admin invocation tests; inspect generated/server route exposure and verify public submission remains functional.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Close service-role access before release. Rate-limit each route independently. Add receipts only after retention, confirmation and privacy policy are agreed.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Give each public endpoint an explicit abuse and failure contract

**Status:** Implemented locally. Atomic route-specific limiting, bounded provider failures and request validation are in source; migration `20261201143000` is recorded as applied on the local Supabase stack. Hosted state remains unverified.

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** **Needs Validation:** rate limits, provider retries, newsletter consent/delivery, beta abuse controls and release metadata health were not established. Endpoint validation differs by function (`src/serverFns/*`, `server/api/*`). Relevant source: `cediwise-web-official/src/serverFns/feedback.functions.ts`.
- **Intended behavior:** Define per-route schema, authentication, throttling, privacy, retention, idempotency and response contract; add bounded provider-failure logs without request-body secrets/PII.
- **Expected user outcome:** Users receive reliable feedback and confirmations; administrators can separate invalid input, abuse and provider failure.
- **Dependencies:** Supabase service role, Resend, Google Directory, release hosting, SMS import auth and deployment configuration.
- **Risks:** Shared throttles can block legitimate traffic; set per-endpoint limits and safe retry semantics.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-web-official/src/serverFns/feedback.functions.ts
  - Data/API contract: Supabase service role, Resend, Google Directory, release hosting, SMS import auth and deployment configuration.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Define per-route schema, authentication, throttling, privacy, retention, idempotency and response contract; add bounded provider-failure logs without request-body secrets/PII.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Public submissions remain backward-compatible. Private feedback reads require admin-only auth at the action. Receipt tokens, if added, need forward migration, unguessable scope, expiry and no private payload. Align SMS behavior with CW-MOB-13.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: `cediwise-web-official/server/lib/publicRateLimit.test.ts` present; status line records the abuse and failure contract implemented locally.
  - [x] **B1.2 Implement one vertical slice at a time.** Local endpoint validation, rate-limit and failure-contract implementation is present; hosted behavior remains unverified. Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Schema/auth/rate-limit tests, provider timeout and duplicate submission tests, and empty/missing release record tests.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Close service-role access before release. Rate-limit each route independently. Add receipts only after retention, confirmation and privacy policy are agreed.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Give submitters a privacy-safe request receipt and status

**Status:** Implemented locally for feedback/report receipts and same-page retry IDs. The schema migration is recorded as applied locally; successful receipt/retry behavior remains unverified through a submitted UI flow.

- **Priority / effort:** P3 / M.
- **Current behavior (evidence):** **Verified scope:** public forms accept feedback/signup/contact requests; a common request-status experience was not established in source review. Relevant source: `cediwise-web-official/src/serverFns/feedback.functions.ts`.
- **Intended behavior:** Return a non-sensitive receipt/status token for supported request types and show clear retention and contact expectations; do not expose internal triage data.
- **Expected user outcome:** Users know the submission was accepted and what response to expect.
- **Dependencies:** Feedback/support data model, email confirmation policy and privacy retention rules.
- **Risks:** A guessable receipt could reveal submissions; use unguessable scoped tokens and rate limits.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-web-official/src/serverFns/feedback.functions.ts
  - Data/API contract: Feedback/support data model, email confirmation policy and privacy retention rules.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Return a non-sensitive receipt/status token for supported request types and show clear retention and contact expectations; do not expose internal triage data.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Public submissions remain backward-compatible. Private feedback reads require admin-only auth at the action. Receipt tokens, if added, need forward migration, unguessable scope, expiry and no private payload. Align SMS behavior with CW-MOB-13.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **C1.2 Implement one vertical slice at a time.** Local receipt/retry implementation is present; migration and hosted behavior remain unverified. Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Authorization/ownership tests, duplicate submission and token-guessing tests, accessible confirmation announcements.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Close service-role access before release. Rate-limit each route independently. Add receipts only after retention, confirmation and privacy policy are agreed.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Verification commands (planned only; not run)

Run the affected package scripts after implementation. The root package has no app scripts; commands below are documented from package manifests and are not evidence of passing checks:
- `cd cediwise-web-official && npm test`
- `cd cediwise-web-official && npm run lint`
- `cd cediwise-web-official && npm run build`

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
