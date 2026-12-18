# Account settings, support and sync: implementation plan

**Feature ID:** CW-MOB-16
**Last reviewed:** 2026-11-25
**Status:** Proposed for approval; documentation only; no application code, schema, tests, dependencies or configuration changed.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md, including the customer service work packages (§CS) from CUSTOMER_SERVICE_STRATEGY.md.

## Purpose and current implementation

**Current behavior:** Profile, feedback/legal/update, queue recovery, auth cleanup, deletion/export and device registration. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 3 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream CW-MOB-01 deletion/auth and all scoped queues (budget, SME, lessons, MoMo, notifications); export requires full data inventory.

**Open decisions that block the affected work package:**
- What does “account deleted” mean for backups, statutory retention, analytics and already-exported data?
- Should local pending transactions be discarded, synced or explicitly resolved before deletion?
- Which support and export capabilities are promised to all users?

## Data, compatibility, synchronization and offline

Deletion/export covers user-owned domains, queued writes and local caches. Preserve idempotent deletion status on retry; do not erase remote evidence before confirmation. Export is read-only and versioned.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Define and verify the account-deletion completion contract

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** **Verified:** the client invokes `delete-account` and performs local logout/reset. **Needs Validation:** remote cascade coverage, partial failure recovery and fate of queued writes after deletion. Relevant source: `cediwise-mobile-app/app/profile/index.tsx`.
- **Intended behavior:** Make deletion idempotent; enumerate owned tables, storage objects, auth identity and pending queues; record a completion state and make the client distinguish request accepted from deletion completed.
- **Expected user outcome:** Users can trust that a completed request removes or clearly explains retained account data.
- **Dependencies:** `delete-account` Edge Function, canonical migrations/RLS, mobile queues, retention policy and support operations.
- **Risks:** Irreversible deletion and partial downstream failures; require identity confirmation, audit evidence and an explicit retry/manual-recovery policy.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/profile/index.tsx
  - Named modules, hooks, services, models, or API symbols: `delete-account`
  - Data/API contract: `delete-account` Edge Function, canonical migrations/RLS, mobile queues, retention policy and support operations.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Make deletion idempotent; enumerate owned tables, storage objects, auth identity and pending queues; record a completion state and make the client distinguish request accepted from deletion completed.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Deletion/export covers user-owned domains, queued writes and local caches. Preserve idempotent deletion status on retry; do not erase remote evidence before confirmation. Export is read-only and versioned.
- **Dependency-ordered task checklist:**
  - [ ] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Database integration tests for every owned table/object, duplicate request, function timeout, queued offline mutations and account re-registration; verify no cross-user deletion.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not promise SLA/export coverage until server tables/providers are mapped. Pilot exports with synthetic accounts.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Make local, queued and server-saved states consistent

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** **Verified:** settings exposes pending/sync/retry queue state, while individual domains own separate queue/storage behavior; the UI already distinguishes some queue states. Relevant source: `cediwise-mobile-app/app/profile/index.tsx`.
- **Intended behavior:** Use shared status language and show the last successful sync per domain, pending count, retry result and account identity; preserve each domain's own durability semantics.
- **Expected user outcome:** Users know whether a change is safe across devices and what action to take after a sync failure.
- **Dependencies:** Budget/SME/vault queues, connectivity state and profile support UI.
- **Risks:** A single global status can hide domain-specific failure; retain per-domain details and avoid reporting “synced” from connectivity alone.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/profile/index.tsx
  - Data/API contract: Budget/SME/vault queues, connectivity state and profile support UI.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Use shared status language and show the last successful sync per domain, pending count, retry result and account identity; preserve each domain's own durability semantics.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Deletion/export covers user-owned domains, queued writes and local caches. Preserve idempotent deletion status on retry; do not erase remote evidence before confirmation. Export is read-only and versioned.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **B1.2 Implement one vertical slice at a time.** Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Offline edit, restart, reconnect, retry failure/success, account switch and stale-queue scenarios with UI assertions.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not promise SLA/export coverage until server tables/providers are mapped. Pilot exports with synthetic accounts.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Provide a user-facing data export and deletion status center

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** **Needs Validation:** the current state lists support and deletion request flows but no verified complete export/status contract. Relevant source: `cediwise-mobile-app/app/profile/index.tsx`.
- **Intended behavior:** Offer a privacy-reviewed export, request receipt, status/timestamp, completion notice and retention explanation; keep exported files scoped to the signed-in user.
- **Expected user outcome:** Reduces support dependence and clarifies what personal financial data is retained or removed.
- **Dependencies:** Ownership queries, data-retention policy, account deletion, secure file sharing and support workflow.
- **Risks:** Exports contain sensitive financial records; protect transport, file lifetime and local sharing affordances.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/profile/index.tsx
  - Data/API contract: Ownership queries, data-retention policy, account deletion, secure file sharing and support workflow.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Offer a privacy-reviewed export, request receipt, status/timestamp, completion notice and retention explanation; keep exported files scoped to the signed-in user.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Deletion/export covers user-owned domains, queued writes and local caches. Preserve idempotent deletion status on retry; do not erase remote evidence before confirmation. Export is read-only and versioned.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Ownership/authorization tests, export completeness fixtures, deletion lifecycle integration tests and accessibility review of request status.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not promise SLA/export coverage until server tables/providers are mapped. Pilot exports with synthetic accounts.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## CS — Customer service work packages (added 2026-11-25)

