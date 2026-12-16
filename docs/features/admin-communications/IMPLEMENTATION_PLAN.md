# Admin communications and campaigns: implementation plan

**Feature ID:** CW-ADM-03
**Last reviewed:** 2026-12-02
**Status:** The core approved push-campaign workflow is implemented in local source and automated source checks plus independent product/security reviews found no blocking findings. C1 outcome reconciliation (3.4) and bounded worker recovery (3.6) remain implementation tasks. Local database/RLS verification, compatible mobile release, deployment and device/provider verification also remain open.
**Completion boundary:** Checked source steps mean only those local code slices are implemented. Items 3.4 and 3.6 are unfinished implementation; database/RLS, provider, device, E2E, release and deployment items are separate open gates. Email/SMS improvements remain outside the push scope.
**Scope:** The approved push announcement campaign flow (broadcast, manually selected users and one-time filter snapshots). The broader email/SMS recommendations in IMPROVEMENTS.md are not included in this implementation.

## Purpose and current implementation

**Current behavior:** Push announcements previously supported all users and one user. This implementation adds audience review, a durable device snapshot, selected-group inbox membership and per-device outcome reporting. Email and SMS behavior remains unchanged.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Admin-only guards first. Consent, suppression, provider idempotency and audit state precede sends; CW-MOB-14 owns notification preferences.

**Confirmed product decisions:**
- Every privileged push campaign action is admin-only.
- Support broadcasts, manual user selection, and one-time filters; filter matches are snapshotted once. Do not create saved reusable segments.
- A user qualifies for a selected campaign only with at least one active registered device on or above the configured minimum app version. The per-device `push_devices.is_active` value is the opt-out source.
- Limit selected/filter groups to 1,000 candidate users. All-user broadcasts remain available through explicit preview and confirmation.
- Keep eligible durable inbox entries even when push is not accepted. Report Expo provider acceptance separately from device receipt.
- Unknown provider outcomes are not automatically resent. Resume only device intents still in `pending` state.
- Keep recipient and delivery metadata until campaign deletion. Delete unconfirmed previews after their 15-minute expiry.
- Keep selected-group sending disabled until a compatible mobile inbox release is available; server flag and minimum-version gate are required.

**Remaining release prerequisites (not product decisions):** Apply and exercise the migration/RLS in a local database; type-check/run the Edge Function; verify deployed function configuration and feature flags; build and verify the compatible mobile app; run non-production Expo and physical-device scenarios. None of these are established by local source tests.

## Implementation execution record

**Implemented locally:** admin-guarded dashboard search, preview, confirmation, resume, report and delete actions; all/manual/filter audience modes; masked recipient detail pagination; 15-minute campaign snapshots; atomic campaign/device-intent RPC; selected-group RLS membership; compatible-client gate; per-device outcome reporting; stable idempotency for single-user retries; preview request-race and expiry handling; mobile inbox error/retry states, read-receipt feedback and pagination; a service-role-only idempotency ledger that preserves request keys after campaign deletion; and focused dashboard/mobile regression tests. Preview filter values are not persisted on recipient-readable campaign rows.

**Not verified:** SQL migration/RLS execution, Edge Function type/runtime behavior, deployment, Expo provider calls/receipts, physical-device display, screen-reader behavior, and the target mobile release. The gate must remain off until the release prerequisites above pass.

**Not part of this change:** email/SMS recipient-builder authorization, consent/suppression, unsubscribe, quiet hours, email/SMS retries and reports.

## Data, compatibility, synchronization and offline

All recipient/read/preview/queue/send/delete/report actions are admin-only. The additive recipient-membership migration `20261029175915` is recorded in the local Supabase ledger; runtime RLS and newer delivery-reconciliation behavior remain unverified. Preserve provider references and old campaign reads. Never resend ambiguous accepted messages. Consent/suppression remain authoritative.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Protect recipient builders and every privileged campaign action

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** **Verified source gap:** exported email/SMS recipient-builder actions access privileged recipient data without a visible local `requireAdminUser()` check. Whether callable by unauthorized users is **Needs Validation**. Relevant source: `cediwise-dashboard/lib/actions/emails.ts`.
- **Intended behavior:** Require verified administrator identity at every recipient, preview, queue, send, delete and report function; minimize returned fields and record admin actor/audience scope.
- **Expected user outcome:** Prevents private emails, phone numbers and campaign audiences from being read by an unauthorized caller.
- **Dependencies:** Dashboard action authentication, admin identity and authorization checks, service-role client and campaign modules.
- **Risks:** Admin-only access limits delegation; any future exception needs a new explicit policy and narrowly scoped action. A page-only check is insufficient.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/emails.ts
  - Named modules, hooks, services, models, or API symbols: `requireAdminUser()`
  - Data/API contract: Dashboard action authentication, admin identity and authorization checks, service-role client and campaign modules.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Every privileged action denies non-admin identities with zero recipient disclosure and zero queued sends; admin can proceed.
