# CW-ADM-03 — Admin communications and campaigns

**Last reviewed:** 2027-01-02
**Evidence status:** Local source includes the approved push campaign workflow described below, and scoped auth tests reject non-admin email/SMS and push actions before privileged access. The recipient-membership migration is in the local migration ledger; runtime RLS remains unverified. The local admin UI was checked for email preview/validation, empty notifications and announcement reports; a PostgreSQL UUID validation defect in announcement reports was fixed and tested. This work is not deployed. Provider credentials, actual provider acceptance, device display and deployed reachability were not validated.

## Email, SMS and customer support (2026-12-31)

**Verified locally** against a separate throwaway Supabase stack with a fake email provider. Not deployed, not applied to any existing database, and no real email or SMS was sent. The SMS changes are covered by unit tests only.

- **Audiences:** Selections on the Users page persist across pages and filters (`users/selection-store.ts`). "Select all matching" loads up to 1,000 contacts for the active filters (`listMatchingUserContacts`). Bulk sends ask for confirmation with the recipient count; SMS also shows an approximate billed-message count.
- **Saved replies:** the support template offers ready-made replies (`components/emails/saved-replies.ts`). Choosing one fills the message, which can be edited before sending.
- **Group messages:** `lib/outreach/messages.ts` holds ready-written email, SMS and push text for five customer groups: trial ended, no profile, setup not finished, old version and not seen for a while. They fill the composers and can be edited before sending. They are stored under the existing template types.
- **Letterhead:** `supabase-functions/send-email-campaign/letterhead.ts` renders every campaign email, and the dashboard preview uses the same file. The preview shows the default sender name and logo, not the function's environment values. The letter's date is the campaign's creation date, so a retry repeats the same email. The design reaches customers only after `send-email-campaign` is deployed by hand.
- **Quick send:** email and SMS to one customer can be started from any page; see admin-operations.
- **Batches:** `send-email-campaign` and `lib/actions/sms.ts` stop after about 40 seconds and report who is still waiting. The composer continues automatically; an interrupted send is continued from `/emails/[campaignId]` or `/sms`.
- **Three states:** each email shows as Pending, Sent or Failed. Failed covers provider errors, bounces, spam complaints and people who cannot be emailed, with the reason in the recipient list. Retry covers only failures worth repeating. Stored values are unchanged (`lib/emails/labels.ts`).
- **Daily limit:** a group email stops after 100 emails a day across all dashboard emails (`EMAIL_DAILY_LIMIT` function secret; `0` means no limit). `claim_email_recipient` counts and claims under one lock, so emails sent at the same time share the limit. Everyone left stays pending, and `email_campaigns.resume_at` is set to the next 00:00 UTC, which is midnight in Ghana. Emails to one person count towards the 100, because they use the same Resend allowance, but are never held back by it: they go out while Resend accepts them. A Resend quota refusal pauses in the same way, because website and received emails also use that quota.
- **Automatic continuation:** the `resume-email-campaigns` cron job calls the function of the same name every five minutes from 00:02, oldest email first. It also takes over an interrupted send after about ten minutes. Campaigns from before migration `20270103120000` have no `resume_at` and are never picked up. The job does nothing until the Vault secrets `project_url` and `cron_secret` exist and `cron_secret` matches the `CRON_SECRET` function secret; on 2027-01-02 production had neither Vault secret.
- **Overnight changes:** unsubscribes, blocked addresses and deleted accounts are skipped at send time. Membership of the original group is not rechecked, so someone who pays after the send was started still gets the message. **Stop sending** cancels everyone still pending, including someone Resend refuses a moment later (`stop_email_campaign`, `requeue_refused_email`).
- **Release order for the daily limit:** migration `20270103120000`, then `send-email-campaign` (by hand), then the dashboard.
- **Stopped sends:** If sending stops after the campaign exists, the composer hides Send and points to the campaign, so nobody is sent a second copy. Totals are recounted under a lock (`refresh_email_campaign_totals`, `refresh_sms_campaign_totals`), so overlapping sends cannot save older counts.
- **Duplicate protection:** Each recipient is claimed before sending. Email also uses a Resend idempotency key, which Resend keeps for 24 hours, so failures with an unknown outcome are retried only within 23 hours. AgooSMS has no such protection, so unknown SMS outcomes are never resent.
- **Email history:** `/emails/[campaignId]` shows content, per-recipient status, Retry failed, and Email these people again. The last excludes bounced, complained and suppressed recipients, and is refused for newsletters.
- **Newsletter defect fixed:** `validateInput` dropped `newsletterSubscriberId`, which removed the unsubscribe link and skipped the last-minute unsubscribe check. Newsletter sends now require `NEWSLETTER_UNSUBSCRIBE_SECRET` on the Edge Function, matching the website's value.
- **Replies:** Support-case and website-report replies resolve the recipient on the server. A successful reply moves an open or in-progress case to waiting.
- **Still open:** Ordinary bulk email and SMS have no opt-out link or consent record.

