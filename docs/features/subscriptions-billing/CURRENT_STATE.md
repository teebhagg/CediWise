# CW-MOB-15 — Subscription and billing

**Last reviewed:** 2026-12-22
**Evidence status:** Source remains local and undeployed. On 2026-12-02, the isolated Docker database passed the 47-assertion Paystack atomicity pgTAP suite; the focused billing Deno set passed 36/36, including the protocol, recovery and signature helper tests; the mobile app TypeScript check, focused ESLint, and checkout-recovery Jest tests passed. A synthetic signed webhook returned 200 and a bad signature returned 401 in a local Deno container. No Paystack API call, test charge, hosted function/policy, live provider, price, or scheduled renewal was exercised.

### 2026-12-21 PR review response — local source only

- Legacy MoMo settlement can bind an absent historical attempt amount only to a successful Paystack transaction amount in GHS, and only when the attempt reference/user match. A stored amount must still match exactly. The amount then becomes evidence for the paid period and future contract; current catalog values are not substituted into historical records.
- Older paid proration intents without a saved renewal-price quote can apply the already verified upgrade without creating a renewal contract. Renewal checkout shows a new server catalog quote and records the price only after that payment succeeds. Legacy MoMo cadence schedules without valid target-price evidence remain pending in the janitor and use an explicit renewal checkout quote when due.
- Legacy MoMo cadence reconfirmation remains available after grace expiry only when the retained tier and current paid contract are verified and no contradictory target-price evidence exists. Retained plan checks require the exact tier and effective cadence.
- Card cadence changes require provider confirmation; local pending cadence state is cleared only when Paystack still reports the recorded provider plan. The app tells subscribers to manage or cancel the card subscription with Paystack before selecting another cadence.
- Annual trial-stack entitlements accept yearly cadence. Dashboard MRR uses verified contracted renewal amounts when present; missing contract evidence uses the server catalog as an estimate and marks MRR incomplete. Catalog failure without contract evidence does not fabricate a price.
- Mobile cadence/credit confirmations use an in-app modal. Credit confirmation references are saved per account and retained until apply or release is confirmed, allowing the same idempotent reference to be retried.
- The mobile plan catalog single-flight invalidation now queues a fresh server request behind any stale in-flight request and writes cache only after the current generation is accepted.
- A stale pending cadence on a card subscription is not applied locally: cadence scheduling still requires a verified MoMo plan and card changes remain provider-managed. The subscriber must use Paystack management to reconcile the provider subscription before a card cadence change can be supported.
- Local source review does not prove migration application, Edge Function deployment, Paystack provider configuration, device/web runtime behavior, or production payment transitions. These remain release gates.

### 2026-12-22 CodeRabbit follow-up — local source only

- Dashboard MRR status copy now describes incomplete revenue evidence without assuming that contract lookup was the failure source.
- Price and credit confirmations persist their references per account. Offline dismissal hides the modal without applying or releasing the server intent; a dismissed confirmation stays available from an in-app review action and is not automatically reopened.
- `billing-release-checkout` is present in local source, requires the authenticated owner, verifies Paystack abandonment before releasing an active intent, uses a conditional intent update, retries reservation release idempotently, and verifies terminal reservation state.
- The direct MoMo charge and quote paths retire only pending attempts with a valid reference-first request fingerprint, null amount and no Paystack reference. They CAS the attempt to failed before releasing its reservation. Attempts without fingerprint evidence or with a provider reference remain blocked for reconciliation; no historical amount is inferred.
- The coordinated deployment runbook includes the cadence scheduler and credit-upgrade handler. These source changes remain local and undeployed; provider and device behavior is unverified.

## 1. Purpose and problem solved

Offers paid tiers and processes subscription checkout, renewals and access gating so users can unlock Budget/SME capabilities.

## 2. Target user and expected outcome

Users deciding whether to upgrade and current subscribers managing their plan. Expected outcome: review price/terms, authorize payment, receive accurate entitlement and understand renewal or failure status.

## 3. Current capabilities and journey

Mobile upgrade/subscription screens show tiers and cadence and call quote/schedule/initiation helpers. Paystack supports hosted card and direct MoMo charge paths. Edge Functions initiate/inspect charges, handle webhooks and reconcile status; app tier gates control access. Admin dashboard shows metrics and activity.

### 2026-12-02 checkout recovery hardening — local source and test evidence

