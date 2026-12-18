# Subscriptions and billing: implementation plan

**Feature ID:** CW-MOB-15
**Last reviewed:** 2026-12-02
**Status:** Partially implemented locally. CW-MOB-18 added server-owned subscription writes, a client read-only policy, atomic AI quota reservations, and a mobile plan catalog. Hosted compatibility/provider behavior remains unverified; see `CURRENT_STATE.md` and `IMPROVEMENTS.md`.
**Scope source:** `CURRENT_STATE.md` and every recommendation in `IMPROVEMENTS.md`.
**Related plan:** `SaS-Next-Steps.md` (repository root). Its tasks T0.5 (plan catalog), T0.6 (entitlements) and T1.9 (outcome billing) build on this feature; see "Cross-plan dependencies".

## Purpose

Make paid access follow payment, make renewals reliable for MoMo subscribers, and make prices and states consistent, before any service tier is sold on top of this billing system.

All findings are source observations. Each work package starts by confirming the observation against the live project (read-only) where it depends on live state.

## Decisions that gate work

| Decision | Blocks | Provisional default (from current source and published terms) |
| --- | --- | --- |
| Approved amounts, cadence, grace | WP5 | GHS 15/39 and 25/65; monthly and quarterly; 5-day grace |
| Moment a payment grants access | WP3, WP6 | Verified webhook; reconciliation as recovery |
| Grace-period payment: period restarts from payment date or due date | WP3 | **Selected: Option A.** Early/on-time and in-grace payments start at the later of payment time and current period end; post-grace expiry starts at payment time. |
| Refund and dispute policy | WP9, WP10 | None; record-only until decided |
| Trial length, early-bird length, running trials | WP7 | **Selected: 30 days through 19 Dec 2026, 15 days from 20 Dec 2026.** No early-bird duration; existing `trial_ends_at` values stay unchanged. |

Work not listed against a decision can start now. Using a provisional default is acceptable for tests and internal builds; changing what users are charged or told still needs owner approval.

## Order of work

| # | Package | Improvement | Priority | Effort | Depends on |
| --- | --- | --- | --- | --- | --- |
| WP0 | Test seam for pure billing logic | B1 (first half) | P1 | S | — |
| WP1 | Server-owned entitlement writes | A2 | P0 | M | — |
| WP2 | Authenticated, observable janitor | A3 | P1 | S | — |
| WP3 | Atomic charge application and period anchor | A4 | P1 | M | WP0 |
| WP4 | MoMo renewal and trial-end reminders | B2 | P1 | M | WP2 |
| WP5 | One plan catalog | A1 | P1 | M | — |
| WP6 | Explicit checkout and entitlement states in the app | B1 (second half) | P1 | M | WP0, WP3 |
| WP7 | Trial length change (if approved) | TR1 | Decision | S | WP1, WP4, WP5 |
| WP8 | Offline entitlement cache | B3 | P2 | S | WP1 |
| WP9 | Refund and dispute events | C2 | P2 | M | WP3 |
| WP10 | Receipts, cancellation, payment history | C1 | P2 | L | WP9 |
| WP11 | Set-based janitor | D1 | P3 | S | WP3 |

WP0, WP1, WP2 and WP5 touch different files and can run in parallel.

## Work packages

### WP0 — Test seam for pure billing logic

- **Files:** `supabase/functions/_shared/proration.ts`; new `supabase/functions/_shared/proration.test.ts`; new `supabase/functions/_shared/subscriptionTransitions.ts` and its test; `supabase/functions/paystack-webhook/index.ts` (extraction only).
- **Tasks:**
  - [x] Add Deno tests for `computeProratedTierUpgrade`: same cadence, monthly-to-quarterly special case, the 98% snap, whole-cedi rounding, minimum charge, expired period, non-upgrade.
  - [x] Extract pure state/patch helpers for standard and prorated `charge.success`, `charge.failed`, `subscription.disable` and `subscription.not_renew` behavior without changing billing semantics.
  - [x] Add characterization tests for the extracted transitions and current month-end/proration behavior. Deno execution remains unverified because Deno is unavailable in this environment.