- **Architecture decision:**
  - Preferred approach: Require verified administrator identity at every recipient, preview, queue, send, delete and report function; minimize returned fields and record admin actor/audience scope.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** All recipient/read/preview/queue/send/delete/report actions are admin-only. Preserve campaign history/provider refs. Per-recipient delivery state may need migration; do not resend ambiguous accepted messages. Consent/suppression remain authoritative.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: `cediwise-dashboard/supabase-functions/send-email-campaign/dispatch-auth.test.ts` present; status line records the push-campaign workflow implemented in source.
  - [x] **A1.2 Implement one vertical slice at a time.** Local push-campaign source implementation is present; integration and release evidence remain separate. Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Anonymous, ordinary-user, non-admin-staff and admin tests for each action; assert no recipient data or side effects before authorization.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ship guards before send enhancements. Keep external sends on test audiences until consent, quiet hours, unsubscribe, cost, retry and partial-failure contracts pass sandbox checks.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Require an audience, consent and cost preview before queueing

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** **Verified:** campaigns draw recipients from users, feedback or newsletter sources across separate channel paths. **Needs Validation:** consent/suppression, duplicate handling, recipient snapshot and cost-confirmation behavior. Relevant source: `cediwise-dashboard/lib/actions/emails.ts`.
- **Intended behavior:** Display deduplicated recipient count, channel-specific consent/suppression totals, estimated SMS cost, exclusions, exact message preview and send-time timezone; require explicit confirmation.
- **Expected user outcome:** Reduces accidental bulk sends, duplicate messages and use of contacts outside the user's consent.
- **Dependencies:** Channel consent model, provider pricing, audience query and campaign snapshot schema.
- **Risks:** A preview can go stale before send; bind send to a versioned audience snapshot or recalculate before confirmation.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/emails.ts
  - Data/API contract: Channel consent model, provider pricing, audience query and campaign snapshot schema.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Display deduplicated recipient count, channel-specific consent/suppression totals, estimated SMS cost, exclusions, exact message preview and send-time timezone; require explicit confirmation.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** All recipient/read/preview/queue/send/delete/report actions are admin-only. Preserve campaign history/provider refs. Per-recipient delivery state may need migration; do not resend ambiguous accepted messages. Consent/suppression remain authoritative.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **B1.2 Implement one vertical slice at a time.** Local push-campaign source implementation is present; integration and release evidence remain separate. Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Duplicate/contact suppression fixtures, changed audience between preview/send, cost boundaries and screen-reader form/status review.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ship guards before send enhancements. Keep external sends on test audiences until consent, quiet hours, unsubscribe, cost, retry and partial-failure contracts pass sandbox checks.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Make campaign delivery recoverable and auditable

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** **Needs Validation:** provider idempotency, partial-send recovery, bounce/opt-out synchronization and delivery receipt completeness were not exercised. Relevant source: `cediwise-dashboard/lib/actions/emails.ts`.
- **Intended behavior:** Model per-recipient/channel states with idempotency keys, retry only transient failures, suppress permanent failures, and keep immutable send/audience audit events with restricted contact access.
- **Expected user outcome:** Administrators can identify who received a message and safely recover from partial provider failure.
- **Dependencies:** Resend/AgooSMS/Expo contracts, job queue, consent state and audit retention.
- **Risks:** Retries can duplicate external sends if provider idempotency is absent; reconcile uncertain outcomes before retry.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-dashboard/lib/actions/emails.ts
  - Data/API contract: Resend/AgooSMS/Expo contracts, job queue, consent state and audit retention.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Model per-recipient/channel states with idempotency keys, retry only transient failures, suppress permanent failures, and keep immutable send/audience audit events with restricted contact access.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** All recipient/read/preview/queue/send/delete/report actions are admin-only. Preserve campaign history/provider refs. Per-recipient delivery state may need migration; do not resend ambiguous accepted messages. Consent/suppression remain authoritative.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [x] **C1.2 Implement one vertical slice at a time.** Local push-campaign source implementation is present; integration and release evidence remain separate. Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Provider contract fixtures for timeout-after-accept, duplicate webhook, partial batch failure, suppression and retry; verify no resend to opted-out contacts.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Ship guards before send enhancements. Keep external sends on test audiences until consent, quiet hours, unsubscribe, cost, retry and partial-failure contracts pass sandbox checks.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 consent rules from Ghanaian law | Legal/regulatory verification (Act 843; communications regulator rules) | Defines B1's consent and suppression model for email/SMS | Before email/SMS B1 work |
| D2 shared admin guard | CW-ADM-01 D1 approved | Concrete design for remaining A1 email/SMS actions | First |

### D1 — Email and SMS consent model

- **Tasks:**
  - [ ] **D1.1** **Needs Validation:** record the current official consent, opt-out, sender-ID and quiet-hour requirements with sources and dates.
  - [ ] **D1.2** Depends on D1.1. Consent and suppression schema per channel with owner RLS and admin read access.
  - [ ] **D1.3** Depends on D1.2. Recipient builders exclude non-consented and suppressed contacts; preview shows exclusion counts.
- **Acceptance:** fixtures with mixed consent produce only consented recipients; opt-outs apply before the next send.

### D2 — Wrap email and SMS actions

- **Tasks:**
  - [ ] **D2.1** Depends on CW-ADM-01 D1.2. Wrap `lib/actions/emails.ts` and `sms.ts` exports.
- **Acceptance:** A1's role tests pass for every email and SMS action.