- Card checkout requires the `server_reference_v1` quote protocol, so older clients cannot charge while ignoring the server-issued reference. The mobile app stores pending references separately per user and reference, retries recovery on app startup, foreground, and a backoff timer, and shows success only after the server confirms that exact applied charge.
- `paystack-momo-status` now recovers server-owned card intents by verifying the exact Paystack reference, amount, currency, and quote window, then reuses the webhook's atomic application. A user-owned applied-charge lookup makes webhook-first delivery and retries idempotent. MoMo attempts select their actual `idempotency_key` column.
- Webhook signature validation supports the timestamped `Paystack-Signature` / signing-secret format and legacy `x-paystack-signature` / API-secret format. Gateway JWT verification is disabled only for `paystack-webhook`; the handler still verifies the Paystack HMAC before processing.
- Local evidence: atomicity pgTAP 47/47; focused billing Deno tests 36/36, including protocol, recovery and signature helper tests; checkout-recovery Jest 4/4; app TypeScript and focused ESLint passed; local synthetic webhook signature accepted (200) and rejected when invalid (401). Provider API verification and actual checkout were not exercised because `PAYSTACK_SECRET_KEY` was not configured for the local function runtime. Hosted deployment and old-build retirement remain release gates.

## 4. Screens, components, hooks, state, services, persistence

- Client: cediwise-mobile-app/app/upgrade.tsx, app/subscription.tsx; utils/paystack.ts, subscriptionSync.ts, subscriptionReconciliation.ts; contexts/TierContext.tsx.
- Edge: supabase/functions/paystack-*, billing-upgrade-quote, billing-schedule-cadence, subscription-janitor, shared plans.
- Data: subscriptions, momo_charge_attempts, subscription_activity_log, paystack_applied_charges and profile entitlement fields, in local Supabase migrations.
- Admin: cediwise-dashboard/app/(dashboard)/subscriptions/; lib/actions/subscriptions.ts; Paystack integration.

## 5. Business rules, validation, calculations, edge cases

Shared plans define amounts in pesewas; dashboard display prices have a separate constants file, creating parity risk. Webhook code verifies Paystack signature and idempotency/reconciliation state in source. Renewal cadence, grace periods, failed/cancelled charge transitions, downgrade timing and entitlement expiry need live-path verification. A checked-in janitor description does not prove a production schedule.

## 6. Loading, empty, success, error, offline

Client has checkout and reconciliation state paths; actual response mapping, duplicate callbacks, timeout, provider decline, network return, pending MoMo, refund and restore purchases were not exercised. Subscription status depends on server data, so offline entitlement freshness is unknown.

## 7. Dependencies

Depends on Paystack account/configuration, Edge Function secrets/deployment, webhook delivery, Supabase schema and job schedule, mobile network and tier-gating logic. Dashboard pricing copy and subscription metrics depend on shared business definitions.

## 8. Functional limitations and confusing flows

Multiple price sources can diverge. Users need clear distinction between one-time charge, recurring cadence, payment pending and active access. Provider approval, supported payment methods, cancellation/refund route and renewal notifications are not established by local source.

## 9. Defects and failure modes

- **Confirmed architectural risk:** plan amounts and dashboard display prices have separate sources, so drift is possible (supabase/functions/_shared/plans.ts; cediwise-dashboard/lib/constants/pricing.ts).
- **Inferred failure modes:** webhook delay/replay, renewal job absence, unmatched charge, and stale client tier may produce incorrect access; not reproduced.
- **Needs Validation:** production schedule, secret provisioning, actual Paystack response/webhook behavior, and policy/terms alignment.

### Source observations added 2026-11-15

Each item is **Verified in local source** unless marked otherwise. None was reproduced, and none is evidence of live behavior. Proposals are in `IMPROVEMENTS.md`.

**Superseded by local work (2026-11-28):** observations 1 and 2 below described client-writable subscription rows and client-computed trial dates as of 2026-11-15. Current local code removes those writes, moves trial creation behind an authenticated Edge Function and applies a select-only client policy locally. These changes are not hosted; old installed builds may still need the removed write paths. Observation 7 is partially mitigated for mobile display only. Observation 8 remains open.

**Superseded by local work (2026-12-01):** observation 3's missing janitor caller check is addressed locally. `subscription-janitor` now requires the internal service token and POST, defaults to report-only, and only applies updates when `mode=apply` and `ENABLE_AUTO_DOWNGRADE=true`. WP0 billing transition helpers and focused Deno tests were also added. The tests were not run because Deno is unavailable; no hosted schedule or provider behavior was verified.

