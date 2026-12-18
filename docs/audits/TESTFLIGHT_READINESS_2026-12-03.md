# TestFlight and internal testing readiness

Last reviewed: 2026-12-03

**Verdict: not ready to submit yet.** The app passes what could be tested locally. The blockers below are about the production backend and release setup, which local testing cannot cover.

## Blockers

| # | Item | Why it matters | Next step |
| --- | --- | --- | --- |
| B1 | Production database and Edge Functions not verified | The `production` EAS profile (used for TestFlight) targets Supabase project `etilowirjbuyknsfdtpt`; no access was available to inspect it. The app calls recent RPCs such as `apply_budget_mutation`, `read_budget_history_*` and `read_budget_cycle_totals`, and many migrations are untracked in git. If they are absent in production, budgets will not work | Someone with access compares `supabase migration list` and deployed functions against this tree, following `supabase/docs/OPERATOR_PREFLIGHT.md`, then applies what is missing |
| B2 | Phone sign-in function has no source here | `auth-phone-firebase` is invoked but not in `supabase/functions/` | Confirm it is deployed in production and test phone sign-in on a device |
| B3 | Work is uncommitted | A build would ship an unreviewed working tree with no commit to trace it to | Review, split and commit before building |
| B4 | Real-device sign-in untested | Apple, Google and phone sign-in cannot be exercised this way; email code sign-in is development-only | First TestFlight build: test all three before inviting testers |

## Verified (local Docker database only)

- TypeScript clean; Jest 1607 of 1607.
- iOS release build for the simulator succeeds; its bundle contains only the local Supabase address.
- On that release build: existing session restored, Home and Budget totals, Expenses list and layout, business setup (saved), a sale (saved), tax calculator.
- Debug builds, earlier: sign-up, budget setup, expense entry, totals refresh, Back navigation on both platforms.
- Two changes made after the release build are covered by typecheck and tests only, not seen on screen: the sync hint hiding on scroll, and the round edit/delete buttons on Expenses.

## Fixed in this pass

Offline writes flush on reconnect and Expenses reloads (not exercised end to end: the simulator cannot be taken offline on its own); plain-language AI error; empty-name error message; "1 change" plurals; pending business count refreshes; tax-rule notice wording; "Pull down to refresh" overlapping the card; two stale or violating tests.

## Not tested

Payments (Paystack), push delivery, MoMo import, receipt scanning, AI responses (no local key), debt and recurring creation, account deletion, a physical device, any Android release build (host disk about 8 GB free), Android after the totals-owner and reconnect changes.

## Needs an owner decision

- Business Net Profit counts collected VAT as profit.
- Learn shows "Reviewer and verification dates recorded for 0 of 41 lessons" to users.
- Saving an expense can spin for several seconds while it waits for the server.
- Whether the production tax rule is marked validated (`tax_config.validated_at`).

## Housekeeping

`expo-doctor`: 8 packages a patch version behind and a duplicate-dependency warning. `expo lint` reports 112 errors, mostly React Compiler rules; none are `rules-of-hooks` or unresolved imports.