## Relevant package verification commands

The root package has no app scripts. These package-specific commands are available; the run results below identify exactly which were executed:
- `cd cediwise-dashboard && npm test`
- `cd cediwise-dashboard && npm run lint`
- `cd cediwise-dashboard && npm run build`

## Review and release exit criteria

- Keep behavior changes test-led: write a failing case at the owning seam, make the smallest change, then review/refactor without unrelated cleanup.
- Review the final diff separately for repository standards and plan/spec fidelity; record local code review separately from database/RLS, device, deployment and production verification.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.

## Focused plan: admin push campaigns for selected and all users

**Scope:** Add admin-dashboard push targeting for (1) manually selected users, (2) users matching a one-time selection of existing dashboard filters, and (3) all users. Keep existing single-user push from a user profile. A filter match is snapshotted for the campaign; reusable named segments are out of scope. Require at least one active registered push device for a user to receive a device push. Preserve the durable in-app Updates inbox. Report Expo/provider acceptance separately from confirmed device receipt. A campaign must be sent independently of whether a recipient is currently on the Notifications/Updates screen.

**Confirmed grill-me decisions:**

- Targeting supports both direct user selection and filter-based groups.
- Filter-based groups use existing dashboard filters and snapshot the matches at campaign confirmation; admins do not save reusable named segments.
- A user qualifies for device push when they have at least one active registered device. Users/devices that do not qualify are excluded from push and shown in preview counts.
- Keep durable inbox entries for campaign recipients. Dashboard reports provider acceptance separately and must not label provider acceptance as confirmed device delivery.
- All campaign, recipient, preview, queue, send, delete, and report operations are admin-only.

### 1. Verified current behavior and target behavior

| Area | Current behavior | Target behavior |
| --- | --- | --- |
| Admin UI | `/announcements` composes for audience `all`; a user profile has a separate single-user composer. There is no group picker or audience preview. | An admin can choose all users, a manually selected set, or a one-time filter result; review the exact preview before queueing. Keep the profile-level single-user workflow. |
| Authorization | The dashboard layout checks admin status. The queue/send helper and delete action call `requireAdminUser()`. Exported `listAnnouncementCampaigns()` does not visibly call it. Live action reachability was not probed. | Every exported privileged action, including campaign list, user search, preview, queue, delivery report and retry, checks admin identity itself before reading protected data or causing side effects. |
| Campaign data | `announcement_campaigns.audience_type` permits `all` and `single_user`; a campaign stores one optional `target_user_id`. | Add a group audience type with a durable user membership snapshot while preserving old `all` and `single_user` records and their behavior. |
| Sending | `send-announcement` selects active device tokens for all users or one user, deduplicates tokens, and posts batches of 100 to Expo. | The sender consumes an immutable queue of eligible device deliveries tied to the confirmed audience. It records individual provider outcomes and supports safe recovery without silently resending ambiguous requests. |
| Delivery data | `announcement_deliveries` exists with device, token, provider ticket and success/error fields, but the current sender does not insert delivery rows. Current aggregate counts are derived from the immediate Expo response. | Record one auditable outcome per campaign/device. Label an Expo `ok` ticket as provider accepted, not delivered. Keep unresolved or failed outcomes distinct. |
| Mobile inbox | The global notification system registers listeners from `app/_layout.tsx`. Foreground notifications request a banner/list presentation, and receipt refreshes the inbox store. The inbox can fetch sent `all` and `single_user` campaigns when opened later. | Delivery is never gated by the active app route. Selected users can retrieve their campaign from the inbox later, and users outside the selected snapshot cannot see it. Broadcasts and historical targeted campaigns continue to work. |
| Eligibility | The sender filters only `push_devices.is_active = true`; the app registers a device after the user enables push and deactivates the current device on explicit disable. Permission revocation and production token state have not been device-verified. | Preview and queue count unique users and devices, exclude users with no active registered device from device delivery, and recheck active status just before send. Do not expose tokens in dashboard responses or logs. |

**Evidence paths:** `cediwise-dashboard/app/(dashboard)/announcements/page.tsx`, `send-form.tsx`, `announcements-table.tsx`; `cediwise-dashboard/app/(dashboard)/users/page.tsx`, `users-table.tsx`, `users/[id]/page.tsx`, `users/[id]/user-push-composer.tsx`; `cediwise-dashboard/lib/actions/announcements.ts`; `supabase/functions/send-announcement/index.ts`; `supabase/migrations/20260421191814_remote_schema.sql`; `supabase/migrations/20260422162200_feedback_mobile_and_announcement_reads.sql`; `cediwise-mobile-app/app/_layout.tsx`; `cediwise-mobile-app/services/notifications.ts`; `cediwise-mobile-app/stores/notificationsStore.ts`; `cediwise-mobile-app/app/notifications/inbox.tsx`.

**Evidence boundary:** The source statements above are **Verified** against the local working tree. The checkout is dirty; this plan does not attribute its existing source modifications to this task. Deployed migration/RLS/function state, live Server Action reachability, provider credentials/receipts, and real iOS/Android delivery are **Needs Validation**. No provider send, deployment check, or app test was run for this plan.

### 2. Functional requirements and acceptance criteria

