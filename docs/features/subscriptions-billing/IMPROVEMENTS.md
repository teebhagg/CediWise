# CW-MOB-15 — Subscriptions and billing improvements

**Last reviewed:** 2026-11-28  
**Evidence basis:** Local source and local Supabase contract checks; no hosted policy/function, live charge, secret, webhook delivery or schedule was tested.

Items added on 2026-11-15 are marked **(new)**. They are proposals, not approved scope, until the owner accepts them.

## A. Fix existing defects

### A2. Make entitlement writes server-owned — P0 (new)

- **Evidence:** **Verified in local source:** the `subscriptions_self` policy allows a signed-in user to insert and update their own row with no column or command restriction (`supabase/migrations/20260421191814_remote_schema.sql:2219`). The client writes `plan`, `status` and `trial_ends_at` in `contexts/TierContext.tsx:138`, `:188`, `:244` and `app/upgrade.tsx:587`. `ai-chat` gates on the same row. **Needs Validation:** the live policy. Self-granting a tier was not attempted.
- **Local implementation (2026-11-28):** The migration now limits client access to own-row SELECT. Authenticated Edge Functions own trial bootstrap and downgrade scheduling; mobile direct writes were removed. Local pgTAP/RLS checks passed, and anonymous function requests returned 401.
- **Rollout gate:** This migration is not safe to apply to a backend still serving old app clients that write subscription rows. Ship a compatible app and retire old builds with the update-floor mechanism before hosted rollout. Paid access can still display as Free when a client subscription fetch fails.
- **User benefit:** Paid access reflects payment. Paying users are not subsidising accounts that granted themselves a tier.
- **Approach status:** The original compatibility-first proposal below was superseded for the local implementation. Trial bootstrap and downgrade scheduling now use authenticated Edge Functions; subscription client grants are read-only. Do not promote the select-only policy to a hosted backend until old write-capable app builds are retired.
- **Complexity:** M.
- **Dependencies:** Mandatory-update mechanism (`constants/update.ts`), `TierContext`, `upgrade.tsx`, a timestamped migration and the database change workflow.
- **Risks:** A trigger that is too strict locks old builds out of trials or tier activation. Test the old-build write shapes explicitly before applying.
- **Test strategy:** pgTAP: owner cannot set `plan`, `status` or a later `trial_ends_at`; each permitted old-build transition still succeeds; service role is unaffected; user A cannot touch user B's row.
- **Priority:** P0.

### A3. Authenticate the janitor and prove its schedule — P1 (new)

- **Evidence:** **Verified in local source:** `verify_jwt = false` with no internal-token check in `supabase/functions/subscription-janitor/index.ts`; it is a no-op unless `ENABLE_AUTO_DOWNGRADE=true`; no local migration schedules it. **Needs Validation:** hosted schedule and secret.
- **User benefit:** Lapsed subscriptions end when the terms say they do, and outsiders cannot trigger billing maintenance.
- **Approach:** Require the internal service token already used for cron-only functions. Record the schedule and the flag in `supabase/docs/nonschema-infra-inventory`. Write a heartbeat row per run and show "janitor last ran" with a stale warning on the admin subscriptions page.
- **Complexity:** S.
- **Dependencies:** Function secrets, scheduler, admin dashboard.
- **Risks:** Enabling auto-downgrade for the first time may downgrade a backlog at once. Run it in report-only mode first and review the candidate list.
- **Test strategy:** Deno tests: rejects a missing or wrong token; disabled flag is a no-op; report-only mode writes nothing.
- **Priority:** P1.

### A4. Make charge application atomic and anchor renewal periods — P1 (new)

- **Evidence:** **Verified in local source:** `charge.success` checks `paystack_applied_charges`, applies the update, then inserts the reference (`paystack-webhook/index.ts:330`, `:609`); the period end is `addMonths(now, …)` (`:489`). **Inferred:** concurrent duplicate deliveries can double-apply; early payers lose days and grace payers gain them. Not reproduced.
- **User benefit:** One payment extends access exactly once, by exactly one period.
- **Approach:** Move "claim reference, then apply" into one SQL function: insert the reference first and exit if it already exists, then update the subscription in the same transaction. Anchor the new period to the later of now and the current period end.
- **Complexity:** M.
- **Dependencies:** `paystack-webhook`, `paystack-momo-status` reconciliation path, proration branch, a migration.
- **Risks:** Changing the anchor alters renewal dates for existing subscribers; decide whether a grace-period payment restarts the period from the payment date or the original due date.
- **Test strategy:** pgTAP for the claim function under two concurrent calls; Deno tests for early, on-time, in-grace and post-expiry payments, monthly and quarterly.
- **Priority:** P1.

### A1. Use one canonical plan catalog for charge and display amounts — P1 (revised 2026-11-15)