- **Acceptance:** run focused Deno tests for the new helpers and proration cases; the webhook's observable behavior is unchanged. The tests are authored, but execution is pending because Deno is unavailable in this environment.

### WP1 — Server-owned entitlement writes (P0)

- **Files:** new timestamped migration under `supabase/migrations/`; `cediwise-mobile-app/contexts/TierContext.tsx` (lines 138, 188, 244); `cediwise-mobile-app/app/upgrade.tsx` (line 587); new pgTAP tests.
- **Tasks:**
  - [ ] Confirm hosted `subscriptions` policies with read-only access; hosted state was excluded by the local-only decision.
  - [x] Inventory mobile trial and downgrade writes and the subscription columns they changed.
  - [x] Locally implement authenticated `billing-bootstrap-subscription` and `billing-schedule-downgrade` Edge Functions instead of the proposed RPCs.
  - [x] Remove the corresponding direct mobile writes and restrict local client grants to own-row SELECT.
  - [ ] Prove compatibility with old write-capable app builds before hosted rollout. The local select-only policy rejects old client writes, so the minimum-version retirement sequence must come first.
- **Local acceptance:** pgTAP checks prove client subscription writes are denied; anonymous function calls return 401. Authenticated device flow, old-client compatibility and hosted policy remain unverified.
- **Rollout:** Do not promote the select-only policy until a compatible app release and update-floor retirement plan are ready.

### WP2 — Authenticated, observable janitor

- **Files:** `supabase/functions/subscription-janitor/index.ts`; `supabase/config.toml` comment; `supabase/docs/nonschema-infra-inventory` entry; a small migration for a heartbeat table; `cediwise-dashboard/app/(dashboard)/subscriptions/`.
- **Tasks:**
  - [x] Require the internal service token on every non-OPTIONS request; only POST is accepted.
  - [x] Default to report-only, allow candidates to be reviewed with auto-downgrade disabled, and require explicit `mode=apply` plus `ENABLE_AUTO_DOWNGRADE=true` before writes.
  - [x] Write one heartbeat row per run with counts.
  - [x] Show last successful apply, latest attempt and a stale warning on the admin subscriptions page.
  - [x] Document the schedule contract, internal token header/secret fallback and `ENABLE_AUTO_DOWNGRADE` in `supabase/README.md`. Hosted schedule values remain an operator verification item.
- **Acceptance:** Focused Deno tests are authored but were not run because Deno is unavailable. Owner confirmation of the hosted schedule and review of a report-only run remain required before enabling writes.

## Local implementation update (2026-12-01)

- WP0 transition/proration tests and pure helpers are present in local source. `git diff --check` passed; Deno test execution is blocked because the `deno` executable is unavailable.
- WP2 local handler now authenticates internal calls, defaults to report-only, requires explicit apply mode plus the feature flag for writes, guards stale candidate rows, continues after individual write failures, and reports capped results. Its tests are authored but unrun.
- The heartbeat schema, dashboard last-run/stale indicator and local operator contract are present. Hosted schedule compatibility and review of a hosted report-only run are not established. No migration or hosted operation was performed.

### WP3 — Atomic charge application and period anchor

- **Files:** new migration with an `apply_paystack_charge(...)` SQL function; `supabase/functions/paystack-webhook/index.ts`; `supabase/functions/paystack-momo-status/index.ts`; WP0 tests.
- **Tasks:**
  - [x] Add a transaction-scoped SQL function that atomically claims references, locks per user, checks the expected snapshot and applies the subscription update.
  - [x] Use it for standard and prorated charge success.
  - [x] Apply the selected Option A period anchor for monthly and quarterly charges.
  - [x] Add pgTAP atomicity cases and Deno transition cases.
  - [x] Bind card checkout to server-issued, expiring quote references; record paid but unapplicable charges for reconciliation.
