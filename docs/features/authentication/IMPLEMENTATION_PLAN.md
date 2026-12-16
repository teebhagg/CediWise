# Authentication and account lifecycle: implementation plan

**Feature ID:** CW-MOB-01
**Last reviewed:** 2026-12-11
**Status:** Original A1/A2/B1/C1 recommendation work remains tracked below. The separately approved dated OTP sunset has local source implementation; provider/device and server release gates remain open. No schema, deployment, hosted configuration, or production change was made.
**Phase 4 update (2026-12-11):** B1 presentation slice now masks the OTP destination and maps verify/resend failures to generic, accessible messages; focused utility tests and lint pass. No schema or provider contract changed. The iOS walkthrough is unverified because CoreSimulator could not connect, and the broader B1 remains partial pending the approved upstream contract and remaining recovery UX.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Identity contracts, auth routing, account lifecycle and local user-bound queues. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 4 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream: CW-MOB-01 auth is required for authenticated features and user-scoped queues; verify provider contract before downstream deletion work.

**Open decisions that block the affected work package:**
- Which provider is canonical for phone OTP exchange, and who owns it?
- What is the account deletion SLA and which third-party data must also be deleted?
- Should users change phone numbers or recover through a second factor?
- Does recovery expose whether an account exists?

## Data, compatibility, synchronization and offline

Preserve Supabase user IDs and provider links. Make deletion idempotent; do not clear the only recoverable local state before server confirmation. Partition caches/queues by account.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Make the phone-auth exchange an owned, testable contract

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** Verified local source calls auth-phone-firebase from cediwise-mobile-app/utils/auth.ts, but no matching function implementation is in supabase/functions/. Whether the function is maintained elsewhere or deployed is Needs Validation.
- **Intended behavior:** Identify the canonical implementation owner; store its source or a versioned contract here; validate Firebase token issuer/audience, expiry, account mapping, rate limits and response schema.
- **Expected user outcome:** Prevents an OTP flow that collects a code but cannot establish a durable Supabase session.
- **Dependencies:** Firebase project, Supabase Auth, auth routes, provider secrets and function deployment.
- **Risks:** Changing identity linking can orphan or duplicate accounts; preserve existing user IDs and recovery.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/auth.ts
  - Data/API contract: Firebase project, Supabase Auth, auth routes, provider secrets and function deployment.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Identify the canonical implementation owner; store its source or a versioned contract here; validate Firebase token issuer/audience, expiry, account mapping, rate limits and response schema.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve Supabase user IDs and provider links. Make deletion idempotent; do not clear the only recoverable local state before server confirmation. Partition caches/queues by account.
- **Dependency-ordered task checklist:**
  - [ ] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Contract tests for valid/expired/wrong-project tokens, throttling, duplicate phone identity and transient provider failure; native sign-in smoke test after build.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** No flag for authorization/deletion safety. Gate phone-auth release on a verified owner and provider contract; validate deletion in a non-production project.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### A2 — Verify deletion and logout cleanup across all user-bound state

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** Profile calls a delete-account function and logout clears stores/queues (app/profile/index.tsx, utils/auth.ts, utils/resetStoresOnLogout.ts); remote cascade and queued-work disposition are not proven. Source path: `cediwise-mobile-app/utils/auth.ts`.
- **Intended behavior:** Define deletion as a server-confirmed lifecycle, then clear user-scoped caches/queues and return an auditable success/failure result. Make retries idempotent.
- **Expected user outcome:** Users can leave safely without another account seeing cached financial data or queued writes resurrecting records.
- **Dependencies:** delete-account Edge Function, all user-owned tables, local budget/SME/MoMo stores, identity providers.
- **Risks:** Over-deletion, partial cascade, or clearing local data before remote deletion succeeds.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/profile/index.tsx
  - File: cediwise-mobile-app/utils/auth.ts
  - File: cediwise-mobile-app/utils/resetStoresOnLogout.ts
  - Data/API contract: delete-account Edge Function, all user-owned tables, local budget/SME/MoMo stores, identity providers.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Define deletion as a server-confirmed lifecycle, then clear user-scoped caches/queues and return an auditable success/failure result. Make retries idempotent.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve Supabase user IDs and provider links. Make deletion idempotent; do not clear the only recoverable local state before server confirmation. Partition caches/queues by account.
- **Dependency-ordered task checklist:**
  - [ ] **A2.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A2.2 Implement one vertical slice at a time.** Depends on: A2.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A2.3 Preserve data and recovery semantics.** Depends on: A2.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A2.4 Complete integration, E2E and review.** Depends on: A2.2 and A2.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Database cascade integration test, offline/interrupted deletion retry, account switch, queue-after-delete and provider-linked account cases.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** No flag for authorization/deletion safety. Gate phone-auth release on a verified owner and provider contract; validate deletion in a non-production project.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Improve OTP recovery and resend feedback