- **Evidence:** **Verified in local source:** prices are stated in `supabase/functions/_shared/plans.ts` (two maps with the same amounts), `cediwise-dashboard/lib/constants/pricing.ts` (monthly only), `cediwise-mobile-app/app/upgrade.tsx`, `app/subscription.tsx`, `app/(tabs)/sme.tsx`, `app/terms.tsx`, and `cediwise-web-official/src/routes/terms.tsx` and `pricing.tsx`. Actual displayed/charged mismatch was not measured.
- **Local implementation (2026-11-28):** Shared charge amounts back the `billing-plan-catalog` Edge Function; mobile upgrade display consumes it and checkout still requests a fresh quote. Static copies elsewhere remain and have not been contract-tested.
- **User benefit:** Prevents users seeing a price or cadence that differs from the amount charged or entitlement granted.
- **Approach:** Start small: one catalog definition that every surface reads or is generated from, a single map in `plans.ts`, and a CI check that fails when any surface states a different price. Include cadence so dashboard revenue uses the monthly equivalent of quarterly plans. Add versioning, effective dates and grandfathering only when a price change is actually planned. Align with task T0.5 in `SaS-Next-Steps.md` so there is one catalog, not two.
- **Complexity:** M.
- **Dependencies:** Paystack Edge Functions, dashboard/mobile/web display, approved pricing and legal terms.
- **Risks:** Terms pages are legal copy; generated values there still need owner review on each change.
- **Test strategy:** Contract test asserting every displayed tier and cadence matches the catalog and the charge amount; dashboard revenue fixture with a quarterly subscriber.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B2. Remind MoMo subscribers before renewal and trial end — P1 (new)

- **Evidence:** **Verified in local source:** MoMo renewal is a manual payment; the janitor starts grace as soon as `next_billing_date` passes; `subscription_reminders` exists but nothing writes to it. Trial end has no server-side notice either.
- **User benefit:** Subscribers get a chance to renew before losing access. Likely the largest avoidable cause of lost renewals, though churn was not measured.
- **Approach:** Use the existing push and announcement path first: reminders at T-3, T-1 and the due day, each opening the renew screen with the plan preselected. Record each send in `subscription_reminders` using its existing unique key so a reminder is sent once per cycle. Add SMS or email later if push reach is low.
- **Complexity:** M.
- **Dependencies:** `generate-reminders` or a new scheduled function, push tokens, A3 (trusted scheduler).
- **Risks:** Duplicate or mistimed reminders erode trust; respect notification preferences.
- **Test strategy:** Deno tests for the due-reminder query at each offset, duplicate suppression, and skipped sends for card subscribers and cancelled plans.
- **Priority:** P1.

### B1. Make checkout and entitlement states explicit — P1

- **Evidence:** **Verified:** client reconciliation, webhook, scheduled renewal/janitor and entitlement paths exist. Pending MoMo, timeout, duplicate callback, cancellation, refund and renewal behavior were not exercised (`app/upgrade.tsx`, billing Edge Functions, `subscriptionReconciliation.ts`). The only billing-adjacent test is `utils/__tests__/tierGate.test.ts`; `_shared/proration.ts` is untested.
- **User benefit:** Users know whether payment is pending, failed, active, renewing or cancelled and when access changes.
- **Approach:** Begin with tests on pure logic: `proration.ts`, then a transition function extracted from the webhook that maps (current row, event) to the next row. Use that function in the webhook, reconciliation and janitor. Then show charge amount, interval, next charge, cancellation timing and the recovery action in the app.
- **Complexity:** M.
- **Dependencies:** Paystack callbacks, subscription schema, janitor schedule, mobile `TierContext` and approved terms.
- **Risks:** Incorrect transitions can grant unpaid access or revoke paid access; server events must be idempotent and client state must not be authoritative.
- **Test strategy:** State-machine tests for duplicate/out-of-order webhook, pending MoMo, timeout after charge, renewal, grace, cancel, downgrade and entitlement expiry; controlled sandbox integration afterwards.
- **Priority:** P1.

### B3. Keep paid access when the device is offline — P2 (new)

- **Evidence:** **Implemented locally (2026-11-28):** `TierContext` caches server-confirmed subscription state per user and uses only recent entries with a known unexpired trial, paid-period or grace end.
- **User benefit:** A subscriber with poor connectivity keeps the features they paid for.
- **Approach:** On fetch failure, use the last server-confirmed tier for at most 24 hours and never past its recorded entitlement end. Show a stale-status warning. Clear on logout/account switch.
- **Complexity:** S.
- **Dependencies:** `TierContext`, per-user local storage, A2 (the cache must mirror server truth only).
- **Risks:** A cached tier can outlive a refund or early server revocation until the next successful fetch; the 24-hour limit and recorded period end bound this window.
- **Test strategy:** Unit tests cover record validation, user scope, cache age, trial/grace/period expiry and a due downgrade. Manual device outage verification remains open.
- **Priority:** P2.

## C. Add high-value enhancements

### C2. Handle refunds and disputes — P2 (new)

- **Evidence:** **Verified in local source:** `paystack-webhook` has no refund or chargeback branch. **Needs Validation:** which refund and dispute events Paystack sends for this account.
- **User benefit:** Access and records match what was actually paid; support can explain a refund.
- **Approach:** Confirm the event names in Paystack's documentation, then record each event in `subscription_activity_log` and apply the owner's refund policy (end access immediately or at period end).
- **Complexity:** M.
- **Dependencies:** Refund policy decision, A4 transition function, Paystack documentation.
- **Risks:** Revoking access on a partial refund would be wrong; treat partial refunds as record-only until policy says otherwise.
- **Test strategy:** Transition tests for full refund, partial refund, dispute opened and dispute resolved.
- **Priority:** P2.

