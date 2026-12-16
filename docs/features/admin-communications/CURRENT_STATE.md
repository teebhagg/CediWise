# CW-ADM-03 — Admin communications and campaigns

**Last reviewed:** 2026-12-11
**Evidence status:** Local source includes the approved push campaign workflow described below, and scoped auth tests reject non-admin email/SMS and push actions before privileged access. The recipient-membership migration is in the local migration ledger; runtime RLS remains unverified. The local admin UI was checked for email preview/validation, empty notifications and announcement reports; a PostgreSQL UUID validation defect in announcement reports was fixed and tested. This work is not deployed. Provider credentials, actual provider acceptance, device display and deployed reachability were not validated.

## Push campaign implementation status

**Verified in local source:** The announcements dashboard supports broadcast, manually selected users and one-time filter snapshots. The composer requires a server-created, 15-minute preview before confirmation; selection and filters are validated again server-side. Selected groups are capped at 1,000 candidate users, and only active devices on or above the configured minimum app version are included. Each user must have at least one eligible active registered device to enter the group inbox audience.

**Verified in local source:** Campaign previews snapshot eligible device intents. `announcement_campaign_recipients` stores group membership, and the mobile inbox fetches broadcast, legacy single-user and eligible group campaigns. RLS is intended to enforce own-membership visibility. Admin actions check the current user and admin status before service-role access. Reports omit raw Expo tokens and provider payloads.

**Verified in local source:** Per-device outcomes distinguish pending, sending, accepted, rejected, skipped and unknown. “Provider accepted” is reported separately from device receipt. Only pending intents can be resumed; unknown outcomes are not automatically resent. The targeted-group UI and sender require `ENABLE_TARGETED_ADMIN_PUSH=true` plus `TARGETED_ADMIN_PUSH_MIN_APP_VERSION`; the gate is off by default when unset.

**Verified in local source:** Filter search criteria are bound into a keyed request digest but are not stored on campaign rows that recipients can read. Single-user sends persist a content-bound idempotency key in tab session storage, so an uncertain request can recover after navigation or reload without storing the message text. The composer ignores stale preview responses, disables expired snapshots and offers a fresh-preview action, clears old user-search results while a new request is pending, and announces matching counts. Subscription status values normalize the schema spelling `cancelled` to the UI value `canceled`.

**Verified in local source:** The Updates inbox distinguishes a failed first fetch from a successful empty result, offers retry feedback for read-receipt failures, and paginates older mixed broadcast, single-user and selected-group campaigns beyond the first 50 rows. Pagination failures preserve the current page offsets and have their own retry action; read-receipt queries are limited to the displayed campaign page. Offline refresh errors retain the current user’s cached items.

**Verified in local source:** Campaign deletion is unavailable in the UI while a send is queued or running. The server delete query also atomically filters out `queued` and `sending` statuses, preventing a multi-batch worker from continuing to send after its campaign rows are deleted.

**Verified in local source:** A service-role-only idempotency ledger preserves the request key and content digest after campaign deletion. A repeated preview or single-user retry for a deleted campaign returns a recovery error instead of creating another campaign or sending again; the UI requires a fresh explicit request. The ledger stores no message text.

**Needs Validation:** `supabase/migrations/20261029175915_admin_announcement_group_targets.sql` has not been applied or exercised against a local database. The Edge Function has not been type-checked or run because Deno is unavailable. Mobile native builds, inbox RLS on a live/test project, deployment configuration, Expo receipts and physical-device presentation remain unverified. The workflow must stay behind its targeted-push gate until a compatible mobile build, migration and operational checks are complete.

**Scope boundary:** This implementation covers push announcements. Email and SMS flows, their recipient builders, consent/suppression and provider recovery remain as recorded in the cross-channel audit below; they were not changed here.

## 1. Purpose and problem solved

Lets administrators compose and deliver push announcements, email campaigns and SMS campaigns to selected audiences.

## 2. Target user and expected outcome

Administrators responsible for communications and operations. Expected outcome: send an accurate, appropriately targeted message with recipient preview, consent/privacy controls and a reliable delivery record.

## 3. Current capabilities and journey

Dashboard includes announcements list/compose/send/delete flows, user-level push composition, email campaign creation/recipient selection/listing, and SMS campaign recipient/build/queue flows. The push composer now supports all users, manual selection, and one-time filters with preview, explicit confirmation, a durable audience/device snapshot, and a per-device report. Email uses Resend-related functions; SMS connects to AgooSMS and a Supabase Edge Function. App users receive eligible push announcements in an inbox and can mark them read.