- **Local acceptance:** the isolated Docker billing atomicity pgTAP suite passed all 47 assertions on 2026-12-02. Focused billing Deno tests passed 36/36, including protocol, recovery and signature helper tests; a local synthetic timestamped webhook signature returned 200 and an invalid signature returned 401. Mobile TypeScript, focused ESLint, and checkout-recovery Jest checks passed. Paystack API verification, actual test checkout, hosted webhook behavior, and device behavior remain unverified.
- **12/02 source hardening:** The atomic charge RPC records paid-period proof and initial recurring-code ownership with the applied reference. Card recovery verifies the server-issued reference and reuses atomic webhook application; app restart, foreground and backoff retries cover missed webhook callbacks; strict app protocol blocks legacy clients from initiating charge without the server reference. Webhook verification supports Paystack's current signing-secret format and legacy signature format. The pgTAP suite validates atomic apply, and a temporary unrelated admin migration was omitted only from the isolated scratch replay because a fresh auth.users index ownership error blocked it; tracked migrations were unchanged.
- **Rollout:** Paystack test mode first. Live verification only with owner approval.

### WP4 — MoMo renewal and trial-end reminders

- **Files:** new `supabase/functions/subscription-reminders/`; existing `subscription_reminders`; mobile deep link to `app/upgrade.tsx`.
- **Tasks:**
  - [x] Query subscribers due at T-3, T-1 and T0 for MoMo renewal, and T-3 and T-1 for trial end.
  - [x] Claim reminders before sending; the unique key suppresses duplicates.
  - [x] Send opted-in push reminders with a deep link that preselects the plan and cadence; same-plan MoMo renewal quotes are allowed only within three days of due date or in grace.
  - [x] Log accepted sends as `reminder_sent` through the server function.
- **Local status:** Focused Deno tests cover offsets, duplicate suppression and excluded plans, but Deno is unavailable. Device navigation and hosted schedule configuration remain unverified.

### WP5 — One plan catalog

- **Files:** `supabase/functions/_shared/plans.ts`; `cediwise-dashboard/lib/constants/pricing.ts`; `cediwise-mobile-app/constants/billingPlans.ts`, `app/upgrade.tsx`, `app/subscription.tsx`, `app/(tabs)/sme.tsx`, `app/terms.tsx`; `cediwise-web-official/src/routes/pricing.tsx`, `terms.tsx`.
- **Tasks:**
  - [x] Use a public typed `billing-plan-catalog` Edge Function from the canonical charge map; mobile validates schema and plan keys.
  - [x] Centralize server amounts in `PLAN_AMOUNT_PESEWAS`; card and MoMo maps reference these values.
  - [x] Add cadence-specific dashboard constants and use monthly-equivalent revenue for quarterly plans.
  - [x] Replace mobile upgrade, subscription-details and SME-upsell display prices with catalog values; checkout requires a fresh quote and rejects plan/amount mismatches.
  - [x] Reconcile the web pricing display and legal price copy with the approved GHS amounts and monthly/quarterly cadence.
  - [x] Provide a last-known catalog fallback; verify its behavior on a device before release.
- **Local acceptance:** catalog, quote, quarterly revenue normalization and legal-copy source are consistent. Network-outage behavior is implemented in source; device behavior remains unverified.

### WP6 — Explicit checkout and entitlement states in the app

- **Files:** `cediwise-mobile-app/app/upgrade.tsx`, `app/subscription.tsx`, `utils/subscriptionReconciliation.ts`, `contexts/TierContext.tsx`.
- **Tasks:**
  - [x] Map server subscription states to user-facing pending, active, renewal due, in grace, cancelled and expired states.
  - [x] Display cadence, period end, payment preference and recovery guidance.
  - [x] Require a fresh checkout quote and server reference; reconcile payment completion from the server subscription state.
- **Local acceptance:** status and entitlement unit tests pass. Device behavior, large-text rendering, screen-reader behavior and provider timeout recovery remain unverified.

