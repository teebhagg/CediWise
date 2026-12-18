# Notifications and reminders: implementation plan

**Feature ID:** CW-MOB-14
**Last reviewed:** 2026-12-05
**Status:** A1 source behavior and B1 settings clarity are implemented. C1 local diagnostics and retry are implemented; device, provider and hosted verification remains pending.
**Completion boundary:** A1/B1/C1 source implementation is complete locally. Unchecked device, provider, hosted migration, integration and E2E items are validation/release gates and must not be read as completed implementation. D1 remains a separate proposal.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Preference lookup, local scheduler, Expo push/device state, server reminder functions, inbox and logout. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 3 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream CW-MOB-01 token lifecycle/consent and CW-ADM-03 campaign authorization/delivery.

**Open decisions that block the affected work package:**
- Resolved for this plan: schedule a reminder only when `N-REMINDER` is explicitly true; missing, malformed, or unreadable consent fails closed.
- Resolved: Monday/Thursday at 8:00 PM remains the fixed product cadence.
- Which messages are local reminders versus server push, and what delivery guarantees are promised?

## Data, compatibility, synchronization and offline

Unknown/unreadable consent must not create new schedules or sends. Cancel existing local schedules when false/unavailable; preserve announcement read history and device token ownership.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Make reminder scheduling fail closed when consent cannot be read

- **Priority / effort:** P1 / S.
- **Current behavior (evidence):** **Verified behavior:** `services/notifications.ts` schedules only after the profile has an explicit `N-REMINDER === true`; missing profile, missing preference, read error and malformed values fail closed. Source path: `cediwise-mobile-app/services/notifications.ts`.
- **Intended behavior:** Define an explicit consent state (`unknown`, `opted_in`, `opted_out`); schedule only on a confirmed opt-in, preserve the user's chosen cadence, and expose a recoverable preference-load error.
- **Expected user outcome:** Prevents unexpected reminders when a user's opt-out state is unavailable.
- **Dependencies:** Profile preference schema, local notification scheduler, onboarding and settings controls.
- **Risks:** Fail-closed behavior may suppress wanted reminders during outages; explain the unresolved preference and allow an explicit local choice.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/services/notifications.ts
  - Named modules, hooks, services, models, or API symbols: `unknown`, `opted_in`, `opted_out`
  - Data/API contract: Profile preference schema, local notification scheduler, onboarding and settings controls.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** On preference read error/timeout, create zero new schedules/sends and cancel or suppress existing local reminders until consent is known.
- **Architecture decision:**
  - Preferred approach: Define an explicit consent state (`unknown`, `opted_in`, `opted_out`); schedule only on a confirmed opt-in, preserve the user's chosen cadence, and expose a recoverable preference-load error.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Unknown/unreadable consent must not create new schedules or sends. Cancel existing local schedules when false/unavailable; preserve announcement read history and device token ownership.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the behavior test.** The pure consent decision requires an object containing literal `N-REMINDER: true`; false, absent, null, undefined and string values fail closed.
  - [x] **A1.2 Implement the vertical slice.** The mobile scheduler, Profile toggle, notification-state reader, and server generator use explicit reminder consent. A failed preference save returns an unsuccessful enable result.
  - [x] **A1.3 Preserve data and recovery semantics.** Additive migration `20261125130000_add_notification_preferences.sql` uses `{}` as the safe default and checks JSON object shape. Applied and recorded on Docker-local Supabase; existing profile and financial rows remain intact.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Unit tests for missing profile, query error, each consent value and permission state; device checks that an opt-out survives restart and timezone change.
- **Evidence to date:** `reminderScheduleLogic.test.ts` covers literal true, false, missing, malformed string and non-object cases; the full mobile suite is 92 suites / 1,017 tests, TypeScript passes, focused ESLint passes with two unrelated Profile rules suppressed, and local schema/default checks pass. Profile query failures and OS permission/restart behavior still need integration and Computer Use passes.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Fail-closed behavior is not flag-gated. Stage diagnostics without message content; notification categories remain a decision gate.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Show cadence and distinguish local reminders from server push