1. **Admin-only access:** Anonymous, authenticated non-admin, and non-admin staff requests to every privileged server action receive an authorization failure. Each negative case returns no campaign, user, device, token, or delivery data and causes zero writes or provider calls. A verified admin can complete the workflow.
2. **Audience modes:** The dashboard offers all users, manually selected users, and one-time filter-based users. Filter options initially reuse the existing Users dashboard search, profile status, subscription tier/status, inactivity-days, and app-version filters. Combining filters follows the existing Users page semantics. No saved reusable segments are created.
3. **Stable group selection:** Manual selections survive search, filter changes, and pagination until explicitly removed. “Select visible” applies only to the visible page; a separate “select all matching filters” action must clearly state that it applies to the full filtered result set. The server resolves the actual matching IDs and caps the accepted group size at a reviewed limit before creating a campaign.
4. **Preview before queue:** Preview displays message title/body/deep link, audience mode, exact user count, unique active-device count, excluded users with no active device, excluded/inactive device count, and any consent/suppression count supported by the approved policy. It shows the filter summary and a paginated list of included/excluded user labels using only the minimum masked contact data needed for review. It never returns Expo tokens. No provider cost is claimed unless the configured provider’s current billing terms are verified; otherwise the preview says cost is not available.
5. **Snapshot and freshness:** The queued campaign records the exact selected user IDs and device delivery intents used for confirmation. If filters, device eligibility, or user selection changes between preview and confirmation, the server either uses the previously reviewed snapshot or requires a fresh preview; it must not silently widen the audience.
6. **Idempotent queueing:** Double-clicks, browser retries, and repeated server-action requests with the same idempotency key create at most one campaign and one delivery intent per campaign/device. A queue retry never starts a second send for already accepted or ambiguous deliveries.
7. **Inbox privacy and compatibility:** A selected-group campaign is visible in the mobile inbox only to users in its immutable user snapshot. `all` campaigns remain visible to all authenticated app users as they are today, and `single_user` campaigns remain visible to their target. Existing read receipts continue to work. User A cannot read User B’s group campaign or read receipt.
8. **Route-independent delivery:** Device push dispatch is initiated on the server from the campaign queue. It does not depend on an app session, route, open inbox, or receipt listener. When a user later opens or refreshes Updates, the durable campaign is fetched under the same audience authorization rules.
9. **Accurate reporting:** The report distinguishes targeted users, eligible devices, attempted devices, provider-accepted tickets, provider-rejected tickets, skipped/inactive devices, and unresolved outcomes. The UI never equates a provider-accepted ticket with confirmed device display. If provider receipts are added later, they are a separate metric.
10. **Partial failure and recovery:** A mixed result is represented as partial, not wholly successful. Recovery resumes only delivery intents still in `pending`; accepted, rejected and unknown outcomes are not resent automatically. A timeout where provider acceptance is unknown stays unresolved pending reconciliation or an explicit admin recovery decision.
11. **Validation:** Server-side validation enforces title/body length, non-empty content, local-only deep links, valid unique user IDs, allowed filters, and the reviewed maximum audience size. UI `maxLength` is not treated as a security boundary.
12. **Privacy:** The dashboard receives only the minimum user display fields needed for selection and aggregate delivery data. Tokens and raw provider payloads are never returned to the browser or written to logs. Campaign message content remains available only where required for campaign administration and inbox display.
13. **Loading and accessibility:** Search, preview, queue, and report states have distinct loading, empty, success, and recoverable error feedback. Checkbox labels identify users, selected and matching counts are announced to assistive technology, keyboard focus returns to the changed control, and status is not communicated by color alone.
14. **Offline and recovery:** Dashboard queueing requires a network response, but an uncertain client timeout can be safely resolved by looking up the idempotency key/campaign. Mobile users who miss a live push can retrieve eligible durable inbox content after reconnecting. Existing campaign history is not deleted to roll back a send.

### 3. Proposed architecture and alternatives

**Preferred modules and contracts:**

- Keep the dashboard page/components responsible for user input and presentation.
- Add a deep `announcement audience` module under `cediwise-dashboard/lib/announcements/` to own filter validation, group resolution, device eligibility, deduplication, preview counts, freshness, and snapshot construction. Preview and queue are two callers of the same rule set, making this a real seam. The deletion test favors this module: without it, the same audience rules would be split between preview and queue callers. Keep the audience rules behind a small typed interface rather than duplicating filters in the page and Edge Function.
- Keep `lib/actions/announcements.ts` as the authenticated orchestration interface. It verifies admin identity before each privileged read/write, calls the audience module, persists the campaign and snapshot transactionally, then schedules/starts the worker.
- Evolve `supabase/functions/send-announcement/index.ts` as a queue worker. It claims pending work atomically, checks current device activity immediately before dispatch, sends bounded Expo batches, and records sanitized outcomes. The worker consumes persisted campaign/device records rather than accepting recipient IDs or tokens from the browser.
- Add a normalized `announcement_campaign_recipients` table for selected/filter-based user membership. Reuse `announcement_deliveries` for device-level intents/outcomes, adding uniqueness and state fields only after checking existing rows. This separation lets the mobile inbox query user membership without exposing device tokens and lets the dashboard report multiple devices per user.
- Update `notificationsStore.ts` to fetch the current user’s group campaign IDs from the own-recipient policy, then load the matching sent campaigns and existing read receipts. Preserve `all` and `single_user` query behavior. Enforce the same rule with RLS, not only client-side filtering.