### WP7 — Approved dated trial policy (30 days, then 15 from 20 Dec 2026)

- **Files:** the `start_trial()` routine from WP1; `cediwise-mobile-app/utils/tierGate.ts` and its test; `app/upgrade.tsx:210`; `app/subscription.tsx:446`; `app/terms.tsx`; `cediwise-web-official/src/routes/pricing.tsx`, `terms.tsx`.
- **Tasks:**
  - [x] Record the decision: 30 days through 19 December 2026 and 15 days from 20 December 2026; no early-bird duration; existing end dates unchanged.
  - [x] Set server bootstrap to the dated rule (`_shared/trialPolicy.ts`) and preserve existing rows; keep `getTrialDays()` aligned for display.
  - [ ] Verify what the deployed function does and decide whether trials created with a flat 15 days since 2026-12-02 should be extended (owner decision; no hosted access used).
  - [x] Update mobile/web pricing and terms, FAQ and public LLM copy; remove the obsolete trial effective date while keeping the scheduled price-change date.
  - [x] Replace the 10-day prompt threshold with 5 days.
- **Local status:** Mobile trial tests passed (9/9); mobile/web TypeScript checks passed. Local bootstrap requests, hosted rollout and device behavior are unverified.

### WP8 — Offline entitlement cache

- **Files:** `cediwise-mobile-app/contexts/TierContext.tsx`; a per-user storage helper.
- **Tasks:**
  - [x] Cache the last server-confirmed tier with its period or grace end, keyed by user.
  - [x] On fetch failure, use a recent eligible cache, bounded to 24 hours and the entitlement end; clear it on logout/account switch.
- **Local acceptance:** unit tests cover valid/expired cache, account scope, trial/grace expiry and scheduled downgrade. Device outage behavior remains to be exercised.

### WP9 — Refund and dispute events

- **Tasks:**
  - [x] Add signed-webhook handling for refund and dispute lifecycle events using idempotent minimal records.
  - [x] Keep refund and dispute events record-only; do not change entitlements while policy is undecided.
  - [x] Add a user-scoped payment-event table and restrict legacy activity-log access to service-role clients.
- **Local status:** Schema and webhook source are drafted. Hosted migration/webhook behavior and Deno tests are unverified.

### WP10 — Receipts, cancellation and payment history

- **Implemented locally:** payment-event ledger and own-row history display; card users can request a Paystack-hosted subscription-management link only through a service-written recurring binding. Paystack's hosted management page supports updating authorization or cancelling the provider subscription. MoMo remains manual renewal and uses the server-scheduled end-of-period downgrade.
- The janitor applies due end-of-period cancellations, and webhook handling records Paystack's `subscription.not_renew` signal and invoice payment failures. Failed-invoice handling verifies the current provider invoice before changing access. A service-only paid-period ledger stores validated plan, cadence and dates atomically with charge application.
- **12/02 source hardening:** Paid-period evidence and the first recurring binding are now inside the atomic charge transaction. A trial checkout is refused when a paid tier is already pending, and activation joins contiguous applied periods so overlapping trial purchases cannot discard paid time. Janitor heartbeat records and dashboard diagnostics include trial-payment review and failure counts.
- Card and MoMo charge entry points now claim a shared per-user reservation under an advisory lock; it rechecks the subscription's pending trial tier under the same lock. The separate partial indexes remain defense in depth. The migration stops if old live references or concurrent MoMo attempts need operator settlement first, rather than silently invalidating or discarding them.
- **Acceptance evidence:** source and focused static checks only; the provider endpoint was not called and card cancellation was not exercised in Paystack test mode. Payment event references and amounts are shown in-app; provider receipt URLs are not available in the current event contract.
- **Rollout:** requires applying the local migration, deploying the function and validating in Paystack test mode before claiming runtime completion.
- Existing provider subscriptions must be mapped to accounts from independently verified Paystack ownership evidence before the new binding table is relied on for their renewals or cancellation. Existing client-writable subscription fields are not sufficient evidence, so hosted provider mapping remains an operator rollout step.

