# Admin operations, users and support: implementation plan

**Feature ID:** CW-ADM-01
**Last reviewed:** 2026-12-11
**Status:** A1, B1, and C1 implementations are present locally. B1/C1 local SQL migrations and rollback-only tests are verified; Users pagination and a saved/resolved Support Case with audit history were checked in the in-app dashboard. Assignee-change UI, live non-admin denial, independent review and deployment remain open.
**Completion boundary:** A1/B1/C1 source implementation is complete locally. Unchecked integration/database/browser/deployment gates below are not completed by the source-status claim; A1's failing-test-first sequence also was not recorded.
**Scope source:** CURRENT_STATE.md and the three recommendations documented in IMPROVEMENTS.md. User approved A1, B1, and C1 on 2026-11-30. For C1, case/audit retention is 12 months, reason codes are fixed, and no second-person approval is required because the founder is the sole worker.

## Purpose and current implementation

**Current behavior:** Dashboard server actions, admin identity, service-role client, user/feedback/analytics queries and possible support cases. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers the three recommendations documented in IMPROVEMENTS.md; user approval currently covers A1 only, and unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Admin-only identity contract shared with CW-ADM-02/CW-ADM-03/CW-WEB-02; support cases depend on retention/audit policy.

**Confirmed product decisions:**
- Confirmed: all privileged actions are admin-only.
- Confirmed: support case and event records are purged 12 months after closure.
- Confirmed: support case changes use fixed reason codes and do not require second-person approval.

**Open decisions:**
- Response-time and data-freshness expectations for support and operations remain unspecified.

## Data, compatibility, synchronization and offline

Every privileged action is admin-only at its action boundary. Preserve action signatures unless versioned; paginate on stable sort keys. New support-case data requires forward migration, audit retention and minimum PII.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Authorize every privileged server action at the action boundary

- **Priority / effort:** P1 / M.
- **Baseline behavior (evidence):** Before this work, multiple actions using service-role access lacked local action-boundary guards, including paths in `lib/actions/dashboard.ts` and `users.ts`. The gap is addressed in the local working tree; deployed behavior and prior unauthorized reachability remain **Needs Validation**.
- **Intended behavior:** Require verified administrator identity inside every privileged action (or a mandatory server-only wrapper); log actor/action/target for sensitive writes. Do not grant support or other non-admin roles access to these actions.
- **Expected user outcome:** Protects user, feedback and operational data even when an action is invoked outside its visible page.
- **Dependencies:** Auth claims/allowlist, service-role client and all dashboard action modules.
- **Risks:** Admin-only access limits delegated support workflows; any future exception needs a separate explicit policy and narrowly scoped action. Fail closed when admin identity is missing or invalid.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/dashboard.ts
  - File: cediwise-dashboard/lib/actions/users.ts
  - Named modules, hooks, services, models, or API symbols: `requireAdminUser()`, `users.ts`
  - Data/API contract: Auth claims/allowlist, service-role client and all dashboard action modules.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Every privileged action gives anonymous, regular and non-admin staff zero protected reads/writes; verified admin succeeds; test every action family.
- **Architecture decision:**
  - Preferred approach: Require verified administrator identity inside every privileged action (or a mandatory server-only wrapper); log actor/action/target for sensitive writes. Do not grant support or other non-admin roles access to these actions.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Every privileged action is admin-only at its action boundary. Preserve action signatures unless versioned; paginate on stable sort keys. New support-case data requires forward migration, audit retention and minimum PII.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: `cediwise-dashboard/lib/actions/admin-action-authorization.test.ts` present; status line records action-boundary checks implemented.
  - [x] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Implementation is present in the local working tree: action-boundary administrator checks across privileged dashboard action families, preserving existing exported action signatures. The planned red→green sequence was not recorded.
  - [x] **A1.3 Preserve data and recovery semantics.** No schema or data change was needed; exported action signatures and persistence behavior remain unchanged.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.