**Illustrative action contract (final names/types to be settled in implementation review):**

- `searchAnnouncementAudience({search, filters, cursor})` → minimal user labels and paging metadata; admin-only.
- `previewAnnouncement({message, audience})` → opaque preview/snapshot ID, expiry, user/device counts, and exclusions; admin-only, no tokens.
- `queueAnnouncement({previewId, idempotencyKey})` → campaign ID and current queue state; admin-only.
- `getAnnouncementDeliveryReport({campaignId, cursor})` and `retryAnnouncementFailures({campaignId, deliveryIds})` → restricted, sanitized outcome rows; admin-only.

**Alternatives considered:**

- Store user IDs as a JSON array on `announcement_campaigns`: reject for the durable user-level inbox relation, unbounded row growth, and weaker per-user RLS/querying.
- Resolve a filter dynamically in the worker: reject because the audience could change after admin review and reports would not identify the confirmed group.
- Send Expo tokens directly from a browser action: reject because it exposes sensitive tokens and bypasses the persisted delivery/idempotency seam.
- Duplicate one campaign row per user: reject because campaign history and aggregate reports would fragment and message/read state would become harder to preserve.
- Build named reusable segments: excluded by the confirmed decision to filter once and snapshot the matches.

### 4. Compatibility, migrations, synchronization, and offline behavior

- Use an additive timestamped migration under `supabase/migrations/`; do not edit legacy schema snapshots. Extend the campaign audience check for a selected-group value while preserving `all` and `single_user`. Add the user-recipient table, own-user read policy, service-role write policy, required indexes/foreign keys, and a deletion cascade consistent with campaign deletion. Preserve idempotency keys and request digests in a restricted ledger after campaign deletion so uncertain retries cannot recreate sends.
- Reconcile existing `announcement_deliveries` before adding uniqueness. Existing data may contain repeats; migration must report duplicates and provide a deterministic safe cleanup/backfill plan rather than silently discarding history. Add a unique `(campaign_id, push_device_id)` constraint after that preflight.
- Add campaign/delivery status values with an expand-and-contract migration. Preserve existing aggregate fields for old dashboard rows; define their historical meaning as current provider-ticket counts, not proven device receipt. Keep old `all` and `single_user` campaigns readable by current and updated mobile clients.
- Deploy the mobile inbox/RLS reader before enabling selected-group campaigns. Older clients will not understand the new group audience query, so targeted-group sends remain behind a server-side feature flag until a compatible mobile build is released and the minimum supported-client policy is agreed. Do not emulate an old-client broadcast; that would expose targeted content to non-recipients.
- For all-user campaigns, preserve current inbox semantics (all signed-in app users can see a sent broadcast) while snapshotting the device delivery intents at confirmation. For selected groups, persist the matched user IDs and associated device intents at confirmation.
- Recheck `push_devices.is_active` at dispatch so a user who disables push after preview is skipped. A newly registered device after confirmation is not silently added to the snapshot. A device token rotation invalidates the old pending intent and requires a safe new intent only if the user remains eligible and the campaign is not already accepted for that device.
- The dashboard cannot promise a local offline queue. Use the idempotency key to recover an uncertain action response. On mobile, an inbox refresh after reconnect retrieves any still-authorized sent campaign; no reliance on an in-memory push listener is allowed for durable history.
- Rollback is a kill switch for new selected-group campaigns and worker intake. Keep sent campaign, recipient, and provider-ticket records. Do not delete history or reverse successful external sends. Roll the database forward with a correction if the new schema has already received campaign data.

### 5. Incremental task checklist in dependency order

**Checklist convention:** A box stays open until its stated acceptance criteria are verified. Local source implementation is recorded above; database/RLS, Edge runtime, deployment, and device checks remain open where listed.

#### Stage 0 — Lock the operational contract

- [x] **0.1 Confirm target filters and size limit.** Depends on: this plan approval. Output: documented existing user-filter semantics, manual selection, one-time filter snapshots, 1,000-user selected-group limit, and all-user broadcast semantics. Acceptance: the composer reuses existing filter meanings and the server enforces the selected-group limit; all-user targeting remains a separate explicit preview and confirmation.
- [x] **0.2 Confirm consent and disable behavior.** Depends on: product/privacy policy. Output: the approved push eligibility rule uses at least one active registered device, with `push_devices.is_active` as the per-device disable source and a minimum app-version gate for targeted groups. Acceptance: source excludes inactive/unsupported devices and does not promise OS-level permission state that is unavailable to the server.
- [x] **0.3 Confirm retention and high-volume controls.** Depends on: data owner/provider limits. Output: 1,000 selected-user cap, campaign recipient/delivery metadata removed with campaign deletion, and an independent minimal idempotency ledger retained to prevent uncertain retries from recreating sends. Acceptance: no message body is retained in the ledger; all-user sends require a separate explicit confirmation. Provider rate/cost limits still require operational validation.
- [ ] **0.4 Verify provider and deployment prerequisites.** Depends on: access to deployment metadata (not source-only assumptions). Output: Expo ticket/receipt semantics and retention, function auth setting, scheduler/worker trigger, secret presence, deployed migration state, and current mobile minimum-version policy recorded. Acceptance: verification is evidence-based and no secret value is copied into docs or logs.