### C1. Provide self-service receipts, cancellation and payment history — P2

- **Evidence:** **Needs Validation:** an end-to-end self-service cancellation/refund/receipt history contract was not established in source review.
- **User benefit:** Subscribers can understand past charges and manage recurring payments without contacting support.
- **Approach:** Show provider reference, plan version, charge/refund status and receipt; allow cancellation with effective date and confirmation, while keeping refunds governed by approved policy.
- **Complexity:** L.
- **Dependencies:** Paystack transaction lookup, subscription activity log, reconciliation, support policy, secure server actions, C2.
- **Risks:** Payment history is sensitive and provider state may lag; scope records to the authenticated owner and label pending reconciliation.
- **Test strategy:** Ownership tests, cancellation lifecycle, duplicate command, partial refund, missing provider event and receipt accessibility checks.
- **Priority:** P2.

## D. Operations

### D1. Make the janitor set-based — P3 (new)

- **Evidence:** **Verified in local source:** unbounded selects and one update per row. No performance problem was measured.
- **Approach:** Replace the loops with one SQL function per transition when subscriber volume warrants it; fold into A4's SQL work if convenient.
- **Priority:** P3.

## Trial length decision (resolved 2026-12-01; corrected 2026-12-02)

The owner's decision is a 30-day trial through 19 December 2026 and a 15-day trial from 20 December 2026 (the earlier note recorded a flat 15 days from 2026-12-01). Early-bird extensions are ended for new trials; existing `trial_ends_at` timestamps remain unchanged. Implementation and local verification are recorded in WP7 and the 2026-12-01 follow-up in `CURRENT_STATE.md`.

### TR1. Change the free trial length — resolved: 30 days through 19 Dec 2026, 15 days from 20 Dec 2026

- **Decision:** The owner selected 30 days through 19 December 2026 and 15 days from 20 December 2026 (confirmed 2026-12-02). New end timestamps are server-issued; existing timestamps are retained. The count-based early-bird extension is no longer used for new trials.
- **Implementation:** Server bootstrap assigns 30 or 15 days by date via `_shared/trialPolicy.ts`; existing timestamps are retained. Terms and public copy are aligned, the prompt threshold is five days, trial reminders are implemented, and expiry runs through the server janitor. Local verification and rollout gates are in WP7.
- **Not assessed:** conversion impact. No trial-to-paid data was reviewed; the selected dated rule is a product decision, not a measured conversion improvement.
- **Complexity:** S; implemented locally after A2, WP4 and WP5.

## E. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### E1. Keep a trial that covers one full pay cycle (deferred alternative)

- **Downside of a 15-day trial:** A monthly-paid user does not complete one budget cycle in 15 days, which is when the product's value appears. Conversion impact was not measured.
- **Alternative:** Keep 30 days or end the trial after the first completed cycle; on expiry, move the user to the free tier with paid features locked rather than removing access. Ship with B2 reminders.

### E2. Anchor grace-period payments to the original due date

- **Downside of A4 as written:** Anchoring to the later of now and the period end restarts the period from the payment date for grace payers, giving the grace days free.
- **Alternative:** Early or on-time payment extends from the period end; payment within grace extends from the original due date; payment after expiry starts from the payment date.

### E3. Offer longer prepaid periods to reduce MoMo renewal friction

- **Evidence:** **Verified (B2):** MoMo renewal is a manual payment each cycle.
- **Alternative:** Add discounted quarterly and annual prepaid options through the canonical catalog (A1) so fewer manual renewals are needed.

## Requirements to resolve

- Which plan amounts, currency, cadence, trial, renewal and cancellation terms are approved? Provisional default from current source and published terms: GHS 15/39 and 25/65, 5-day grace.
- When does a payment authorize entitlement: provider acceptance, verified webhook or reconciliation? Provisional default from current source: verified webhook, with reconciliation as recovery.
- What are the grace, refund, downgrade and grandfathering rules?
- Trial length is decided: new eligible trials are 30 days through 19 December 2026 and 15 days from 20 December 2026; existing end timestamps remain unchanged.
- Does a payment made during grace restart the period from the payment date or the original due date (A4)?

## Local implementation update (2026-11-28)

- A1 is implemented for mobile and public web price displays; dashboard MRR reads the catalog and normalizes quarterly prices. Legal/agent copies remain static; checkout still requires its fresh server quote.
- A2's local server-owned subscription writes and select-only client policy pass local DB checks. Old-build and hosted compatibility are release gates.
- AI daily quota reservations are atomic in local source/DB and pass pgTAP checks. The Groq provider integration remains unverified because the local secret is not configured.
- The subscription screen now keeps a valid cached tier and discloses refresh failure. Remaining risks include no live webhook/provider exercise, and no verification of hosted scheduled billing work.
