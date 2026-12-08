# Codex handoff: subscriptions and billing

Written 2026-12-05 (moved from the expense management handoff). Scope: `cediwise-mobile-app/` and `supabase/`. Read `CURRENT_STATE.md` and `IMPLEMENTATION_PLAN.md` beside this file; current source overrides both.

**Read first:** `AGENTS.md`, then sections 0 (hard rules), blocker protocol, preflight, 1-4 (environment, agents, skills, UI rules including "State transitions" and "Plain language and clarity") and 7-9 (cautions, completion rules, notes) of `docs/features/expense-management/CODEX_HANDOFF.md`. They apply here unchanged. "Section 4" below means that file's section 4. Item and scenario IDs keep their original numbers.

**Start** only when the owner says so. Do not run this alongside another agent editing the same checkout and screens.

## Work order

**Priority (owner instruction, 2026-12-05): do item 22 first.** Card cancellation is probably broken, so a subscriber who tries to cancel could keep being charged.
- Order: item 22 (starting with D-J1: reproduce it in Paystack test mode, then fix), then item 21, then the UI passes. Item 22 does not wait for item 21; its pricing and onboarding copy is added when those screens are built.
- **If CediWise has paying card subscribers, item 22 also comes before finishing the expense management work.** Ask the owner whether it does; do not query a hosted project to find out. If the answer is unknown, treat it as yes and say so.
- If D-J1 is confirmed, tell the owner at once: subscribers who already tried to cancel may still be renewing and need checking in Paystack. The owner does that check.

### Phase I: pricing page (owner requirement, 2026-12-05)
21. Users can see plans, trial and payment options clearly before paying. `app/upgrade.tsx` already has plan cards, monthly/quarterly, Mobile Money/Card and checkout: **improve this screen, do not build a second paywall or checkout path.** This item allows a layout redesign of that screen; payment, entitlement and webhook logic stay unchanged.
    - **Show:** Free, Smart Budget and SME Ledger side by side or in a simple comparison, saying in plain words what each includes. List expense CSV export as paid (item 18).
    - **Prices:** from the server catalog (`useMobilePlanCatalog`, `billing-plan-catalog`); amounts are defined in `supabase/functions/_shared/plans.ts`. Hardcode no new price or saving percentage (the screen shows "-13%": derive it). If the catalog cannot load, say so or use the existing fallback only if it matches the server.
    - **Trial:** who is eligible, how long (30 days through 19 December 2026, 15 days from 20 December 2026; `getTrialDays`, server issues the real dates), the user's end date and days left, what happens when it ends, and when they can choose a plan (today: 5 days or fewer left).
    - **Payment:** Mobile Money (MTN, Telecel, AirtelTigo) and Card through Paystack. For each, state whether it renews automatically or must be paid again each period.
    - **Subscription questions:** when the charge happens, monthly vs quarterly, how to cancel, what happens after cancel or a failed payment, switching plans, what happens to saved data on Free, refunds, where to get help. Link Terms, Privacy and "My subscription" (`app/subscription.tsx`).
    - **Owner decisions (2026-12-05):** the trial needs **no payment method**; users can **cancel anytime**. Show "Cancel anytime" only once item 22 passes, because cancelling does not work end to end today. **Refunds:** no refunds for unused time; duplicate or mistaken charges are always refunded through support. Before release, the owner confirms with legal advice whether Ghana's Electronic Transactions Act 2008 (Act 772) requires a cooling-off refund. Copy: "Cancel anytime. You keep your plan until {date}. We don't refund unused time, but we always refund duplicate or mistaken charges. Contact support." Add the support route; do not build automatic refunds.
    - **Verify every other claim** in `supabase/functions/` and billing docs before writing it. Unknown policy is **Needs owner**.
    - **Reachable** by every user, including paid and trial, from Profile and from every lock or upgrade prompt.
    - **Onboarding step:** tracked in `docs/features/onboarding-personalization/CODEX_HANDOFF.md`; it reuses this screen's components, so build this item first.
    - **Keep consistent:** compare with `cediwise-web-official/src/routes/pricing.tsx` (and `/pricing.md`) and report any difference in features or prices; change web only if the owner asks.
    - **Store rules:** report whether paying through Paystack for digital features is permitted for the iOS and Android release; do not assume it is. **Needs owner** before submission.
    - Tests first for derived saving, trial text and per-state display; test-mode keys only; then device check on iOS and Android (E21).