**Superseded by local work (2026-12-01):** observation 11's claim that proration lacked tests is no longer current. Focused proration and transition tests now exist locally, but have not been executed.

1. **Entitlement rows are client-writable.** The only policy on `subscriptions` in local migrations is `subscriptions_self`, with `USING` and `WITH CHECK` of `auth.uid() = user_id` and no command restriction (`supabase/migrations/20260421191814_remote_schema.sql:2219`). No later local migration narrows it. The mobile client depends on it: `contexts/TierContext.tsx` upserts the trial row (line 138), activates a pending tier (line 188) and expires a trial (line 244), and `app/upgrade.tsx:587` also updates the row. `ai-chat` reads `plan` and `trial_ends_at` from the same row (`supabase/functions/ai-chat/index.ts:265`). **Inferred:** a signed-in user could set their own `plan`, `status` or `trial_ends_at`. **Needs Validation:** the live policy (`pg_policies`).
2. **Trial length is decided on the client.** `getTrialDays()` returns 30 days, or 60 for early-bird users (`utils/tierGate.ts:84`); early-bird status comes from the `get_user_count` RPC evaluated in `TierContext`. No server code sets or caps `trial_ends_at`. Trial expiry is also written only by the client, and `subscription-janitor` does not handle `status = 'trial'`. **Inferred:** a user who never reopens the app stays `trial` in the database.
3. **The janitor has no caller check.** `subscription-janitor` has `verify_jwt = false` (`supabase/config.toml:378`) and the handler does not check an internal token, unlike the `generate-reminders` convention noted in the same file. It returns early unless `ENABLE_AUTO_DOWNGRADE=true`. No local migration schedules it; `config.toml` only says to confirm the schedule in the hosted project. **Inferred:** if the flag is off or the schedule is absent, overdue MoMo subscribers are never moved to grace or downgraded.
4. **MoMo renewal is manual and unannounced.** The janitor moves a MoMo subscriber to `grace_period` as soon as `next_billing_date` has passed. `subscription_reminders` is created in `20260422171000_subscription_billing_v2.sql`, but no application or function code reads or writes it.
5. **`charge.success` idempotency is not atomic.** The webhook looks up `paystack_applied_charges`, applies the subscription update, then inserts the reference (`supabase/functions/paystack-webhook/index.ts:330` and `:609`). **Inferred:** two concurrent deliveries of one event can both apply.
6. **The renewal period is anchored to processing time.** `periodEnd = addMonths(now, …)` (`paystack-webhook/index.ts:489`). **Inferred:** an early payer loses the unused days and a payer in grace gains them.
7. **Prices are stated in seven places, not two.** `supabase/functions/_shared/plans.ts` (two maps holding the same amounts), `cediwise-dashboard/lib/constants/pricing.ts`, `cediwise-mobile-app/app/upgrade.tsx`, `app/subscription.tsx`, `app/(tabs)/(business)/index.tsx`, `app/terms.tsx`, and `cediwise-web-official/src/routes/terms.tsx` and `pricing.tsx`. The dashboard constant holds monthly prices only, so any revenue figure derived from it treats a quarterly subscriber (GHS 39 or 65 per quarter) as paying the monthly price. **Needs Validation:** how dashboard revenue metrics use `TIER_PRICES`.
8. **Offline entitlement is bounded cache only.** Mobile keeps the last server-confirmed tier per user for at most 24 hours and never past the recorded trial, billing or grace end. It shows a stale-status warning after refresh failure. Unit behavior is locally tested; device outage behavior and hosted revocation timing remain unverified.
9. **No refund or dispute handling.** `paystack-webhook` handles `subscription.create`, `charge.success`, `charge.failed`, `subscription.disable` and `subscription.not_renew`; it has no refund or chargeback branch.
10. **Janitor queries are unbounded and updates are per row.** Not measured; relevant only at higher subscriber counts.
11. **Test coverage.** The only billing-adjacent test found is `cediwise-mobile-app/utils/__tests__/tierGate.test.ts`. `supabase/functions/_shared/proration.ts` is pure, has special-case branches and has no test.

## 10. Performance, accessibility, security, testability