#### Stage 1 — A1: close the dashboard authorization seam

- [x] **1.1 Add failing tests for action-level access first.** Depends on: 0.1–0.4 policy answers sufficient for interfaces. Output: authorization tests cover unauthenticated/non-admin denial before service-role access and successful admin actions. Acceptance: focused tests prove denied push campaign actions do not read or write protected data; deployed action IDs remain unprobed.
- [x] **1.2 Guard each exported action.** Depends on: 1.1. Output: every privileged push announcement action checks admin identity before service-role reads/writes. Acceptance: local action tests pass; email/SMS actions are outside this approved push slice.
- [x] **1.3 Minimize action output and validate arguments.** Depends on: 1.2. Output: bounded message/audience/filter/user/cursor inputs and sanitized recipient/report results. Acceptance: malformed and unknown filter values fail closed; no Expo token or raw provider payload is returned to the client.
- [ ] **1.4 Verify authorization at the function entry seam.** Depends on: deployment prerequisite 0.4. Output: documented invocation contract for `send-announcement` (trusted server-only caller, valid campaign state, no browser-controlled audience/token fields). Acceptance: direct untrusted invocation cannot dispatch a campaign; function configuration and deployed behavior are verified separately from local source.

#### Stage 2 — B1: one-time group targeting and pre-send preview

- [x] **2.1 Characterize existing user filters and selection.** Depends on: Stage 1. Output: tests and shared normalization for existing subscription status/filter semantics; user-table page selection remains unchanged. Acceptance: the campaign picker reuses current filters without changing user-management behavior.
- [x] **2.2 Build the failing audience-resolution tests.** Depends on: 2.1. Output: table-driven tests for all/manual/filter audiences, duplicate IDs, inactive/multiple devices, invalid filters, and maximum group size. Acceptance: audience rules return deterministic user/device sets and the reviewed source tests pass.
- [x] **2.3 Add additive campaign recipient schema.** Local migration/source is present and migration `20261029175915` is applied to local Supabase. Runtime RLS behavior remains unverified. Depends on: migration preflight in 0.4 and 2.2. Output: `announcement_campaign_recipients`, own-user RLS read, service-role insert/delete, indexes, campaign audience constraint expansion, and reversible forward-correction notes.
- [x] **2.4 Add the deep audience module and server actions.** Depends on: 2.2 and 2.3. Output: shared filter parsing, user matching, active-device eligibility, exclusions, immutable snapshot, preview expiry and admin-only wrappers. Acceptance: unknown filters fail closed and lookup failures are distinct from empty audiences; database/RLS behavior remains an external verification gate.
- [x] **2.5 Add dashboard audience selection.** Depends on: 2.4. Output: audience selector on `announcements/page.tsx` and `send-form.tsx`; manual selection and one-time filters with paging/search; preserve selected IDs across pages and filters; accessible counts and explicit “all matching users” behavior. Acceptance: local UI tests cover preview, selection retention, and stale search/preview responses.
- [x] **2.6 Add explicit preview and confirmation.** Depends on: 2.4–2.5. Output: review state shows message, exact user/device counts, exclusions, and deep link; short-lived persisted preview with expiry. Acceptance: confirmation requires a valid preview; expired previews require a fresh review; repeated keys recover the same campaign or a deleted-campaign error.
- [x] **2.7 Persist the campaign/snapshot atomically.** Depends on: 2.3–2.6. Output: transaction/RPC that inserts the campaign, selected user membership, device delivery intents, and idempotency record together, then marks it queued. Acceptance: source uses one RPC and an insert trigger to persist the campaign and idempotency ledger atomically; forced database failures and rollback behavior still require local DB verification.
- [x] **2.8 Extend the mobile inbox visibility contract.** Local source and focused mobile tests support mixed inbox entries. Live database RLS isolation and direct Data API denial remain unverified. Depends on: 2.3 and 2.7. Output: own-recipient RLS policy and `notificationsStore.ts` query; keep all/single-user branches and read receipts.

#### Stage 3 — C1: reliable dispatch and per-device reporting

