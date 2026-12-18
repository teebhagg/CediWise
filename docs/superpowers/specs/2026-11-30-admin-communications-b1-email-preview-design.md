# Admin communications B1: email consent and preflight

**Date:** 2026-11-30  
**Status:** Design draft; implementation not started  
**Scope:** Admin email preflight, consent eligibility, explicit confirmation, and single-use audience snapshot

## Goal

Before an admin queues an email, resolve and deduplicate its audience on the server, show consent eligibility and exclusions with the exact message, and bind confirmation to that message and recipient snapshot. Prevent campaigns from being created or dispatched from an expired, changed, or already-consumed preview.

## Existing behavior and evidence

- `newsletter_subscribers` records normalized email, `active` or `unsubscribed` status, `consented_at`, and unsubscribe timestamps. The sender rechecks this status immediately before sending newsletter recipients.
- Other email paths accept client-provided recipient addresses and queue the campaign immediately. There is no stored general marketing-email consent record.
- Feedback replies already carry a `sourceFeedbackId`; the server resolves the address from the feedback row.
- The email composer has a message-body preview, but no server-resolved recipient/consent summary or confirmation tied to the exact audience.
- The email sender runs immediately; there is no scheduled-send time to preview. SMS cost and timing rules are outside this email-only scope.

## Approved product direction

- This B1 slice changes email only. SMS actions and UI are left unchanged for now. The user's future SMS direction is MoMo subscriber alerts only; it is recorded as a separate deferred requirement.
- Treat `single`, `selected_users`, and `newsletter` email sends as marketing. Only addresses with an active `newsletter_subscribers` row are eligible. Account creation, feedback submission, and possession of an email address do not establish marketing consent.
- Treat `feedback_reply` as a one-to-one, non-promotional response to a specific submitted feedback item. Require `audienceType="feedback_reply"`, `source="app_feedback"`, and a valid `sourceFeedbackId` together; derive its sole recipient server-side from that feedback row.
- Existing active newsletter subscription is the only marketing consent evidence used in this slice. Do not add a general per-user email consent-capture workflow.
- Messages with unknown purpose fail closed as marketing. Existing active subscribers who unsubscribe after preview are suppressed by the existing send-time check.
- Do not encode SMS pricing or promotional-send-hour rules in this email change. Official Ghana regulations require prior consent for direct marketing by electronic mail or text; the NCA's 2021 notice states its earlier UEC guidelines were withdrawn. No legal classification beyond this product policy is asserted here.

## Design

### Preview generation

1. An admin-only preview action canonicalizes and validates the message, purpose, source, and audience inputs using server-side rules.
2. For `single` and `selected_users`, resolve known user IDs server-side. For manual email addresses, match normalized addresses to newsletter records. Include a marketing recipient only when an active newsletter row exists; associate the recipient with its `newsletter_subscriber_id` so the sender can recheck it.
3. For `newsletter`, resolve all active newsletter rows server-side. For `feedback_reply`, load the named feedback row and use its email as the only recipient.
4. Normalize and deduplicate email addresses. Report eligible recipients, duplicates, invalid addresses, missing consent, and unsubscribed addresses as distinct counts. Never convert an unavailable audience query into a valid zero-recipient preview.
5. Return the existing rendered-message preview plus a masked recipient sample, eligible count, exclusion counts, and a 15-minute expiry. Do not expose unmasked contact details beyond what the admin already entered or can access in the dashboard.

### Durable snapshot and confirmation

- Add a timestamped local migration draft for service-role-only preview state and a narrow RPC that atomically locks/consumes a preview, creates the campaign and recipient snapshot, and associates the resulting campaign ID.
- Persist only the minimum audience references needed to reproduce the preview (`newsletter_subscriber_id`, or the specific feedback ID), the admin actor, canonical message digest, audience digest, expiry, and consumed campaign reference. Do not persist message text in preview records.
- On confirmation, verify the authenticated admin, preview ownership, expiry, unchanged canonical message digest, and unchanged active recipient set. If consent or the audience changed, reject as stale and require a new preview.
- Make consumption single-use and idempotent: a repeated confirmation for a consumed preview returns the existing campaign ID and does not create another campaign or invoke the sender again.
- Keep the existing sender-side active-newsletter check as a final revocation guard.
- Expired preview state contains no email message text and is deleted opportunistically when new previews are created; no cron or new external service is introduced.