- **Priority / effort:** P2 / S-M..
- **Current behavior (evidence):** app/auth/otp.tsx validates six digits and enforces a 60-second client cooldown; provider/server throttling and expired-code guidance are not visible in this screen. Source path: `cediwise-mobile-app/utils/auth.ts`.
- **Intended behavior:** Show masked destination, expiry/attempt guidance, change-number action, retry-after information from server, and preserve the code only when safe.
- **Expected user outcome:** Reduces repeated failed attempts and lets users recover from expired codes or a mistyped phone number.
- **Dependencies:** OTP function response contract and localization/copy decisions.
- **Risks:** Disclosing account existence or weakening abuse protections with overly specific errors.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/auth/otp.tsx
  - File: cediwise-mobile-app/utils/auth.ts
  - Data/API contract: OTP function response contract and localization/copy decisions.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Show masked destination, expiry/attempt guidance, change-number action, retry-after information from server, and preserve the code only when safe.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve Supabase user IDs and provider links. Make deletion idempotent; do not clear the only recoverable local state before server confirmation. Partition caches/queues by account.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **B1.2 Implement one vertical slice at a time.** Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** UI tests for resend cooldown, invalid/expired code, changed number, provider timeout and accessible error announcements.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** No flag for authorization/deletion safety. Gate phone-auth release on a verified owner and provider contract; validate deletion in a non-production project.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Define an account recovery and identity portability flow

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** Current source supports phone OTP, Google and Apple sign-in; no self-service recovery method beyond provider re-authentication is established (app/auth/, utils/auth.ts). Source path: `cediwise-mobile-app/utils/auth.ts`.
- **Intended behavior:** Product-design recovery options, verify identity server-side, protect account linking with confirmation, and make export/deletion state discoverable.
- **Expected user outcome:** Reduces lockout after losing a phone/provider account and supports safe account continuity.
- **Dependencies:** Identity provider capabilities, support operations, risk controls and account-data export policy.
- **Risks:** Social engineering and account-takeover paths if recovery is weaker than sign-in.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/auth.ts
  - Data/API contract: Identity provider capabilities, support operations, risk controls and account-data export policy.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Product-design recovery options, verify identity server-side, protect account linking with confirmation, and make export/deletion state discoverable.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Preserve Supabase user IDs and provider links. Make deletion idempotent; do not clear the only recoverable local state before server confirmation. Partition caches/queues by account.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Threat-model review plus integration cases for lost device, provider unlink, phone number change and duplicate identity.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** No flag for authorization/deletion safety. Gate phone-auth release on a verified owner and provider contract; validate deletion in a non-production project.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Verification commands (planned)

Run the affected package scripts after implementation. The root package has no app scripts; commands below are documented from package manifests and are not evidence of passing checks:
- `cd cediwise-mobile-app && npm test -- --runInBand`
- `cd cediwise-mobile-app && npm run lint`

**Local verification run 2026-12-02:** mobile and web `npx tsc --noEmit` pass. Mobile Jest auth-sunset, auth-identity policy and receipt duplicate suites pass (3 suites / 16 tests); web auth-sunset Vitest passes (4 tests). Targeted ESLint for the changed auth and receipt screens/modules passes. These checks do not establish simulator E2E, provider configuration, server enforcement, deployment or production behavior.

## Approved dated OTP sunset addendum (2026-12-02)

**Policy:** Announce in mobile and web on 25 December 2026. Keep phone OTP available through 31 January 2027; remove it from the mobile client from 1 February 2027. Existing phone-only users should be prompted to add a provider for recovery. Google is supported on iOS/Android; Apple is supported on iOS. Linking must preserve the same Supabase user ID and must not merge accounts.

**Implemented in local source:** Date-aware mobile and website messaging; support-only guidance while release flags are false; client OTP guards at request, verification, token exchange and session persistence boundaries; same-account native Google/Apple identity linking; auth-session FIFO serialization across linking, sign-in, callback persistence, refresh, profile updates and logout; stale-session persistence protection; a signed-in phone-only recovery reminder; platform-specific provider text. No database/schema change.

- [x] Implement local mobile and web date policy, notices and support fallback.
- [x] Implement provider identity ownership, cancellation handling, session serialization and local identity-link policy tests.
- [x] Add local unit coverage and pass package TypeScript checks.
- [ ] Build and exercise provider linking, cancellation, logout/account switching and recovery reminder on iOS and Android. Simulator/device E2E is still open.
- [ ] Enforce cutoff in the canonical server OTP send and session-issuance paths using server time; reject a pre-cutoff challenge exchanged after cutoff. The owner/function path is not verified in this checkout, and older builds bypass client guards.
- [ ] Verify provider configuration and linking in distributed builds on supported platforms; only then enable the mobile/web release flags and direct users to linking.
- [ ] Deploy the approved announcement and server enforcement to verified targets, then check runtime behavior. No deployment was done.

**Release status:** Local implementation is present, but the OTP sunset and provider recovery linking are not release-complete. Keep `AUTH_PROVIDER_LINKING_RELEASED` and `AUTH_SUNSET_RELEASED` false until distributed-build and server enforcement checks pass.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