**Status:** Proposed; not started. Source: [CUSTOMER_SERVICE_STRATEGY.md](CUSTOMER_SERVICE_STRATEGY.md) and `IMPROVEMENTS.md` §D. All schema work goes in new timestamped files under `supabase/migrations/` per `supabase/docs/database-change-workflow.md`; nothing is pushed or deployed without explicit approval.

### Decision gates (resolve before the phase that needs them)

| Gate | Blocks | Question |
|---|---|---|
| G1 | CS1, CS2 | Reply path for phone-auth users: in-app only, in-app + SMS, or optional email? |
| G2 | CS5, CS10 | Who staffs support, what hours, what first-response target? |
| G3 | CS2 | Migrate existing `feedback` rows into tickets, or keep `feedback` for ratings/ideas only? |
| G4 | CS6, CS7 | Help content source: Supabase table or Sanity? |
| G5 | CS10 | WhatsApp provider, cost, consent copy, Act 843 privacy review. |
| G6 | CS11 | AI may answer from which sources, and what it must never do (data changes, refunds, investment advice). |

### Phase 1 — Close the loop (P0)

**CS1 — Validate and fix replies to phone-auth users** (S)
- [ ] CS1.1 Verify: check `send-email-campaign` logs (`cediwise-dashboard/supabase-functions/send-email-campaign/index.ts`) for sends to `cediwise.phone` addresses. Record result in `CURRENT_STATE.md` §9.
- [ ] CS1.2 Failing test: feedback submit for a phone-auth user must not store the synthetic email as the contact.
- [ ] CS1.3 Implement per G1: store `contact_channel` (`in_app|email|phone`) and `contact_value`; optional email field on the form for phone users.
- [ ] CS1.4 Dashboard: hide "reply by email" when the contact is synthetic; show the in-app reply path instead.
- **Accept:** a phone-auth test user submits, an admin replies, the user receives it by the agreed channel.
- **Files:** `cediwise-mobile-app/app/feedback.tsx`, `utils/auth.ts` (reuse `getDisplayContact`), `cediwise-dashboard/app/(dashboard)/feedback/feedback-table.tsx`.

**CS2 — Tickets and in-app reply thread** (L; depends on CS1, G3)
- [ ] CS2.1 Migration: `support_tickets` (id, user_id FK → auth.users, reference `CW-####` unique, category, status `open|waiting_on_user|resolved|closed`, priority, assignee_id, contact_channel, contact_value, diagnostics jsonb, created_at, first_response_at, resolved_at) and `support_messages` (id, ticket_id, author_type `user|agent|system`, author_id, body, attachment_path, created_at, read_at).
- [ ] CS2.2 RLS: users select/insert own tickets and messages on own tickets; users cannot set status/assignee/priority or post as agent; admins via existing admin role check. Tests for cross-user denial.
- [ ] CS2.3 Trigger or RPC sets `first_response_at` on first agent message and moves status to `waiting_on_user`.
- [ ] CS2.4 Mobile: `app/support/index.tsx` (My requests list with status), `app/support/[id].tsx` (thread + reply box), `app/support/new.tsx` (replaces/extends `app/feedback.tsx`); Profile row "Help & support".
- [ ] CS2.5 Push on agent reply via `services/notifications.ts`; tap opens the thread; entry in `app/notifications/inbox.tsx`.
- [ ] CS2.6 Data decision from G3 applied (backfill migration or leave `feedback` as-is).
- **Accept:** reference shown on submit; agent reply visible in app within 1 minute; status changes visible to user; no user can read another user's ticket (integration test).

**CS3 — Diagnostics and screenshot** (M; depends on CS2)
- [ ] CS3.1 `utils/supportDiagnostics.ts`: app version/build, OS, device model, current route, plan tier, connectivity, pending queue counts and last-sync per domain, latest Sentry event ID. Unit tests prove no amounts, SMS bodies, payee names or tokens are included.
- [ ] CS3.2 Consent toggle "Include technical details" (default on, visible).
- [ ] CS3.3 Private storage bucket `support-attachments`, path `{user_id}/{ticket_id}/…`, owner-only RLS, size/type limits; optional screenshot picker.
- **Accept:** diagnostics render in dashboard ticket view; redaction tests pass; another user cannot fetch the attachment.

