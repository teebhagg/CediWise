# Billing and subscriptions audit

Last reviewed: 2026-12-18

**Verdict: do not launch paid billing. Production has open security holes today.** The December hardening in this tree is much better than what is live, but it is not deployed, and it still has money-losing defects.

**Scope and method.** Source review of the database, Edge Functions, mobile checkout and admin views; rolled-back probes on the local database; 77 billing Deno tests; read-only metadata, aggregate counts and the deployed `paystack-webhook` source from production `etilowirjbuyknsfdtpt`. No production write, no payment, no Paystack API call. Nothing was fixed.

Labels: **Proven** = run or observed. **Code** = read in source, not executed. **Verify** = depends on provider or store behaviour not confirmed here.

## P0: live in production now

| ID | Finding | Evidence | Fix |
| --- | --- | --- | --- |
| L1 | **Any signed-in user can give themselves any plan.** Policy `subscriptions_self` is `FOR ALL` and `authenticated` has INSERT/UPDATE/DELETE on `subscriptions`. One PostgREST call sets `plan='sme', status='active'`. | Proven: production `pg_policies` and grants | Select-only policy and grants, as in `20261128163755_server_owned_subscription_entitlements.sql` |
| L2 | **Pay any amount, get any plan.** The deployed webhook takes `userId` and `planKey` from charge metadata and never checks the amount on a standard charge. The Paystack public key ships in the app, so a client can start its own small charge labelled `sme_quarterly`. Proration also accepts the client's `quotedAmountPesowas`. | Code: deployed webhook v27. Not exploited here | Deploy server-bound checkout intents and amount checks |
| L3 | **Billing activity log is open to anyone with the public key.** Policy `service_role_sub_log` applies to role `public` with `USING (true)`; `anon` can select, insert, update and delete. 802 rows, including user ids, amounts and payment references. | Proven: production policy and grants. Rows not read | Drop the policy, revoke from `anon` and `authenticated`. Check API logs for access; assess data-protection duties |
| L4 | **A forged charge can alter another user's plan.** `charge.success`, `charge.failed` and `subscription.create` trust metadata `userId`. A failed charge naming a victim pushes them into grace. Needs the victim's id, which L3 leaks. | Code: deployed webhook | Bind references to server-created rows |
| L5 | **The release app cannot bill against production.** Missing: `billing-bootstrap-subscription`, `billing-schedule-downgrade`, `billing-paystack-manage-link`, `billing-plan-catalog`, `subscription-reminders`, and every migration after `20260705120000`. New accounts from this build get no trial. The old quote function is unlikely to return `checkout_reference`, which the app requires. | Proven: production function and migration lists. Old quote behaviour: Verify | One coordinated release: migrations, then functions, then app |
| L6 | **Lapsed MoMo plans never end.** No cron calls `subscription-janitor`; only `expire_ended_sme_trials()` runs. One active SME MoMo row is past its period end. 95 ended trials still say `trial`. | Proven: production `cron.job` and counts | Schedule the janitor (report-only first) |

L1 to L3 should be hotfixed before anything else. Old app versions that insert their own trial row will lose that ability, so deploy `billing-bootstrap-subscription` first or with it.

**Exposure so far (counts only):** 3 active paid rows, 4 applied charges. Two active rows have no charge and were both last updated 2026-12-02 with the same period end; this looks like manual grants, but confirm. 48 rows have trials longer than 31 days; app versions on `main` gave the first 100 users 60 days, which likely explains them (not verified row by row).

**Hotfix status (2026-12-18):** `supabase/migrations/20261218090000_hotfix_lock_subscription_writes.sql` covers L1 and L3 and passed 15 rolled-back checks locally. **Not applied to production** (the change was declined at the confirmation prompt). It keeps a trial-only insert path so app versions on `main` still get trials.

## P0: defects in the new code (would ship with the fix)

