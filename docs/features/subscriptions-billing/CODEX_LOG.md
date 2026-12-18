# Subscription and billing execution log

## Item 22 ledger

| ID | Scenario | Status | Platform | Evidence | Date |
| --- | --- | --- | --- | --- | --- |
| D-J1 | Card cancellation reaches Paystack | Partial | Local flow implementation; test mode not run | `utils/subscriptionDowngradeFlow.ts`; `app/upgrade.tsx`; `app/subscription.tsx` | 2026-12-05 |
| D-J2 | Server error codes map to plain messages | Partial | Focused Jest mapping checks passed | `utils/billingDowngradeErrors.ts`; 37 assertions | 2026-12-05 |
| D-J3 | Confirm cancellation and effective date | Partial | Shared confirmation wired on both screens; no UI test | `components/CancelPlanDialog.tsx`; `app/upgrade.tsx`; `app/subscription.tsx` | 2026-12-05 |
| D-J4 | Keep plan / undo cancellation | Partial | Mobile Money undo implemented; card restart fails closed for provider confirmation | `billing-schedule-downgrade/index.ts`; focused flow test | 2026-12-05 |
| D-J5 | Stop plan during Mobile Money grace | Partial | Local endpoint schedules to grace end; Deno/device checks not run | `billing-schedule-downgrade/index.ts`; `CancelPlanDialog.tsx` | 2026-12-05 |
| D-J6 | Clear Paystack hand-off and return state | Partial | Return copy and foreground tier refresh implemented; provider/webhook flow not run | `app/upgrade.tsx`; `app/subscription.tsx` | 2026-12-05 |
| D-J7 | Local janitor coverage and operator runbook | Partial | Cancellation cases added; Deno unavailable; no hosted schedule/flag changed | `subscription-janitor/index.test.ts`; `supabase/docs/SUBSCRIPTION_JANITOR_RUNBOOK.md` | 2026-12-05 |
| E22a | Mobile Money cancellation | Not run | — | — | 2026-12-05 |
| E22b | Card cancellation, Paystack test mode | Not run | — | — | 2026-12-05 |
| E22c | Undo before period end | Not run | — | — | 2026-12-05 |
| E22d | Period end and Free access | Not run | — | — | 2026-12-05 |
| E22e | Grace, pending, trial and scheduled states | Not run | — | — | 2026-12-05 |
| E22f | Double tap, offline, server error, webhook replay | Not run | — | — | 2026-12-05 |
| E22g | Local janitor report-only/apply and idempotency | Not run | — | — | 2026-12-05 |
| E22h | Cancellation/refund copy and support route | Not run | — | — | 2026-12-05 |

## 2026-12-05 — Priority gate and D-J1 source finding

- Owner confirmed there are paying card subscribers. No hosted project was queried. Per the handoff, item 22 precedes the unfinished Expense Phase D checks.
- D-J1 is confirmed in current local source, not in Paystack test mode: `billing-schedule-downgrade` returns HTTP 409 `provider_cancellation_required` (or `provider_plan_change_requires_provider_update`) for verified card bindings. Supabase Functions returns `data: null` for non-2xx and keeps the JSON `Response` on `error.context`. `app/upgrade.tsx` currently checks only `data?.error`, so it misses both codes and falls through to the generic error path. The provider cancellation/manage-link hand-off is therefore unreachable in that path.
- This source finding means a subscriber who already tried to cancel may still be set to renew. The owner should check Paystack for prior cancellation attempts; no Paystack account or subscriber state was accessed here.
- No code, provider, database, device, shared service, migration, or deployment was changed for this finding. D-J1 test-mode reproduction and the remaining item 22 work are open.

## 2026-12-05 — D-J1/D-J2 local repair checkpoint

- Updated `app/upgrade.tsx` to read the schedule error code from the Supabase Functions error `Response` context and enter the Paystack hand-off for the two explicit provider-required codes. Captured the narrowed Supabase client for the async callback.
- Added `utils/billingDowngradeErrors.ts` and focused regression coverage for both 409 codes, malformed error contexts, every code emitted by `billing-schedule-downgrade`, unknown/inherited property keys, safe Paystack URL validation, and rejected manage-link/openURL paths.
- The independent Sol payment review found that Android can include the private management URL in a rejected native `openURL` error. The hand-off now catches this path and reports only a fixed operation error; no URL is logged or sent to telemetry.
- Checks: focused Jest 31/31 passed after P2 (one Metro listener, PID 47459, expected mobile-app cwd; `/status` showed `packager-status:running` in the in-app browser); mobile TypeScript passed after a follow-up narrowing fix with the same P2 check.
- Status: D-J1 and D-J2 remain **Partial** until the exact card flow is exercised in Paystack test mode and on-device. No provider API, database, subscriber row, hosted project, shared service, or external state was accessed or changed.

## 2026-12-05 — Local payment cancellation implementation checkpoint

- Connected one shared confirmation dialog to the Upgrade Plan and My subscription screens. The dialog states the access end date, keeps unknown payment methods fail-closed, and routes card users to the existing verified Paystack manage-link path.
- Extended the authenticated downgrade endpoint for Mobile Money cancellation undo and Mobile Money grace-period cancellation. Grace stops schedule Free at `grace_period_end`; card plans still require the Paystack hand-off. Conditional updates use the previously read subscription state and date.
- Added foreground refresh for the tier/subscription after returning from an external billing page. The app copy says the plan is not cancelled until Paystack confirms it.
- Added scheduled-cancellation cases to the janitor report-only/apply test source and wrote the owner-operated runbook. Report-only remains the default; this work did not invoke the janitor, enable apply, change a schedule, or access a hosted project.
- Verification: focused mobile Jest passed 43/43; mobile `tsc --noEmit` passed. P2 preflight before checks showed one Metro listener (PID 47459, mobile-app cwd) and `/status` `packager-status:running`. Deno is unavailable, so the edge-function and janitor suites were not run. No UI/device tests were run, per owner instruction.
- Runtime limits: no Paystack test credentials/account were available, and no provider request or real cancellation was made. The card path, webhook confirmation, grace behavior, janitor runtime, and exact end-to-end state remain unverified; do not report these scenarios as end-to-end complete.
- No database rows, hosted project, payment provider, shared service, migration, or deployment changed.