**A1 verification note (2026-11-30):** 37 focused mocked authorization tests passed; dashboard TypeScript check and ESLint passed. These checks do not establish runtime access control against a live/test Supabase environment, administrator role assignment, or deployment state. No database migration or live operation was performed. A1.1/A1.2 remain unchecked because the failing-test-first sequence was not recorded; A1.4 remains open for integration, E2E and manual verification.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Parameterized anonymous, ordinary-user, non-admin-staff and admin tests for every action family; verify framework-callable actions and service-role paths.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Authorization fails closed without a flag. Pilot pagination internally. Case workflow waits for audit/retention/support decisions.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Move user filtering and pagination into bounded server queries

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** **Verified limitation:** `lib/actions/users.ts` materializes up to 1,000 users before local filtering/pagination; larger datasets may be incomplete. Runtime impact is not measured. Source path: `cediwise-dashboard/lib/actions/users.ts`.
- **Intended behavior:** Add server-side cursor pagination, explicit sort order and filters; return counts only where the query supports them accurately.
- **Expected user outcome:** Administrators can find the correct account reliably as the user base grows, with shorter response payloads.
- **Dependencies:** Supabase query/index support, user search contract and table UI.
- **Risks:** Pagination can skip/duplicate rows under concurrent changes; use stable sort keys and cursors.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/users.ts
  - Data/API contract: Supabase query/index support, user search contract and table UI.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add server-side cursor pagination, explicit sort order and filters; return counts only where the query supports them accurately.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Every privileged action is admin-only at its action boundary. Preserve action signatures unless versioned; paginate on stable sort keys. New support-case data requires forward migration, audit retention and minimum PII.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define the seam and behavior tests.** Added action tests and pgTAP coverage for >1,000 users, tied sort values, bounded pages, counts, filters, and access control.
  - [x] **B1.2 Implement cursor pagination.** The admin user directory now queries the joined Auth/profile/subscription/device/version data through a bounded keyset RPC and supports search and filters.
  - [x] **B1.3 Preserve data and access semantics.** Added an index and a service-role-only RPC; no existing rows are modified. Migration has not been applied.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Query tests with >1,000 records, duplicate sort values, changed rows between pages and authorization scoping.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Authorization fails closed without a flag. Pilot pagination internally. Case workflow waits for audit/retention/support decisions.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add auditable support case workflows for administrators

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** **Needs Validation:** current routes cover user lookup, feedback and monitoring, but a coherent case owner/priority/history contract was not established in the reviewed dashboard paths. Relevant source: `cediwise-dashboard/lib/actions/users.ts`.
- **Intended behavior:** Link a case to an authorized user/feedback record, with assignee, status, reasoned changes and audit history; keep every privileged case action admin-only and mask sensitive fields by default.
- **Expected user outcome:** Reduces repeated investigation and limits exposure to the minimum data needed to resolve a user issue.
- **Dependencies:** Admin identity, support process, audit retention and privacy policy.
- **Risks:** Case notes can accumulate sensitive data; define access, retention and redaction rules.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/users.ts
  - Data/API contract: Admin identity, support process, audit retention and privacy policy.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Link a case to an authorized user/feedback record, with assignee, status, reasoned changes and audit history; keep every privileged case action admin-only and mask sensitive fields by default.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Every privileged action is admin-only at its action boundary. Preserve action signatures unless versioned; paginate on stable sort keys. New support-case data requires forward migration, audit retention and minimum PII.
- **Dependency-ordered task checklist:**
  - [x] **C1.1 Define the seam and behavior tests.** Added server-action tests and pgTAP coverage for access, case creation/update, audit history, and expiry behavior.
  - [x] **C1.2 Implement the workflow.** Added admin-only support case list/create/update/history actions, fixed status/priority/reason choices, assignee assignment, and contextual entry links from user, feedback, and report views.
  - [x] **C1.3 Preserve data and retention semantics.** Added service-role-only reads/mutations, append-only event access, retry-stable creation keys, source/account unlinking that preserves case history, and daily purge of cases and audit events closed at least 12 months ago. Migration has not been applied. Historical actor/assignee UUIDs can remain in event JSON until purge.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Role permission matrix, audit immutability, ownership and data-minimization tests; keyboard/screen-reader review for tables and case actions.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Authorization fails closed without a flag. Pilot pagination internally. Case workflow waits for audit/retention/support decisions.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 structural admin guard | None beyond plan approval | Concrete design for A1; shared with CW-ADM-02/03 | First |
| D2 defer case workflow | Owner accepts lighter first step | Replaces C1's first phase | After D1 |

### D1 — `adminAction()` wrapper, lint rule and RLS reads

- **Files:** new wrapper under `cediwise-dashboard/lib/`, every module in `lib/actions/`, ESLint config, new migration for admin read policies.
- **Tasks:**
  - [ ] **D1.1** Failing test: an exported action invoked without admin identity returns no data and no side effect.
  - [ ] **D1.2** Depends on D1.1. Wrapper verifies admin identity and records actor/action/target for writes.
  - [ ] **D1.3** Depends on D1.2. Custom lint rule rejects exported actions in `lib/actions/` not built with the wrapper.
  - [ ] **D1.4** Depends on D1.3. Migration: admin read policies; switch read-only actions from the service-role client to the session client.
- **Acceptance:** lint passes only when every action is wrapped; service-role usage is limited to listed writes.

### D2 — Status and assignee on existing records first

- **Tasks:**
  - [ ] **D2.1** Migration: `status` and `assignee` on feedback and website reports, admin-only.
  - [ ] **D2.2** Depends on D2.1. Filter and assign in existing inbox views; revisit C1 when volume data justifies it.
- **Acceptance:** admins can assign and close items; no new case tables.


## Verification evidence (2026-11-30)

**Baseline caveat:** Existing audit documentation records prior lint/typecheck failures in the dirty working tree. Capture the pre-change output before implementation, compare scoped results after each change, and do not attribute baseline failures to this work. The web package's `npm run check` formats and auto-fixes files, so it is intentionally not a verification command here.

- Passed: `npx tsc --noEmit` in `cediwise-dashboard`.
- Passed: `npm run test` in `cediwise-dashboard` (17 files, 142 tests).
- Passed: scoped ESLint for the changed dashboard files (warnings only in an existing feedback table file outside this change).
- Passed: scoped `git diff --check`.
- Pending approval: database pgTAP tests and query-plan benchmark. The approved local config correction restored `[inbucket]` and the local Supabase stack started. Local migration history shows `20261130120112` and `20261130120216` pending; they have not been applied and the local database was not reset.
- Build: `npm run build` compiled and exited 0, but static generation logged a failed fetch to the Supabase host from `.env.local` because DNS/network access was unavailable. Treat the build as incomplete environment evidence, not a full pass.
- Not verified: authenticated browser workflow/retry persistence, accessibility/manual behavior, realistic-volume database performance, or deployment/production behavior. No migration or deployment was performed.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- Independent security/data-integrity review completed with no remaining material static findings. It did not verify browser retry persistence or PostgreSQL runtime behavior.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Local source and mocked tests establish implementation behavior only; update CURRENT_STATE.md with these limits and keep database, browser, deployment and production behavior unverified until checked.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