| ID | Finding | Evidence | Fix |
| --- | --- | --- | --- |
| N1 | **Card subscriptions are probably never linked.** The recurring binding is created only if `charge.success` carries `subscription.subscription_code`; `subscription.create`, which does carry it, is ignored. Practitioner reports say charge payloads often lack it. If so: renewals take money and grant nothing, `invoice.payment_failed`/`disable`/`not_renew` are ignored, and the user cannot cancel. | Code + Verify (Paystack docs refused the fetch) | Capture a test-mode renewal. Bind from `subscription.create` matched by customer and plan code |
| N2 | **Deleting an account does not cancel Paystack billing.** `delete-account` only deletes the auth user; the card keeps being charged and the binding is gone. | Code | Disable the provider subscription first; block deletion if that fails |
| N3 | **Upgrade overcharge.** Budget monthly to SME quarterly charges GHS 50 for the rest of the current month (GHS 10 for SME monthly), then charges GHS 65 again at renewal. | Proven: ran `computeProratedTierUpgrade` | Charge the monthly difference (10), or start a fresh quarter with credit |
| N4 | **MoMo checkout skips the quote and all plan guards.** `paystack-momo-charge` accepts any `plan_key`. A live SME user can buy Budget and be downgraded at once, or a card subscriber can also pay by MoMo and be billed twice. The app's quoted proration amount is not what this path charges. | Code | Require a server quote id; charge its amount; refuse downgrades and live card plans |

## P1: high

| ID | Finding | Evidence | Fix |
| --- | --- | --- | --- |
| H1 | **App store policy.** Digital subscriptions are sold through Paystack inside iOS and Android apps. Apple 3.1.1 and Google Play Payments generally require store billing. Rejection or removal risk for the whole app. | Code + Verify current rules for Ghana | Decide before submission: store billing, or no in-app purchase |
| H2 | **Five different definitions of "paid".** App (`tierGate.ts`) and SMS quota treat `active` as paid forever; AI requires an unexpired period; export SQL honours any future trial date regardless of status; OCR uses its own. The same user is paid in one screen and free in another. | Proven for SMS predicate; Code for rest | One SQL function for entitlement, used everywhere |
| H3 | **Paid but not served is invisible.** `paystack_charge_reconciliation`, trial payment reviews and payment events have no admin screen or alert. Expired intents (5 minutes for card) send paid money there. | Code | Admin queue, alert, refund runbook, longer intent window |
| H4 | **Refunds and disputes keep access.** Events are recorded only. | Code | Revoke or flag on `refund.processed` and lost dispute |
| H5 | **A user can be locked out of paying.** A MoMo attempt stuck `pending` blocks every new checkout with no age limit; the status function returns 502 without changing it when Paystack cannot verify. | Code | Expire attempts server-side after verification; sweep job |
| H6 | **Trial can be repeated** by deleting the account and signing up again. | Code | Keep a hashed trial ledger by phone/email that survives deletion |
| H7 | **`profiles.tier` is user-writable** (`trial_ends_at` too). Current entitlement checks do not read it, but admin views and any future check that does can be spoofed. | Proven locally (rolled back) | Revoke column updates, or drop the mirror columns |

## P2: medium and low

- MRR counts every `active` paid row, including comps and lapsed MoMo, and ignores refunds. Do not report it as revenue. (Code)
- Cancellation copy says "cancel anytime from the app"; card cancel depends on N1. Terms mention email/SMS reminders; only push exists. (Code)
- Renewal reminders are sent only if `N-REMINDER` is on; a failed send is claimed and never retried; the subscription scan has no `ORDER BY`. (Code)
- `billing-schedule-cadence` updates without a concurrency check or provider change; a card plan keeps its old cadence at Paystack. (Code)
- Function logs include customer email (`paystack-initiate`) and payment payload previews. (Code)
- Error responses return raw exception messages to clients. (Code)
- `anon` and `authenticated` hold broad table grants (including TRUNCATE) on `paystack_applied_charges` and others; RLS is the only guard. (Proven)
- A second, unused signature scheme (`paystack-signature` with timestamp) is accepted by the webhook for internal replays. It widens the forgery surface if the webhook secret leaks. Call a shared apply function instead. (Code)
- `supabase/functions/subscription-janitor` tests fail Deno type checking (79 errors); they pass with `--no-check` (77/77). (Proven)
- The export entitlement migration and `cardCheckoutPlan.ts` are uncommitted. (Proven)

## What is sound

Signature verification, idempotency by reference, atomic charge application with a snapshot check, server-bound card intents with exact amount matching, provider re-verification before disable and not-renew, and select-only subscription access (local).

## Order of work

1. **Today:** hotfix L1, L3. Review API logs.
2. **This week:** L2 and L4 by deploying the new webhook with its migrations and bootstrap, after N1 is verified in Paystack test mode. Until then, consider turning payments off.
3. **Before launch:** N1 to N4, H1, H2, H3, then L5 and L6.
4. **Acceptance test (test mode):** first card charge, renewal, failed renewal, cancel, MoMo approve and timeout, trial purchase, upgrade, downgrade, refund, account deletion.

## Paystack test-mode run, 2026-12-18 (local backend, Android emulator, ngrok webhook)