Payment data flows are high sensitivity. Review signatures, idempotency, replay prevention, ownership and state transitions. Never put provider secrets in client/public configuration. Checkout, status messaging, keyboard/screen-reader labels and interrupted-flow recovery require device testing. No live transaction or current automated suite was run for this audit.

## 11. Missing capabilities and requirements to confirm

Confirm plan price and billing period, free trial, renewal/cancellation/refund rules, grace period, cross-device restore, tax/receipt requirements, payment-failure notifications and exact moment entitlements change. Confirm published display prices are canonical and approved.

**Trial length (owner is considering a change, 2026-11-15; not decided, not implemented).** Current source grants 30 days (60 for early-bird users). The owner is considering 14 days. The mobile and web terms and the web pricing page all state a 30-day trial. See TR1 in `IMPROVEMENTS.md`.

## 12. Proposed improvements

- **Quick wins:** display billing interval, next charge and pending state explicitly; reconcile display copy against shared plan data.
- **Medium effort:** unify price source; add state-machine tests for retries, webhook duplicates, cancellations, renewals and entitlement boundaries.
- **Substantial:** build monitored billing operations with auditable reconciliation, event replay, refunds and customer support workflows.

## Source map

See paths in section 4 and docs/audits/SECURITY_AUDIT.md. No payment provider was contacted.

## Local implementation update (2026-11-28)

- `billing-plan-catalog` supplies mobile and web pricing displays; checkout requires a fresh authenticated quote. Dashboard quarterly metrics normalize to monthly equivalents. Legal copy is static and must be kept aligned with the approved catalog.
- `billing-bootstrap-subscription` creates a trial after authenticating the user; `billing-schedule-downgrade` authenticates and validates a lower-tier change. Mobile no longer writes trial, expiry or downgrade transitions directly.
- Local migration `20261128163755_server_owned_subscription_entitlements.sql` replaces client write access with own-row SELECT only. Local migration `20261128165811_ai_chat_atomic_quota_reservations.sql` adds service-role-only atomic daily AI quota reservations; the existing MoMo import quota remains enforced by its database trigger.
- Local DB authorization/quota checks passed. Anonymous calls to the subscription functions returned 401. `ai-chat` provider integration was not verified because the local Groq credential is absent.
- **Hosted rollout gate:** older installed app builds may still attempt subscription-row writes. Do not apply the select-only policy remotely until a compatible release and minimum-version retirement plan are ready. `TierContext` includes a bounded per-user offline entitlement cache; device outage behavior remains unverified.

## Local implementation update (2026-12-01)

### Subscription billing implementation slice (2026-12-01)

- Grace-anchor **Option A** is selected in the local plan: early/on-time and in-grace payments start at the later of payment time and the existing period end; payments after grace expiry start at payment time.
- Local card checkout now uses server-issued checkout references and quote snapshots. The webhook validates provider evidence, applies charges through a per-user serialized SQL function, and records incompatible paid charges for operator reconciliation. MoMo retries check the already-bound provider reference and reuse it after provider lookup reports it missing; HMAC request fingerprints reject changed retry details.
- The subscription janitor now writes heartbeat results, and the dashboard shows last successful apply, latest run and stale/failure states. The local README documents the required internal token and apply-mode contract.
- Mobile checkout and subscription status use the quote/status flow; paid access is blocked for pending and expired states. Quarterly display and dashboard revenue normalization are represented in local source.
- Local evidence: mobile billing unit tests passed (18/18), mobile TypeScript and focused ESLint passed, dashboard janitor tests passed (4/4), dashboard TypeScript and focused ESLint passed, the atomicity pgTAP file passed all 35 assertions, and all changed billing Edge Functions returned local OPTIONS preflights. A signed synthetic grace-period `charge.success` activated the subscription at payment time; replaying it returned 200 without a second application. The synthetic user, subscription, attempt and applied-reference rows were removed.
- Deno unit tests were not run because the Deno CLI is unavailable. The local Edge Runtime loaded the handlers; no Paystack API request was sent. Device rendering, hosted migration/deployment, hosted schedule and production behavior were not exercised. No hosted or production operation was performed.

- `paystack-webhook` uses pure state/patch helpers for standard and prorated successful charges, failed charges, subscription disable, and not-renew events. Focused characterization tests cover these decisions, proration boundaries, and month-end period calculation. Deno execution remains unavailable.
- `subscription-janitor` authenticates internal requests, returns a no-store report by default, and requires an explicit apply mode and feature flag to write. Updates recheck selected billing dates and MoMo eligibility; row failures are counted while later candidates continue. Candidate responses flag the 1,000-row cap.
- Local additive schema drafts cover janitor heartbeats and atomic charge application. The local Supabase README documents the janitor request contract. No migration, schedule, webhook, or provider change was applied to a hosted project.