### Phase J: cancel anytime (owner requirement, 2026-12-05)
22. Users can cancel any paid plan at any time, simply and in the app, and keep paid access until the end of the period they paid for. The code has a cancellation path, but it is hard to find and the card path is broken.

    **How it works today** (source read 2026-12-05, not run):
    - **Button:** "Cancel subscription" is a small link under "Looking to downgrade?" at the bottom of `app/upgrade.tsx`. "My subscription" (`app/subscription.tsx`) has no cancel button, only "Change Plan" and, for card, "Manage card subscription". The link is hidden on trial, which is correct: a trial has nothing to cancel.
    - **Mobile Money:** `billing-schedule-downgrade` sets `cancel_at_period_end`, `pending_tier = free` and the start date at period end. Mobile Money is paid each period and never charged automatically, so nothing else charges the user. Access ends at `current_period_end`. Both the app (`getTierInfo`) and the server tier check stop paid access after that date. The row is changed to Free only by `subscription-janitor`, which writes only with `mode=apply`, `ENABLE_AUTO_DOWNGRADE=true` and a hosted schedule. None of these is confirmed.
    - **Card (auto-renews through Paystack):** the server refuses with HTTP 409 `provider_cancellation_required` and expects the app to open the Paystack manage page (`billing-paystack-manage-link`). After the user cancels there, `paystack-webhook` handles `subscription.disable` / `subscription.not_renew`, schedules the cancellation and keeps access to period end.

    **Defects:**
    - **D-J1, card cancel never reaches Paystack (likely; confirm by running).** `supabase.functions.invoke` (functions-js 2.95.3) returns `data: null` for any non-2xx response. So `data?.error === "provider_cancellation_required"` in `app/upgrade.tsx` (`handleDowngrade`) never matches. The user sees "Error" with "Edge Function returned a non-2xx status code", and the **card keeps renewing**. Read the error body from `error.context` the way `utils/smeReceiptOcr.ts` does. The same bug affects card SME → Smart Budget.
    - **D-J2, raw server codes shown to users.** Messages like "subscription_not_active" appear as-is. Map every code to plain words (section 4).
    - **D-J3, no confirmation.** One tap schedules cancellation. Add a confirmation that states the access end date and what stays on Free.
    - **D-J4, no undo.** After scheduling, the screen only says "Downgrade to Free scheduled". Add "Keep my plan" before the period ends: clear the schedule for Mobile Money; for card, it must match Paystack's state. If Paystack cannot re-enable a cancelled subscription, say so plainly. Report what Paystack supports before building.
    - **D-J5, grace period (owner decision: "Stop my plan").** `billing-schedule-downgrade` refuses non-`active` rows, so a Mobile Money user in grace cannot cancel. Offer "Stop my plan" with: "You don't owe anything. Your plan stops on {grace end}, then you move to Free. Your data stays." Payment reminders stop, access continues to the grace end and nothing is charged. Card users in grace go to the Paystack hand-off. If this needs a new status or column, propose the migration to the owner first.
    - **D-J6, card hand-off is unclear.** The app says "Finish cancellation with Paystack" before the user has done anything. On return, refresh the tier. Show "Cancelled. Access until {date}" only after the webhook confirms; otherwise show "Not finished yet" with a way to reopen Paystack.
    - **D-J7, the period-end switch to Free is unconfirmed (owner decision: report first, then enable).** Locally: make sure `subscription-janitor` covers scheduled cancellations, grace-period "Stop my plan", overdue Mobile Money and ended trials, with tests in report-only and apply modes. Write an operator runbook in `supabase/docs/`: (1) schedule it daily in report-only mode for about a week; (2) the owner reviews each day's candidate list; (3) switch on `mode=apply` and `ENABLE_AUTO_DOWNGRADE=true` on the same daily schedule; (4) alert when a run fails or is missing. **Do not schedule, enable or run it against any hosted project.** The owner does that.

    **Build (smallest change; no new migration without owner approval):**
    - A visible "Cancel plan" action on "My subscription", plus the existing link on the upgrade screen. Both use one shared flow.
    - The flow is the same for every payment method: confirm → cancel (in app for Mobile Money, Paystack hand-off for card) → clear result with the access end date → "Keep my plan" until then.
    - Plain-language copy on the pricing screen, onboarding and "My subscription": "Cancel anytime. You keep your plan until {date}, then move to Free. Your data stays."
    - Animated state changes per section 4.
    - Tests first: the invoke error-body handling (non-2xx with a JSON body), each error code mapped to text, confirm/cancel/undo per payment method, and webhook replay (no double schedule). Then a device check on iOS and Android with Paystack **test mode only** (E22).

### UI passes for these screens
Apply items 19 (state transitions) and 20 (plain language) from the expense handoff to the pricing and subscription screens (`app/upgrade.tsx`, `app/subscription.tsx`): record each instant change and each before → after text; the owner reviews wording before sign-off. Ledger rows: `G-subscriptions-billing`, `H-subscriptions-billing`.

## Test scenarios

| ID | Setup → action → expected |
| --- | --- |
| E21a | Free, on trial (over 5 days, 5 or fewer), paid monthly, paid quarterly, payment pending, cancelled, expired → correct plan, dates and available actions |
| E21b | Catalog fails or offline → no wrong or blank price; retry works |
| E21c | Displayed price = server quote = Paystack test screen, for each plan and both payment methods |
| E21d | Device date around 20 December 2026 → trial length text matches the server rule |
| E21e | Every upgrade or lock prompt and Profile → reaches this one screen |
| E22a | Mobile Money monthly, cancel from "My subscription" → confirmation with date; after confirm: scheduled, access unchanged until period end, no charge request |
| E22b | Card (test mode), cancel → Paystack page opens (not a generic error); cancel there; return → "Cancelled, access until {date}" only after the webhook; leave without cancelling → "Not finished yet" |
| E22c | "Keep my plan" before the period end → schedule cleared (Mobile Money) or the documented Paystack behaviour (card); plan renews as before |
| E22d | Period ends → Free on both app and server; data kept; expense export and AI limits follow Free |
| E22e | Mobile Money in grace → "Stop my plan" shows the approved message; reminders stop; Free after the grace end; nothing charged. Pending payment, trial, already scheduled → plain message each; no raw codes |
| E22f | Double tap, offline, server error, webhook replayed twice → one schedule, clear retry, nothing lost |
| E22g | Local janitor, report-only → lists the expected candidates and changes nothing; apply mode with the flag → moves each to Free once; rerun changes nothing |
| E22h | Pricing, onboarding and "My subscription" show the approved refund and cancel wording, with a working support route |

Also run E19a, E19b, E20b (expense handoff) on these screens, and R11.