### WP11 — Set-based janitor

- Replace per-row loops with SQL functions when subscriber volume warrants it. No measured need today.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** Proposed, not approved. Source: the D-series (or E-series) items added to `IMPROVEMENTS.md` on 2026-11-25. No task below may start until its approval gate is closed. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| E1 trial covers one pay cycle | Owner decides TR1 | Alternative input to WP7 | With WP7 |
| E2 grace anchor to original due date | Not selected; Option A is selected above | Alternative to WP3's selected behavior | Deferred |
| E3 longer prepaid periods | Owner approves pricing | Adds plans to WP5 catalog | After WP5 |

### WP12 — Trial that covers one pay cycle (E1, deferred alternative)

- **Tasks:**
  - [ ] Alternative to the selected trial policy; deferred unless the owner explicitly revisits TR1. It does not change WP7.
  - [ ] On expiry, downgrade to free with paid features locked (no data removed); pair with WP4 reminders.
- **Acceptance:** trial end follows the chosen rule on every app build; user data stays intact after downgrade.

### WP13 — Grace payments anchored to the original due date (E2)

- **Tasks:**
  - [ ] Depends on WP0. Transition fixtures: early, on-time, within-grace (extend from due date), post-expiry (start from payment date), monthly and quarterly.
  - [ ] Depends on the fixtures and WP3. Apply in the claim-and-apply SQL function.
- **Acceptance:** no fixture grants grace days for free; existing subscribers' dates change only per the approved rule.

### WP14 — Longer prepaid periods (E3)

- **Tasks:**
  - [ ] Depends on WP5. Add owner-approved quarterly/annual prepaid prices to the catalog; CI price check covers them.
- **Acceptance:** charged amount and displayed price match on every surface.


## Cross-plan dependencies (`SaS-Next-Steps.md`)

- **T0.6 entitlements** backfills and gates from `subscriptions`. WP1 should land first, otherwise a user-writable table becomes the source of service entitlements.
- **T0.6 expiry** relies on `subscription-janitor`. WP2 should land first.
- **T1.9 MoMo outcome fees** are added to the next MoMo renewal. That depends on WP3 (correct, single application of a charge) and WP4 (subscribers actually renew).
- **T0.5 catalog** and WP5 are the same work; do it once.

## Data, compatibility and rollback

Preserve plan codes and active subscription records. Payment references and webhooks stay idempotent. Migrations are additive first; the policy tightening in WP1 is the only contract step and waits for old builds to age out. Roll back with forward corrections; never drop user rows. No price, charge, entitlement or cancellation behavior changes without matching provider configuration and approved terms.

## Verification commands

Local checks completed on 2026-12-02 are recorded under WP6 and in `CURRENT_STATE.md`. The commands below remain the broader release checklist; hosted and device behavior still need their separate evidence.

- `cd cediwise-mobile-app && npm test -- --runInBand`
- `cd cediwise-mobile-app && npm run lint`
- `cd cediwise-dashboard && npm test`
- `cd cediwise-dashboard && npm run lint`
- `cd cediwise-dashboard && npm run build`
- `cd cediwise-web-official && npm test`
- `cd cediwise-web-official && npm run build`
- `deno test supabase/functions/_shared/proration.test.ts supabase/functions/_shared/subscriptionTransitions.test.ts supabase/functions/subscription-janitor/index.test.ts` (authored; not run in this environment because Deno is unavailable).
- `npx supabase test db` against the local stack once pgTAP tests exist.

## Review and release exit criteria

- Keep source tests, local database behavior, device behavior, deployment state and production behavior as separate evidence.
- Database pushes, function deployments and live Paystack checks are owner operations and need explicit approval.
- Update `CURRENT_STATE.md` only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every work package has evidence for its acceptance line, and open decisions are either recorded or their dependent package remains unstarted.