### Customer replies, bounces and complaints (2026-12-31)

**Verified locally** with signed test webhooks and a fake provider. Not deployed. No DNS record, Resend setting or secret was changed, and real mail has not been received.

- **Receiving:** `supabase/functions/resend-webhook` checks Resend's signature, then handles `email.received`, `email.bounced`, `email.complained`, `email.suppressed`, `email.failed`, `suppression.added` and `suppression.removed`. Repeated events are harmless.
- **Routing:** With `EMAIL_REPLY_DOMAIN` set, each outgoing email has its own `reply+<recipient id>@<domain>` address. `support@<domain>` also opens cases. Other addresses at that domain are ignored. Without the variable, replies go to `EMAIL_REPLY_TO` as before.
- **Filing:** A reply joins the case it answers, otherwise the customer's latest case that is not closed, otherwise a new case. It reopens waiting and resolved cases. Automatic replies never open or reopen a case.
- **Earlier cases:** If someone wrote in before registering, their open case is linked to the account at their next verified email. Until then, deleting the account does not remove it.
- **Sender checks:** A sender is linked to an account only through a private reply address or a DMARC pass. The case shows a warning for unverified senders and for replies from a different address. Case replies always go to the original contact.
- **Content:** Only plain text (up to 50,000 characters) and attachment names are stored. Attachments are opened in Resend.
- **Blocked addresses:** Permanent bounces, complaints and Resend suppressions are kept in `email_suppressions` and skipped by the sender. Removing a suppression in Resend unblocks the address here. Events are ordered by their own time, so a delayed retry cannot undo a newer change; unblock times are kept for 30 days.
- **Retention:** Replies are deleted with the case (12 months after closure) or when the linked account is deleted. Automatic messages without a case are deleted after 30 days. Replies from people without a linked account, and blocked addresses, are not removed by account deletion.

**Release order:** migrations `20261231120000`, `20261231130000` and `20261231190000`, then the `send-email-campaign` and `resend-webhook` functions, then the dashboard, then the Resend setup below.

**Resend setup:**

1. Add a subdomain such as `reply.cediwise.app` in Resend, enable receiving, and add the MX record it shows. Do not add it to `cediwise.app` itself, which receives mail through Zoho.
2. Create a webhook to `https://<project>.supabase.co/functions/v1/resend-webhook` with the seven events above.
3. Set the function secrets `RESEND_WEBHOOK_SECRET` (from that webhook) and `EMAIL_REPLY_DOMAIN`. `RESEND_API_KEY` must be allowed to read received emails; a sending-only key is not enough.
4. Send a test email, reply to it, and confirm it appears in `/inbox`. Set `EMAIL_REPLY_DOMAIN` only once the MX record is verified, or replies will be lost.

## Push campaign implementation status

**Update 2026-12-31, verified locally on a throwaway stack with a fake push provider (not deployed, no physical device):**