### UI

- Keep the existing exact email-body preview.
- Add a distinct audience preflight step with eligible and excluded counts/reasons, a masked sample, and the 15-minute expiry.
- Require a clear second confirmation before queueing. Any edit to audience, subject, body, CTA, purpose, or source invalidates the displayed preview.
- Distinguish loading, empty, query-error, stale, expired, queued, and dispatch-error states. Zero eligible recipients disables confirmation.
- Do not add an email-cost estimate or scheduled-send timezone; those are not applicable to the current immediate email workflow.

## Data flow and error behavior

```text
Admin composer -> preview action -> consent-filtered server audience -> temporary snapshot
       -> masked counts + exact message preview -> explicit confirmation
       -> atomic single-use consume + campaign/recipient rows -> existing email sender
       -> final newsletter status recheck -> provider
```

- Failed lookup, malformed inputs, zero eligible recipients, expired preview, changed message, changed audience, changed consent, unauthorized caller, or consumed preview must never dispatch a new campaign.
- If sender invocation times out after the campaign transaction, do not automatically dispatch again from a repeated confirmation. The campaign remains discoverable by its stored ID; provider recovery is C1 and remains out of scope.
- Preserve existing campaign and recipient history. No existing migration is edited, and no migration is applied in this work.

## Affected paths and contracts

- `cediwise-dashboard/components/emails/email-composer-dialog.tsx`
- `cediwise-dashboard/lib/actions/emails.ts`
- `cediwise-dashboard/supabase-functions/send-email-campaign/index.ts` (retain and regression-test its existing subscriber recheck; change only if required by the preview contract)
- A new timestamped migration under `supabase/migrations/` for the preview snapshot and atomic consume RPC
- Focused email action, preview-state, migration/RPC, and composer tests
- Update `docs/features/admin-communications/{CURRENT_STATE,IMPROVEMENTS,IMPLEMENTATION_PLAN}.md` after implementation evidence exists

## Acceptance criteria

1. All email campaign paths require a server preview and explicit confirmation before campaign creation/dispatch.
2. Marketing sends include only active newsletter subscribers. User IDs, feedback records, or supplied email strings do not imply marketing consent.
3. Feedback replies are restricted to one server-resolved feedback recipient and cannot be sent under a mismatched source/audience contract.
4. Preview shows accurate eligible and exclusion counts, exact message content, masked recipient sample, and expiry; query errors remain errors rather than zero counts.
5. Message/audience/consent changes invalidate confirmation. Expired and consumed previews cannot create a second campaign or dispatch.
6. Database tests verify RLS/grants, actor ownership, expiry, atomicity, stale-consent behavior, and duplicate confirmation. Dashboard tests cover allowed/denied identities, valid/empty/error audiences, and provider-dispatch count. Browser/accessibility QA covers the confirmation flow.
7. Existing campaign history and sender-side unsubscribe check continue to work. No SMS files, live database, provider account, or deployment configuration are changed.

## Risks and open verification

- This will exclude CediWise users without an active Money Brief subscription from generic promotional email flows. Transactional replies remain available only through the feedback reply path. This is intentionally conservative because the current database has no other marketing-consent evidence.
- Email template content remains admin-authored. The UI labels campaign purpose by route; it cannot automatically prove that a free-form message is non-promotional. The feedback path is limited to the source feedback record but administrators must keep its content responsive to that request.
- Local migration/RPC tests do not prove the deployed schema, edge function, or Resend delivery. No external apply, deployment, or real send is in scope.
- Applicable SMS promotional timing rules and CediWise's exact AgooSMS account price remain unverified and are excluded from B1.