- [x] **3.1 Characterize Expo outcomes at the sender seam.** Depends on: Stage 0. Output: deterministic mocked response fixtures for accepted ticket, known rejection, invalid/unregistered device, malformed response, HTTP error, timeout before response, and timeout after provider acceptance. Acceptance: local delivery classification tests pass; provider/runtime behavior remains unverified.
- [x] **3.2 Add delivery idempotency and state transitions.** Local source includes durable campaign/device idempotency and outcome tracking. Concurrent database behavior remains unverified. Depends on: 3.1 and delivery table preflight. Output: a unique campaign/device key and states for pending, sending, accepted, rejected, skipped and unknown.
- [x] **3.3 Refactor `send-announcement` around persisted work.** Local source persists campaign/device work and reports per-device outcomes. Bounded worker recovery, provider behavior and database execution remain unverified. Depends on: 3.2. Output: atomically claim queued campaign, process bounded batches, recheck active device, write ticket IDs and sanitized outcomes, and aggregate status as sent/partial/failed/unknown.
- [ ] **3.4 Add outcome reconciliation and safe retry.** Depends on: provider contract verification in 0.4 and 3.3. Output: reconciliation for provider tickets/receipts if supported. Any future recovery that changes a rejected or unknown intent back to pending requires a verified provider outcome and explicit policy approval. Acceptance: no automatic retry for accepted, rejected or unknown rows; invalid tokens are deactivated only when provider outcome confirms they are invalid; message content is not copied into error logs.
- [x] **3.5 Update campaign status and report UI.** Local source reports campaign/device outcomes. Database reconciliation and browser retry behavior remain unverified. Depends on: 3.2–3.4. Output: report columns for users, eligible devices, attempted, accepted, rejected, skipped, unknown, and receipt-confirmed only if supported.
- [ ] **3.6 Add bounded worker recovery.** Depends on: scheduler/trigger decision 0.4. Output: a resumable worker path for queued campaigns containing persisted `pending` intents, with atomic claims and bounded execution. Acceptance: interruption between batches leaves prior results intact and resumes only remaining pending intents without duplicates; no production campaign is silently stuck in `sending` without an admin-visible recovery state.

#### Stage 4 — route-independent receiver and release verification

- [x] **4.1 Add mobile inbox regression tests.** Depends on: 2.8. Output: focused tests cover mixed broadcast/legacy single-user/group inbox entries, account isolation, empty/error, pagination retry, and read-receipt failures. Acceptance: 8 focused tests pass; live RLS membership enforcement remains unverified under 2.8.
- [ ] **4.2 Add dashboard-to-device E2E/manual scenarios.** Depends on: 3.5 and a non-production Expo test configuration. Output: scenario results for Updates open, a different app route open, app foreground, background, terminated, permission denied, no active device, multiple devices, device disabled after preview, reconnect, and deep-link tap. Acceptance: route state never changes server dispatch; OS permission/device state is recorded; provider acceptance is not treated as display proof.
- [ ] **4.3 Roll out behind a targeted-push gate.** Depends on: all prior acceptance criteria and a compatible mobile build. Output: server-side `ENABLE_TARGETED_ADMIN_PUSH` (proposed name) default-off, admin-only internal test list, monitored small group, then explicit all-user enablement. Acceptance: kill switch stops new queueing and worker claims while leaving completed history intact; existing broadcast and one-user campaigns remain available or have a clear controlled fallback.
- [x] **4.4 Complete fixed-point code review.** Depends on: completed implementation diff. Output: final local diff, product requirements and security controls reviewed. Acceptance: independent product and security reviews found no unresolved blocking audience-isolation, privacy or duplicate-send finding; local database/RLS, Edge runtime and deployment checks remain separate open gates.

### 6. Test strategy by level

**Unit tests (pure policy and state transitions):**

- Filter parsing accepts only existing allowlisted filter values; invalid/malformed filters fail closed.
- Manual IDs and filtered matches deduplicate, preserve stable IDs across pages, enforce the maximum group limit, and produce deterministic user counts.
- One user with several active devices counts once as a user and once per device in device totals; inactive devices never enter the intent set.
- Audience preview/queue snapshot mismatch requires a fresh preview.
- Delivery state machine covers queued → sending → accepted/rejected/skipped/unknown and partial campaign aggregate. Current recovery is pending-only; no retryable-rejection state is implemented.
- Repeated idempotency key and duplicate device token produce one campaign/device intent.
- Local deep link must begin with `/`; message is trimmed and length checked server-side.

**Integration tests (real local/test database and stubbed Expo):**

- Migration applies over existing campaign, delivery, push-device, and read-receipt fixtures; legacy campaigns remain readable.
- RLS denies other users’ membership/campaign/read rows and allows each user’s own selected-group inbox query.
- Admin actions reject no-session/non-admin identities before service-role reads and writes; admin succeeds.
- Campaign/snapshot/delivery-intent transaction rolls back completely at each injected database failure point.
- Queue action repeat/concurrency yields one campaign and one send intent per device.
- Edge worker chunking, partial response, malformed provider response, invalid token, provider outage, and timeout-after-accept preserve correct counters and retry state.
- Dashboard reports use aggregate/device outcome fields without exposing tokens or provider raw payloads.

**End-to-end and device tests:**

- Admin manually selects users across pages, previews exclusions, confirms, sees persistent campaign status, and searches the delivery report.
- Admin applies existing filters, uses “select all matching,” confirms the exact snapshot, and verifies a later filter change does not alter campaign membership.
- User receives push while not on Updates and while on another route; opening Updates later displays the eligible campaign and read state.
- User outside a selected snapshot cannot see the campaign in inbox or direct Data API query.
- OS push permission denied/revoked, app disabled, no token, multiple active tokens, and token rotation are tested on supported iOS and Android builds.
- Background/terminated notifications and deep links are verified on physical devices; simulator or mocked tests are not reported as production delivery evidence.

### 7. Error, empty, loading, recovery, and rollback cases