- **Priority / effort:** P2 / S.
- **Current behavior (evidence):** **Verified:** Profile identifies on-device Monday/Thursday 8:00 PM expense reminders separately from pushed announcements, reports OS permission state and displays the next scheduler-computed time when both slots are registered. Source paths: `cediwise-mobile-app/app/profile/index.tsx`, `cediwise-mobile-app/services/notifications.ts`.
- **Intended behavior:** Present reminder days, local-versus-push type, next scheduled time and the active preference on the settings surface; make the control reachable from the reminder itself.
- **Expected user outcome:** Users understand what they enabled, when it will happen and how to stop it.
- **Dependencies:** Settings route, preference model, Expo notification scheduling.
- **Risks:** Device timezone/DST shifts may make a displayed time inaccurate; derive it from the scheduler's actual next trigger.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/services/notifications.ts
  - Named modules, hooks, services, models, or API symbols: `twice_weekly`
  - Data/API contract: Settings route, preference model, Expo notification scheduling.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Present reminder days, local-versus-push type, next scheduled time and the active preference on the settings surface; make the control reachable from the reminder itself.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Unknown/unreadable consent must not create new schedules or sends. Cancel existing local schedules when false/unavailable; preserve announcement read history and device token ownership.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **B1.2 Implement one vertical slice at a time.** Local settings-clarity implementation is present; device and hosted checks remain open. Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** UI tests for current preference and permission states; timezone/DST device walkthrough and accessible label/announcement checks.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Fail-closed behavior is not flag-gated. Stage diagnostics without message content; notification categories remain a decision gate.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add delivery and recovery diagnostics without message-content logging

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** The client stores at most 20 local diagnostic events with UUID, timestamp, event type and coarse destination; it records successful/failed schedule registration, token refresh and notification opens. Profile offers a retry that forces schedule registration and refreshes the Expo token. Token rotation, duplicate schedules, deep-link recovery and provider delivery status still need device/provider validation. Source paths: `cediwise-mobile-app/services/notifications.ts`, `cediwise-mobile-app/app/profile/index.tsx`.
- **Intended behavior:** Track schedule creation, last successful local trigger registration, token refresh and deep-link target using event IDs and minimal metadata; add safe retry/re-registration controls.
- **Expected user outcome:** Makes missed, duplicated or stale reminders easier to diagnose.
- **Dependencies:** Expo token lifecycle, `notificationsStore`, profile preferences and `generate-reminders` operation.
- **Risks:** Diagnostic events can become sensitive tracking; exclude message contents and minimize identifiers/retention.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/services/notifications.ts
  - Named modules, hooks, services, models, or API symbols: `notificationsStore`, `generate-reminders`
  - Data/API contract: Expo token lifecycle, `notificationsStore`, profile preferences and `generate-reminders` operation.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Track schedule creation, last successful local trigger registration, token refresh and deep-link target using event IDs and minimal metadata; add safe retry/re-registration controls.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Unknown/unreadable consent must not create new schedules or sends. Cancel existing local schedules when false/unavailable; preserve announcement read history and device token ownership.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **C1.2 Implement one vertical slice at a time.** Local diagnostics and retry implementation is present; native/provider behavior remains unverified. Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Simulate denied permission, token rotation, duplicate event, cold-start deep link, network failure and recovery on supported OS versions.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Fail-closed behavior is not flag-gated. Stage diagnostics without message content; notification categories remain a decision gate.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 device-side consent for local reminders | Owner confirms local consent model | Narrows A1's fail-closed path to server sends | After A1 device checks |

### D1 — Fail closed only for server-originated messages

- **Files:** `cediwise-mobile-app/services/notifications.ts`, `supabase/functions/generate-reminders/index.ts` (unchanged), settings UI.
- **Tasks:**
  - [ ] **D1.1** Failing test: device opt-in stored locally plus granted OS permission schedules local reminders when the profile read fails.
  - [ ] **D1.2** Depends on D1.1. Sync the device opt-in to the profile when possible; opt-out is applied locally first.
- **Acceptance:** local reminders follow device consent during outages; server push still requires explicit `true`; opt-out survives restart.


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