- **Defect fixed:** `create_announcement_campaign_snapshot` failed for every audience (all, single user, selected group) with `column reference "campaign_id" is ambiguous`. Migration `20261231140000_fix_announcement_snapshot_ambiguity.sql` replaces it. Any database that has `20261029175915` without this fix cannot prepare or send a push. Covered by 9 pgTAP assertions.
- **Users page:** Selected users can be sent a push. **Send Push** opens the announcement composer with those people already chosen; preview and confirmation are still required. The button is hidden while targeted push is off (`lib/announcements/targeting.ts`).
- **Customer history:** Profiles list single-user and selected-group pushes, with "Read in the app" once the customer opens them. Broadcasts to everyone, and group sends the customer was not eligible for, are left out.
- **Checked end to end:** three users selected, two eligible, exactly two provider calls; an account on app version 0.3.2 was excluded.
- `send-announcement` skips every device unless its `EXPO_ACCESS_TOKEN` secret is set.

**Update 2027-01-01, update reminders (verified locally the same way; not deployed):**

- **Versions in use:** `/app-updates` counts active `push_devices` per app version and platform against each platform's latest version (`lib/app-version-usage.ts`). People who never allowed notifications are not counted, and removed apps stay until a push receipt reports them.
- **Audience `outdated_devices`:** `create_announcement_campaign_snapshot` picks active devices below their platform's active `app_versions` row. Unreadable versions are left out. It does not use the targeted-push settings, because those exist to protect the in-app inbox and this audience never writes to it. Migration `20261231160000_outdated_device_push.sql` must follow `20261231140000`.
- **Batches:** One confirmation sends at most 100 devices. The composer says how many are left; **Resume unsent devices** on the campaign report sends the next batch.
- **Version recheck:** `send-announcement` skips a device that reached the latest version after the preview (`already_updated`). The recorded version can still lag an upgrade by up to 24 hours, so a few upgraded phones may be reminded.
- **Release gap:** If a platform has no active release when sending, its devices stay unsent and can be resumed later.
- **Repeat warning:** The preview warns, without blocking, when an update reminder was sent in the last 7 days, and says to resume it if devices are still unsent.
- **Receipts:** `check-push-receipts` reads Expo's receipts for accepted pushes aged 15 minutes to 24 hours and stores `receipt_status` on `announcement_deliveries`. `DeviceNotRegistered` turns the device off unless it has been seen since the push. Migration `20261231170000_push_receipts.sql` schedules it every 30 minutes; **Check delivery now** on the campaign report does the same by hand. Receipts confirm that Apple or Google took the message, not that it was shown.
- **Cron prerequisite:** The job needs the vault secrets `project_url` and `cron_secret`. Neither existed in production on 2027-01-01 (read-only check), so `subscription-janitor-report` is also recorded as succeeded while doing nothing.
- **Release order:** migrations `20261231140000`, `20261231160000`, `20261231170000`, `20261231180000`; then `send-announcement` and `check-push-receipts`; then the dashboard, whose campaign report and customer profiles read the new columns and table.
- **What a phone records:** `syncExpoPushToken` writes `push_devices.app_version` in place, at most once every 24 hours and only with notification permission. The previous version is overwritten there.
- **Upgrade history:** A trigger on `push_devices` writes each version change to `app_version_changes` (migration `20261231180000_app_version_history.sql`), and customer profiles show it in Customer history. It starts on the day it is deployed and dates a change by when the phone reported it. An app reinstalled with a new push token counts as a new device, so that upgrade is not recorded. Rows are deleted with the account. Covered by 8 pgTAP assertions.
- **Observed in production (read-only, 2027-01-01):** `20261029175915` is applied and its function body matches the defective version, so no push can be prepared until `20261231140000` is applied. 370 of 372 active devices were below the latest version, 0.4.1; 29 of those were seen in the previous 30 days.
- **Checks:** 12 pgTAP assertions; end to end, 132 of 135 devices were outdated and each received exactly one push over two batches. Receipts, the version recheck and the repeat warning were checked end to end with a fake Expo service.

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