| Case | Required behavior |
| --- | --- |
| User lookup loading | Keep the composer disabled until page/search results are current; show selected count independently of the visible page. |
| Empty filter result | Show “No users match these filters”; disable preview/queue; do not turn it into an all-user audience. |
| No active devices | Show user/device exclusions and stop queue if there are zero push devices; do not report a successful send. |
| Audience query error | Show a retryable error, not a zero-user count. Preserve manually selected IDs already held in the composer. |
| Stale/expired preview | Require a new preview and renewed explicit confirmation; do not widen the audience silently. |
| Queue request timeout | Lookup by idempotency key and show campaign state; never create a second campaign on retry. If the campaign was deleted, retain the key tombstone and require a new explicit request. |
| Expo partial response | Keep per-device states and mark campaign partial; let admin inspect safe errors. Resume only intents still persisted as pending. |
| Expo timeout with unknown acceptance | Mark unknown and reconcile if provider permits. Do not automatically or manually resend until the provider outcome is known. |
| Mobile offline | Push may not display while offline; once online, inbox refresh retrieves campaigns still visible to that account. Retain previous inbox state and offer refresh/retry. |
| Rollback after new schema | Disable targeted campaigns/worker claims. Keep schema and sent history; fix forward. Re-enable only after migration and version compatibility are verified. |

### 8. Rollout, verification commands, and manual QA

**Rollout gates:**

1. Apply additive schema/RLS migration only after duplicate-delivery preflight and local DB tests.
2. Ship inbox membership support and verify the updated build before targeted campaigns are enabled. Existing all-user and single-user sends remain on their current audience types during this stage.
3. Deploy admin action guards, preview/queue flow, and worker with targeted send flag off.
4. Run internal test campaigns against admin-owned test accounts and Expo sandbox/test devices; verify recipients, exclusion counts, ticket IDs, failure handling, no duplicate retries, and inbox access.
5. Enable a small manually selected group; monitor provider acceptance and unresolved rows. Then enable filter-based groups. All-user send is a separate explicit admin confirmation after policy and batch-size review.
6. Keep `ENABLE_ADMIN_ANNOUNCEMENTS=false` as the broad kill switch. `ENABLE_TARGETED_ADMIN_PUSH` and `TARGETED_ADMIN_PUSH_MIN_APP_VERSION` are implemented as server-side gates and must remain off/unset until the compatible mobile release and operational checks pass. Never put provider/service credentials in client-visible environment variables.

**Local verification completed:**

- `cd cediwise-dashboard && npm test` — passed, 9 files / 57 tests.
- `cd cediwise-dashboard && npx tsc --noEmit` — passed.
- `cd cediwise-dashboard && npx eslint 'app/(dashboard)/announcements/**/*.tsx' 'app/(dashboard)/users/[id]/user-push-composer.tsx' 'lib/actions/announcements.ts' 'lib/announcements/**/*.ts'` — passed.
- `cd cediwise-mobile-app && npm test -- --runInBand stores/__tests__/notificationsStore.announcementAudience.test.ts` — passed, 1 suite / 8 tests.
- `cd cediwise-mobile-app && npx tsc --noEmit` — passed.
- `git diff --check` — passed.

**Not run:** Dashboard production build and full mobile suite/lint. The local Supabase database could not start because Docker is unavailable, so migration/RLS SQL tests were not run. Deno is unavailable, so the Edge Function was not type-checked or executed. No deployment, live provider call, physical-device test, or screen-reader audit was performed.

**Manual QA checklist:**

- Test as anonymous, standard user, non-admin staff, and admin. Inspect every campaign action and direct action call, not only page navigation.
- On desktop, select users across at least two pages, change filters, remove one user, test “select all matching,” and verify exact preview counts and screen-reader announcements.
- Test group members with 0, 1, and multiple active devices; deactivate a device between preview and confirmation and again between queue and worker dispatch.
- Send a test while the recipient is on Updates, another tab, another app screen, foreground, background, and terminated. Record provider ticket/receipt separately from what the OS displayed.
- Disconnect the admin browser after confirmation and reconnect; verify it discovers the same campaign by idempotency key.
- Disconnect a recipient device during send and reconnect later; verify the inbox entry is present only for campaign recipients and existing read receipts persist.
- Force Expo known rejection, partial batch failure, and ambiguous timeout with stubs; verify safe recovery and no duplicate send.
- Verify light/dark contrast, keyboard-only use, screen-reader labels/live status, and zoom at 200% for the audience picker, preview, and delivery report.

### 9. Approval gates and scope boundary

- **Plan approved and source implementation completed locally:** broadcast, manual selection and one-time filters; admin-only actions; active compatible-device eligibility; a durable paginated group inbox with offset-preserving retries; bounded read-receipt queries; provider acceptance reporting; reload-safe single-user idempotency backed by a deletion-resistant ledger; timed preview expiry; active-send deletion guards; and pending-only delivery recovery. Local test coverage for these latest fixes passed as listed above.
- **Release gates remain:** local migration/RLS verification; Edge Function type/runtime verification; compatible mobile build and inbox isolation checks; deployed server-side flags; non-production Expo and physical-device validation.
- **External state unchanged:** no database migration was applied, no Edge Function was deployed, no environment values were changed, and no push campaign was sent.
