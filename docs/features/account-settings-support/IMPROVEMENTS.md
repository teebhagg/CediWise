# CW-MOB-16 — Account settings, support and sync improvements

**Last reviewed:** 2026-11-27 02:50 UTC  
**Evidence basis:** `docs/features/account-settings-support/CURRENT_STATE.md`; `cediwise-mobile-app/app/profile/index.tsx`, profile/settings routes, `contexts/AuthContext.tsx`, `utils/resetStoresOnLogout.ts`, queue/status UI, `supabase/functions/delete-account/` invocation, and `hooks/useUpdateCheck.ts` / `services/versionUpdatePolicy.ts`. The iOS startup gate was statically rechecked and exercised against Docker-local policy; server-side deletion completion and store behavior remain unverified.

## A. Fix existing defects

No source-confirmed settings-screen defect was identified in the reviewed state. Account deletion completion, queued-data handling and device-level cleanup remain **Needs Validation**; treat those as release-critical verification before claiming deletion is complete.

### A1. Define and verify the account-deletion completion contract — P1

- **Evidence:** **Verified:** the client invokes `delete-account` and performs local logout/reset. **Needs Validation:** remote cascade coverage, partial failure recovery and fate of queued writes after deletion. Relevant source: `cediwise-mobile-app/app/profile/index.tsx`.
- **User benefit:** Users can trust that a completed request removes or clearly explains retained account data.
- **Approach:** Make deletion idempotent; enumerate owned tables, storage objects, auth identity and pending queues; record a completion state and make the client distinguish request accepted from deletion completed.
- **Complexity:** L.
- **Dependencies:** `delete-account` Edge Function, canonical migrations/RLS, mobile queues, retention policy and support operations.
- **Risks:** Irreversible deletion and partial downstream failures; require identity confirmation, audit evidence and an explicit retry/manual-recovery policy.
- **Test strategy:** Database integration tests for every owned table/object, duplicate request, function timeout, queued offline mutations and account re-registration; verify no cross-user deletion.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Make local, queued and server-saved states consistent — P2

- **Evidence:** **Verified:** settings exposes pending/sync/retry queue state, while individual domains own separate queue/storage behavior; the UI already distinguishes some queue states. Relevant source: `cediwise-mobile-app/app/profile/index.tsx`.
- **User benefit:** Users know whether a change is safe across devices and what action to take after a sync failure.
- **Approach:** Use shared status language and show the last successful sync per domain, pending count, retry result and account identity; preserve each domain's own durability semantics.
- **Complexity:** M.
- **Dependencies:** Budget/SME/vault queues, connectivity state and profile support UI.
- **Risks:** A single global status can hide domain-specific failure; retain per-domain details and avoid reporting “synced” from connectivity alone.
- **Test strategy:** Offline edit, restart, reconnect, retry failure/success, account switch and stale-queue scenarios with UI assertions.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Provide a user-facing data export and deletion status center — P2

- **Evidence:** **Needs Validation:** the current state lists support and deletion request flows but no verified complete export/status contract. Relevant source: `cediwise-mobile-app/app/profile/index.tsx`.
- **User benefit:** Reduces support dependence and clarifies what personal financial data is retained or removed.
- **Approach:** Offer a privacy-reviewed export, request receipt, status/timestamp, completion notice and retention explanation; keep exported files scoped to the signed-in user.
- **Complexity:** L.
- **Dependencies:** Ownership queries, data-retention policy, account deletion, secure file sharing and support workflow.
- **Risks:** Exports contain sensitive financial records; protect transport, file lifetime and local sharing affordances.
- **Test strategy:** Ownership/authorization tests, export completeness fixtures, deletion lifecycle integration tests and accessibility review of request status.
- **Priority:** P2.

## D. Customer service (added 2026-11-25)

Source: [CUSTOMER_SERVICE_STRATEGY.md](CUSTOMER_SERVICE_STRATEGY.md). Evidence is static source review only; no ticket volume, analytics, or interviews were available. Ordered work is in `IMPLEMENTATION_PLAN.md` §CS.

| ID | Recommendation | Evidence | Priority | Effort |
|---|---|---|---|---|
| CS1 | Make replies reach phone-auth users | **Needs Validation:** `app/feedback.tsx:87` stores `user.email`; phone sign-in uses a synthetic `cediwise.phone` address (`utils/auth.ts:120`), and dashboard replies are email-only. | P0 | S |
| CS2 | Support tickets with status, reference number and in-app reply thread | **Verified:** `public.feedback` has no `user_id`, status, assignee or reply fields (`supabase/migrations/20260421191814_remote_schema.sql:608`). | P0 | L |
| CS3 | Auto-attach redacted diagnostics and optional screenshot | **Verified:** submit sends only version/platform. | P0 | M |
| CS4 | Queue support requests offline | **Verified:** `feedback.tsx` blocks submission when offline. | P0 | S |
| CS5 | Dashboard support queue with SLA metrics | **Verified:** dashboard feedback list has no status/assignment. | P0 | M |
| CS6 | In-context help sheets on high-confusion screens | **Inferred:** no help content found in the mobile app. | P1 | M |
| CS7 | Searchable Help/FAQ with search-before-submit | **Inferred:** as above. | P1 | M |
| CS8 | "Report this problem" from error states | **Verified:** `components/RootErrorBoundary.tsx` offers only "Try again". | P1 | S |
| CS9 | Satisfaction gate before store-review link | **Verified:** `app/profile/index.tsx:595` deep-links straight to the store. | P1 | S |
| CS10 | WhatsApp support channel tied to tickets | **Inferred** from market expectation; needs research and privacy review. | P2 | L |
| CS11 | AI chat answers from help content, hands off to a human | **Verified:** `ai-chat` exists; no handoff. | P2 | M |
| CS12 | Proactive known-issue notices and stuck-sync prompts | **Inferred.** | P2 | M |
| CS13 | Billing self-serve and priority billing category | **Inferred.** | P2 | M |

Sync-state wording (strategy S7) is covered by B1 above.

## Requirements to resolve

- What does “account deleted” mean for backups, statutory retention, analytics and already-exported data?
- Should local pending transactions be discarded, synced or explicitly resolved before deletion?
- Which support and export capabilities are promised to all users?