## 4. Screens, components, hooks, state, services, persistence

- Routes: cediwise-dashboard/app/(dashboard)/announcements/, emails/, sms/, users/[id]/.
- UI: email composer, campaign tables, announcement send form, user push composer.
- Actions: lib/actions/announcements.ts, emails.ts, sms.ts.
- Integrations/data: announcement_campaigns, user_announcement_reads, email/sms campaign and recipient records, push_devices; Resend, AgooSMS, Expo Push and send-announcement function.

## 5. Business rules, validation, calculations, edge cases

Push campaign search/preview/confirm/resume/report/delete and single-user push actions require admin status. Manual and filtered audiences are snapshotted once; selected-group eligibility requires an active registered device meeting the configured minimum app version. A 15-minute preview, server-side validation, an idempotency key and a unique campaign/device delivery index protect the queue. Provider acceptance is not device receipt; unknown outcomes are not retried automatically. Separate email/SMS recipient-builder exports still lack their own visible admin checks. Consent, quiet hours, suppression and unsubscribe rules remain channel-specific and unresolved.

## 6. Loading, empty, success, error, offline

The push composer shows audience/search/preview/confirmation states and campaign status; the report paginates per-device outcomes. Mobile inbox refresh retains the current account's cached items after a fetch error and clears items on logout/account change. No real message was sent. Database rollback, deployed provider failure, physical-device presentation and inbox behavior under live RLS were not exercised. Campaign composition is not an offline workflow; a timed-out dashboard action must be resolved from the persisted campaign/report rather than retried blindly.

## 7. Dependencies

Depends on admin operations authorization, accurate user contact/device data, push tokens, email/SMS providers, function deployment, campaign schema, user preference/consent state and inbox handling.

## 8. Functional limitations and confusing flows

Different channels have separate recipient, consent and failure semantics. Push group search currently scans Auth users and hydrates supporting profile/subscription/device data in batches; this is suitable for the reviewed group cap but may need server-side indexed search as account volume grows. A selected-group preview provides paginated masked labels and device eligibility from its persisted snapshot; all-user preview provides aggregate counts rather than enumerating every account. Email/SMS do not inherit the push audience preview or delivery-report guarantees. Recipient builder actions remain independently callable server actions and need protection even if dashboard pages are guarded.

## 9. Defects and failure modes

- **Confirmed source security defect outside this push slice:** exported email/SMS recipient builder actions do not visibly call `requireAdminUser()` while accessing privileged recipient data.
- **Needs Validation:** migration execution and RLS isolation, deployed Edge Function auth, flag values, provider idempotency/receipts and real device behavior. Local tests do not establish these.
- No provider delivery failure was reproduced; unknown-outcome behavior is covered only by local pure tests.

## 10. Performance, accessibility, security, testability

Campaign data includes email addresses, phone numbers and notification tokens. Push search returns masked contact hints; dashboard campaign reports omit token and raw provider payload columns. Targeted push is disabled until the compatible-client release gate is configured. Local dashboard tests cover the audience rules, server-action denial, composer preview and provider outcome classification; mobile store tests cover group visibility merging and account-switch clearing. Accessibility has source-level labels and status announcements but has not had a screen-reader/device audit.

## 11. Missing capabilities and requirements to confirm

**Confirmed push requirements:** All privileged actions are admin-only; audience selection supports both manual user selection and one-time filters; eligibility requires at least one active registered device; unknown sends are not automatically resent; keep durable inbox entries and report provider acceptance separately; targeted groups remain gated until a compatible client release; selection max is 1,000; snapshot metadata remains until campaign deletion; the device's `is_active` value is the opt-out source. Email/SMS consent, quiet-hour, unsubscribe, cost and retry policy decisions remain open.

## 12. Proposed improvements

- **Quick wins:** Guard every recipient builder and preview action; require a recipient/consent summary before queueing.
- **Medium effort:** Add suppression, idempotent send jobs, per-channel retry/reporting and auth-negative tests.
- **Substantial:** Establish campaign governance with review/approval, scheduling, consent provenance, rate limits and delivery analytics.

## Source map

cediwise-dashboard/app/(dashboard)/announcements/; `cediwise-dashboard/app/(dashboard)/announcements/[campaignId]/`; `cediwise-dashboard/lib/announcements/`; `cediwise-dashboard/lib/actions/announcements.ts`; emails/; sms/; `supabase/migrations/20261029175915_admin_announcement_group_targets.sql`; `supabase/functions/send-announcement/`; `supabase/functions/_shared/announcement-delivery.ts`; `cediwise-mobile-app/stores/notificationsStore.ts`.