**CS4 — Offline submission** (S; depends on CS2)
- [ ] CS4.1 Queue ticket creates/messages locally, scoped to the signed-in user, following existing queue semantics; idempotency key prevents duplicates on retry.
- [ ] CS4.2 UI shows "Will send when you're online"; queued item visible in My requests.
- **Accept:** submit offline → restart app → reconnect → exactly one ticket created; account switch does not send another user's queued ticket.

**CS5 — Dashboard support queue** (M; depends on CS2, G2)
- [ ] CS5.1 `cediwise-dashboard/app/(dashboard)/support/`: queue with filters (status, age, category, tier), assign, internal notes, canned replies, reply composer writing to `support_messages`.
- [ ] CS5.2 Overview metrics: median first-response and resolution time, unanswered > 48h, volume by category.
- [ ] CS5.3 Tag taxonomy from strategy §6 as category values (check constraint).
- **Accept:** vitest coverage for server actions; admin-only access enforced server-side.

### Phase 2 — Prevent tickets (P1)

**CS8 — Report problem from errors** (S; depends on CS2)
- [ ] `components/RootErrorBoundary.tsx` and save-failure toasts get "Report this problem" → `app/support/new.tsx` pre-filled with category `bug_crash`, route and Sentry event ID.

**CS9 — Review gate** (S)
- [ ] Replace direct store link in `app/profile/index.tsx` with a short "How's it going?" sheet: positive → store review; negative → new support request. Optional automatic prompt only after positive milestones, rate-limited via `utils/feedbackPromptStorage.ts`. Never after an error.

**CS6 — In-context help sheets** (M; depends on G4)
- [ ] Content model (title, body, screen key, last_verified, source link); `components/HelpSheet.tsx` with "Still stuck? Contact us" pre-filling category + screen.
- [ ] First screens: salary/PAYE calculator, budget allocation, MoMo import setup, SME VAT threshold, sync queue, subscription. Tax content must cite `docs/audits/FINANCIAL_RULE_SOURCE_LEDGER.md`.

**CS7 — Help/FAQ with search-before-submit** (M; depends on CS6)
- [ ] `app/support/help.tsx` list + search; 20–30 seed articles from the taxonomy.
- [ ] On the new-request screen, show matching articles as the user types; log "resolved by article" vs. "continued to submit" in PostHog (no free text in events).

(B1 sync-state wording is a prerequisite for the sync help articles.)

### Phase 3 — Channels and automation (P2)

**CS10 — WhatsApp** (L; depends on CS2, CS5, G2, G5) — provider integration via a new Edge Function linking inbound messages to `support_tickets` by verified phone; "Chat on WhatsApp" deep link with reference prefilled; consent and "we never ask for your PIN" copy.

**CS11 — AI first line with handoff** (M; depends on CS7, G6) — ground `supabase/functions/ai-chat` on help articles and the rule ledger; "Talk to a person" creates a ticket with the transcript (user-confirmed).

**CS12 — Proactive notices** (M; depends on CS2) — admin-posted known-issue banners/inbox items; auto-notify reporters when their linked issue is resolved; prompt users whose queue items fail for > 24h.

**CS13 — Billing self-serve** (M; depends on CS2) — plan, renewal date, receipts, cancel/restore in `app/subscription.tsx`; `subscription_billing` category gets high priority; refunds/disputes always human.

### Research track (runs alongside Phase 1; results may reorder Phases 2–3)

- [ ] R1 Tag existing `feedback` rows with the taxonomy (read-only query).
- [ ] R2 Code ≤ 3★ store reviews from the last 12 months.
- [ ] R3 PostHog: feedback opens vs. submits, error-boundary hits, queue-screen visits (90 days).
- [ ] R4 6–8 interviews (salaried, SME, phone-auth, low-end Android) using the strategy §5 guide.
- [ ] R5 Usability test of the Phase 1 flow with 5–6 users before wide release.
- [ ] R6 One-question CSAT after each resolved ticket (ships with CS5).

### Rollout

- Ship Phase 1 behind a remote flag; enable for internal/beta users first, then all users once CS5 is staffed (G2).
- Keep `app/feedback.tsx` working until tickets are live so no submissions are lost during the transition.
- Old app versions keep writing to `feedback`; dashboard must show both sources until they age out.

## Verification commands (planned only; not run)

Run the affected package scripts after implementation. The root package has no app scripts; commands below are documented from package manifests and are not evidence of passing checks:
- `cd cediwise-mobile-app && npm test -- --runInBand`
- `cd cediwise-mobile-app && npm run lint`
- `cd cediwise-dashboard && npm test && npm run lint` (CS5)

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