## 2026-12-02 follow-up: dated trial policy and server billing records

- **Correction (owner decision, 2026-12-02):** the trial is **30 days through 19 December 2026 and 15 days from 20 December 2026** (cutover 2026-12-20T00:00:00Z; Ghana is UTC+0). `billing-bootstrap-subscription` now computes `trial_ends_at` from `supabase/functions/_shared/trialPolicy.ts`; existing subscription rows are returned unchanged. The earlier note that this was a flat 15 days from 2026-12-01 was wrong. Users whose trial was created with a flat 15 days before this fix (if the earlier version was deployed) are not backfilled; whether to extend them is an open owner decision. Deployment state of the function is unverified.
- New-trial policy copy (30 days through 19 December, 15 days from 20 December) is aligned across mobile/web terms, web pricing, web FAQ and public LLM content, and the announcements page; mobile `getTrialDays()` follows the same cutover. Mobile plan prompt opens at five days remaining.
- `subscription-janitor` now reports expired trials and, in explicit apply mode with the existing feature flag, expires unpurchased trials to Free. A stacked paid tier is activated only when the service-only paid-period ledger proves a contiguous chain of full paid periods beginning at trial end, with a consistent tier and cadence. Mixed-tier or incomplete proof remains pending and is written to a durable admin reconciliation queue. Payment evidence and the first recurring-code binding are written inside the atomic charge transaction, so stale or duplicate webhook retries cannot create or alter evidence independently of an applied charge. AI quotas use the same proof and derive the entitlement end from that ledger. Legacy writable tier/date fields alone no longer grant paid access.
- A new scheduled `subscription-reminders` function handles opted-in MoMo renewal T-3/T-1/T0 and trial T-3/T-1 pushes. It claims a unique reminder before sending and logs provider-accepted sends. The upgrade screen consumes `planKey` and the quote handler supports same-plan MoMo renewal near due date and during grace.
- The Paystack webhook now records `charge.success`, refund and dispute lifecycle events in a user-scoped payment-event ledger without changing access for refunds or disputes. The migration draft also removes public/authenticated access to the legacy activity log. The mobile subscription screen reads the user's event history.
- Card subscribers can request an owner-scoped Paystack-hosted subscription-management link only when a service-only binding ties the provider subscription code to their account. Initial bindings are created atomically from a verified, applied card checkout. Existing provider subscriptions still require a provider-verified binding before using the new lifecycle; legacy writable subscription fields are not accepted as proof. Paystack's page supports cancellation and authorization updates. MoMo renewal remains manual. Provider behavior has not been exercised.
- `subscription.not_renew` schedules card cancellation at the paid period end; `invoice.payment_failed` enters grace only after Paystack confirms the invoice is the current failed invoice. The janitor applies due cancellation with version/date guards. Provider recurring webhooks require a server-written binding.
- Stacked trial payment periods now start no earlier than the recorded trial end. Delayed MoMo failure writes preserve successful attempts; provider-uncertain charge responses remain pending. Duplicate successful webhook delivery repairs MoMo attempt status. `subscription.disable` applies stale-row guards.
- Follow-up source changes add atomic paid-period and recurring-binding writes, contiguous same-tier stacked-period handling, one per-user card/MoMo reservation, delayed-webhook-safe quote release, and a durable admin queue written before a trial transitions to pending payment. Verification after those edits: mobile trial tests passed (9/9), mobile and dashboard TypeScript checks passed, focused mobile ESLint passed, dashboard janitor tests passed (4/4), changed Edge Function TypeScript syntax transpilation passed, stacked/mixed period matcher regressions passed, pgTAP assertion count matches its plan (47 authored), and scoped `git diff --check` passed. The pgTAP cases were not run because `psql` and Deno are unavailable. The migration draft was not applied; its preflight intentionally stops if legacy live checkout references or multiple pending MoMo attempts must first be settled. Existing live recurring bindings still need verified provider ownership before rollout.
- The migration draft was not applied locally or hosted. Hosted scheduled jobs, Paystack test/live behavior, device deep-link rendering and user-owned old-build compatibility are unverified. No production access or provider call was made.