| Test | Result |
| --- | --- |
| Card, SME monthly, success | Plan active, webhook 200. **No recurring binding and no subscription code saved** |
| Cancel that card subscription in the app | **Fails** (`billing-schedule-downgrade`); plan stays active, Paystack subscription stays live |
| MoMo, SME monthly, success | Plan active, `payment_preference=momo` |
| MoMo, cancel then retry | **Retry refused with 409** until the 5-minute intent expires; app shows "Edge Function returned a non-2xx status code" |
| Card, declined | No access granted; no webhook received |
| Email Paystack rejects (`.test`) | **Checkout silently does nothing**; the intent still blocks retries |

- **N1 is now proven.** `subscription.create` arrives first, with `subscription_code`, `email_token`, `customer` and `plan`; `charge.success` has no `subscription` key. Bind from `subscription.create`.
- **H5 is proven** for abandoned checkouts: release the reservation on cancel, and show the server's error code.
- UI: the Paystack sheet overlaps the Android status bar.
- Not tested: renewal, failed renewal, MoMo failure from the provider, prorated upgrade, trial purchase, refund, underpayment against the new webhook.

### Fixes and retest, 2026-12-18 (local only, not deployed)

- **Linking (N1) fixed:** the webhook looks up the customer's subscription at Paystack (`_shared/paystackLookups.ts`) for first charges and renewals. Retest: binding saved; a simulated signed renewal extended access by a month; in-app cancel opened Paystack's manage page.
- **Retry lockout fixed:** `billing-upgrade-quote` releases an unpaid quote once Paystack reports it abandoned, failed or unknown. Retest: cancel then retry reopened checkout. The app now reads refusal codes from non-2xx responses.
- **Silent checkout fixed for bad emails:** undeliverable addresses fall back to a per-user address (unit tested). Other popup load errors are still swallowed by `react-native-paystack-webview`.
- Still not tested: a real Paystack renewal, failed renewal, upgrade, trial purchase, refund, underpayment attack.

### iOS Simulator run, 2026-12-18 (iPhone 17 Pro, same local backend)

- Passed: card payment and linking; in-app cancel through to Paystack's test page (`subscription.not_renew` set cancel-at-period-end, pending Free on 18 Jan); MoMo cancel then retry; MoMo payment; `.test` email replaced by the per-user address. The Paystack sheet respects the safe area (the overlap is Android only).
- **Card-then-MoMo downgrade fixed:** only subscriptions Paystack can still charge now count. A live card plan is handed to Paystack to cancel; once cancelled the downgrade schedules, and its cancel events leave the MoMo plan untouched. Checked through the functions with a real test subscription. MoMo checkout is now refused (quote and `paystack-momo-charge`) while a card subscription can still charge, or cannot be checked; verified with a real test subscription. The in-app message was not seen on a device.
- **Account deletion (N2) fixed:** `delete-account` disables chargeable card subscriptions on record first and refuses to delete if it cannot confirm that. Tested locally with a real test subscription and an unknown code. It needs the billing migrations applied first, or every deletion will be refused.
- **Upgrade overcharge (N3) fixed:** an upgrade now charges only the tier difference at the current cadence (Budget monthly to SME quarterly: GHS 10 for a full month), with quarterly recorded as the next billing cadence. Quote checked locally.
- **Janitor scheduled, report-only (L6 partly):** `20261218100000_schedule_subscription_janitor_report_only.sql` runs it daily at 01:15 UTC. Per environment it needs vault secrets `project_url` and `cron_secret` (matching `CRON_SECRET`), else it does nothing. Tested locally. Lapsed plans still do not expire until apply mode is scheduled with `ENABLE_AUTO_DOWNGRADE=true`.

### Coverage pass, 2026-12-18 (local only)

Lifecycle test with signed test events: trial purchase (MoMo, card), upgrade (MoMo, card), lapse to grace to Free, underpayment, forged metadata, replayed charge.

- **Fixed:** one-off card payments (trial purchase, upgrade) never expired, and upgraded users could not cancel. They are now recorded as renewed by hand (`payment_preference = momo`).
- **Fixed:** any new checkout, card included, is refused while a card subscription can still charge.
- **Fixed (H7):** `20261218110000_lock_profile_billing_fields.sql` stops users writing billing fields on `profiles`.
- **Still open, needs a decision:** refunds keep access (H4); no admin view of paid-but-not-served charges (H3); trial can be repeated by deleting the account (H6); app store policy (H1).
- **Still untested:** a renewal or failed renewal sent by Paystack itself; real devices.
