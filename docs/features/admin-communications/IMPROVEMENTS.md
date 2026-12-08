# CW-ADM-03 — Admin communications improvements

**Last reviewed:** 2026-11-25  
**Evidence basis:** `docs/features/admin-communications/CURRENT_STATE.md`; dashboard `announcements/`, `emails/`, `sms/`, `lib/actions/{announcements,emails,sms}.ts`, `supabase/functions/send-announcement/`, provider integrations and mobile notification store. Consent and provider delivery were not tested.

**Confirmed grill-me decision (2026-10-28):** Every privileged campaign and recipient action is admin-only; no non-admin staff role is authorized by the current requirement.

## Implementation status (2026-10-29)

The push campaign slice now has local source changes for admin-only campaign actions, all/manual/one-time-filter audiences, preview and confirmation, a persistent audience/device snapshot, mobile inbox membership and pagination, a default-off compatible-client gate, per-device provider outcome reporting, durable single-user retry keys across page reloads, timed preview expiry, deletion guards for active sends, and a service-role-only idempotency ledger that survives campaign deletion. Pagination retries preserve offsets and read-receipt queries are bounded to the current page. Migration/RLS execution, Edge runtime, deployment, provider calls and real device behavior remain unverified. Email and SMS recommendations below were not implemented in this push-focused change.

## A. Fix existing defects

### A1. Protect recipient builders and every privileged campaign action — P1

**Status:** Push campaign actions were updated with explicit admin guards. Email and SMS recipient-builder actions from the evidence below remain outstanding.

- **Evidence:** **Verified source gap:** exported email/SMS recipient-builder actions access privileged recipient data without a visible local `requireAdminUser()` check. Whether callable by unauthorized users is **Needs Validation**. Relevant source: `cediwise-dashboard/lib/actions/emails.ts`.
- **User benefit:** Prevents private emails, phone numbers and campaign audiences from being read by an unauthorized caller.
- **Approach:** Require verified administrator identity at every recipient, preview, queue, send, delete and report function; minimize returned fields and record admin actor/audience scope.
- **Complexity:** M.
- **Dependencies:** Dashboard action authentication, admin identity and authorization checks, service-role client and campaign modules.
- **Risks:** Admin-only access limits delegation; any future exception needs a new explicit policy and narrowly scoped action. A page-only check is insufficient.
- **Test strategy:** Anonymous, ordinary-user, non-admin-staff and admin tests for each action; assert no recipient data or side effects before authorization.
- **Priority:** P1; escalate to P0 if an unauthorized caller can read recipients or queue messages.

## B. Refine existing capabilities and workflows

### B1. Require an audience, consent and cost preview before queueing — P1

**Status:** Push announcements now require a masked audience/device preview and explicit confirmation. Channel consent, suppression, email/SMS cost and send-time rules remain outstanding.

- **Evidence:** **Verified:** campaigns draw recipients from users, feedback or newsletter sources across separate channel paths. **Needs Validation:** consent/suppression, duplicate handling, recipient snapshot and cost-confirmation behavior. Relevant source: `cediwise-dashboard/lib/actions/emails.ts`.
- **User benefit:** Reduces accidental bulk sends, duplicate messages and use of contacts outside the user's consent.
- **Approach:** Display deduplicated recipient count, channel-specific consent/suppression totals, estimated SMS cost, exclusions, exact message preview and send-time timezone; require explicit confirmation.
- **Complexity:** M.
- **Dependencies:** Channel consent model, provider pricing, audience query and campaign snapshot schema.
- **Risks:** A preview can go stale before send; bind send to a versioned audience snapshot or recalculate before confirmation.
- **Test strategy:** Duplicate/contact suppression fixtures, changed audience between preview/send, cost boundaries and screen-reader form/status review.
- **Priority:** P1.

## C. Add high-value enhancements

### C1. Make campaign delivery recoverable and auditable — P2

**Status:** Push delivery records per-device outcomes, distinguishes accepted/rejected/skipped/unknown, and resumes only pending intents. Single-user retries reuse a content-bound key across reloads; Expo receipt reconciliation and email/SMS recovery remain outstanding.

- **Evidence:** **Needs Validation:** provider idempotency, partial-send recovery, bounce/opt-out synchronization and delivery receipt completeness were not exercised. Relevant source: `cediwise-dashboard/lib/actions/emails.ts`.
- **User benefit:** Administrators can identify who received a message and safely recover from partial provider failure.
- **Approach:** For push, keep per-device states and resume only pending intents; never automatically resend unknown or rejected outcomes. For email/SMS, define provider-specific idempotency and transient/permanent classifications before adding retry. Keep immutable send/audience audit events with restricted contact access.
- **Complexity:** L.
- **Dependencies:** Resend/AgooSMS/Expo contracts, job queue, consent state and audit retention.
- **Risks:** Retries can duplicate external sends if provider idempotency is absent; reconcile uncertain outcomes before retry.
- **Test strategy:** Push provider fixtures cover timeout-after-accept, partial batch failure and pending-only recovery. Email/SMS provider fixtures must cover duplicate webhook, consent/suppression, idempotency and approved retry behavior before those channels change.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Ground email and SMS consent rules in Ghanaian law and regulation

- **Alternative:** Define consent, suppression, sender-ID and quiet-hour rules against the Data Protection Act, 2012 (Act 843) and the communications regulator's rules on unsolicited messages and sender IDs. **Needs Validation:** confirm the current official requirements before encoding them.

### D2. Use the shared admin guard

- **Alternative:** Close A1 with the `adminAction()` wrapper and lint rule proposed in CW-ADM-01 D1 rather than per-module checks.

## Remaining requirements to resolve

- Define consent, quiet-hour and unsubscribe rules independently for email and SMS.
- Decide whether email/SMS sends require a second admin's approval or spend limits.
- Verify provider-specific retries, receipts and delivery semantics for each channel.

