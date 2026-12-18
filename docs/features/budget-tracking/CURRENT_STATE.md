# CW-MOB-04 — Budget tracking

**Last reviewed:** 2026-12-07
**Evidence status:** Source paths and working-tree behavior reviewed. Remote schema state, deployed configuration, and device/runtime behavior are not implied.

## 1. Purpose and problem solved

Helps a user plan income across a payday cycle, set spending allocations, and see how planned amounts compare with recorded transactions. It combines cycle setup, category budgets, income, rollover, reconciliation, and synchronization rather than acting as a bank account.

## 2. Target user and expected outcome

Target users are individuals who need a monthly/payday budget in Ghana cedis. Expected outcome: define expected take-home income and cycle dates, allocate amounts across Needs, Wants, and Savings, then adjust the plan as expenses arrive.

## 3. Current capabilities and journey

Verified: the Budget tab composes active cycle, setup and category controls, expenses, pending sync, insight links and related tools. Users can set income, configure allocation buckets/categories, start or adjust cycles, use templates, change planned amounts, and reconcile/roll over a prior cycle. New-cycle rollover applies automatically in the default `auto_apply_safe_rules` mode; other modes open a rollover allocation modal. **Confirmed owner requirement (2026-10-28):** create the next budget cycle automatically on the current cycle's end date and catch up on the next app open/reconnect by creating each missed cycle in sequence. Current source only starts the next cycle after a user action in the Budget UI, so date-triggered creation is not implemented in the inspected path. Budget actions flow through the useBudget hook to optimistic local state and a mutation queue. Home, Vitals, recurring costs, debt payments, vault activity and MoMo imports feed adjacent budget journeys.

**Source change (2026-11-26; runtime pending):** the iOS category-options popover now uses Expo UI's SwiftUI `Menu` and `Button` actions. Android keeps its existing HeroUI popover. Current-source simulator/emulator interaction and regression checks remain pending because the Computer Use host is locked and no current native build is available.

## 4. Screens, state, services, persistence

- Screens: cediwise-mobile-app/app/(tabs)/budget.tsx; app/budget/index.tsx, income.tsx, categories.tsx, settings.tsx; app/budget-templates.tsx; app/vitals/.
- UI composition: cediwise-mobile-app/components/features/budget/ and components/features/budget/useBudgetScreenState.ts; RolloverAllocationModal.tsx; BudgetEngineModeList.tsx.
- State/logic: cediwise-mobile-app/hooks/useBudget.ts; stores/budgetStore.ts; utils/budgetRecalc.ts, budgetPlanValidation.ts, budgetHydrate.ts, budgetReconcile.ts, reallocationEngine.ts, budgetEngine.ts.
- Persistence/sync: utils/budgetStorage.ts, budgetSync.ts; Supabase profiles, income_sources, budget_cycles, budget_categories, budget_templates, budget_adjustments_log, budget_transactions. Migrations are under supabase/migrations/.

**Source change (2026-11-28; focused validation passed):** budget mutations now use the shared per-account outbox. Existing `@cediwise_budget_queue:` data migrates idempotently into the `budget` domain while preserving retry state and ordering; clearing budget state removes only that domain. Transaction, debt and vault inserts upsert by stable record ID. The SME adapter still uses its separate queue and remains the next D5.3 migration.

**Source and local database follow-up (2026-11-29):** budget history now has revision-bound aggregate and ledger RPC source plus bounded local retention for the active cycle and prior 90 local calendar dates. The Expenses screen reads keyset pages, search, bucket/month options and full matching month totals from the authenticated history API; category labels come from revision-bound setup. Rollover preview and backfill require exact cycle totals, and the Vault writer locks the user's history revision and recomputes spending before inserting a cycle deposit. The migrations were applied only to isolated local Supabase project `cediwise-history-a1-check`; its budget history pgTAP suite passed 182 checks, including owner isolation, revision races, paging/search, mutation receipt recovery and rollover guards. A synthetic local API request-stage benchmark is recorded in the plan; it excludes on-device persistence and render time. Hosted database state and device behavior remain unverified. The full mobile Jest suite passed 100 suites/953 tests.

## 5. Business rules, validation, calculations, edge cases

Verified: cycle dates and payday determine cycle windows; category values are compared to allocations and transaction totals; net income calculation depends on the salary/tax utility; rollover and reconciliation derive from prior-cycle values. **Confirmed owner requirements (2026-10-28):** automatically create the next cycle on the end date, catch up on the next app open/reconnect by creating each missed cycle in sequence, prorate monthly disposable income by inclusive cycle days using a 30.44-day average month, carry positive net cycle surplus into Savings, and do not carry deficits forward; expose every saved transaction in a full ledger with pagination and search. Current source defaults missing/unknown engine mode to `auto_apply_safe_rules`; cycle creation remains user-triggered and monthly disposable income is not visibly prorated to short cycles. The Expenses screen now reads stable cursor pages and applies literal search, bucket and month filters on the server. Its full month totals are revision-bound and hidden while relevant writes are pending. **Remaining verification:** hosted migration state, cross-device behavior, UI runtime, performance measurements and date-triggered cycle creation remain unverified.

Source change, 2026-12-18: the engine mode is now saved in `profiles.budget_engine_mode` (migration `20261218200000`, tested on the local database only). The migration must be applied before an app build that reads this column is released.

Source change, 2026-12-18: the budget score (`utils/budgetScore.ts`) asks whether needs and wants money will last until payday. It is hidden until two weeks of spending are logged in the cycle, and savings never lower it. The AI context no longer sends a separate server-side score.

## 6. Loading, empty, success, error, offline

Verified source includes cached state, optimistic local mutation, queued remote writes, retry/sync state, pending-sync UI and pull-to-sync affordance. Offline changes can be visible locally before they reach Supabase. **Confirmed owner requirement (2026-10-28):** if the same transaction is edited on two devices before sync completes, the app must show the conflict and let the user choose the version to keep. The ledger now pages online history and keeps loaded rows when a later page retry fails. Cross-device conflict choice, device offline behavior, screen-reader behavior and empty-first-run runtime remain unverified.

## 7. Dependencies

Depends on authentication/user identity, income/tax calculation, category and expense management, cycle reconciliation, recurring expenses, debt, vault, MoMo import, and Supabase RLS. AI analysis and spending insights consume budget data.

## 8. Functional limitations and confusing flows

Confirmed limitation: bounded hydration, online ledger pagination/search and revision-bound aggregates are now present in local source; local Supabase and device behavior have not been exercised. Budget, expense, cash-flow, insight, debt and savings actions are surfaced near each other while using related but distinct stores/queues; the ownership of each action may be unclear. This last point is a UX inference, not user testing.

## 9. Defects and failure modes

- **Source defect corrected, runtime pending:** the former 500-row total cap was replaced by stable keyset pagination, and startup cache is bounded to the approved active-cycle-plus-90-day window. The full ledger fetches pages on demand; displayed totals/history have not been exercised in the app. Performance and cross-device consistency remain unmeasured.
- **Inferred failure mode:** optimistic changes plus delayed/failed queued writes can leave the user viewing values not yet persisted remotely (budgetStorage.ts, budgetSync.ts). UI communicates pending state, but recovery and duplicate-write behavior were not exercised.
- **Needs Validation:** concurrent edits to the same transaction on separate devices were not exercised. Whether the current sync path detects these conflicts or silently overwrites a value is unverified; the confirmed product requirement is to present the conflict and let the user choose.
- **Verified source behavior:** current rollover behavior is mode-dependent. The default mode applies the overall positive cycle surplus to Savings and produces no Savings rollover when spending reaches or exceeds disposable income, while non-auto modes show a confirmation/allocation modal. **Confirmed owner policy:** prorate income to cycle length, pool positive net cycle surplus into Savings, do not carry deficits into a later cycle, create the next cycle automatically on the end date, and catch up on the next app open/reconnect by creating each missed cycle in sequence. The no-deficit-carry behavior matches the default calculation direction in source; cycle-length proration and date-triggered creation are confirmed implementation gaps, and the current new-cycle action is user-initiated.
- No additional defect is claimed without runtime reproduction.

## 10. Performance, accessibility, security, testability

The useBudget hook is a large orchestration surface, which increases change coupling and makes targeted reasoning/testing harder. Budget startup now reads a bounded retained window; background synchronization may still fetch the full history over multiple pages. Independent budget reads remain sequential, and startup latency, transfer volume and memory impact are unmeasured. Budget data is cached in AsyncStorage; no app-level encryption was found in the inspected storage path (inferred privacy exposure if device storage is accessible). Accessibility and screen-reader behavior were not exercised.

## 11. Missing capabilities and requirements to confirm

**Confirmed owner requirements (2026-10-28):** expose every saved transaction in a full ledger with on-screen pagination and search; when the same transaction is edited on two devices before sync completes, show the conflict and let the user choose; create the next cycle automatically on the end date, catch up on the next app open/reconnect by creating each missed cycle in sequence, prorate monthly disposable income by inclusive cycle days using a 30.44-day average month, carry positive net cycle surplus into Savings, and do not carry deficits forward. Pagination/search and bounded hydration now exist in local source. **Offline retention decision (2026-11-28):** keep the active cycle plus the prior 90 local calendar dates, including today. Device, hosted migration, two-device conflict and performance verification remain open. Whether users can undo cycle/category changes and how rollover handles category changes remain open.

## 12. Proposed improvements

- **Quick wins:** disclose sync state beside each mutation; show when history is partial; document bucket and rollover terminology.
- **Medium effort:** measure background history synchronization; add invariant tests for cycle boundaries, allocation totals and reconciliation; split read orchestration from mutation handling.
- **Substantial:** define a versioned budget domain model and deterministic conflict-resolution policy for offline, multi-device edits.

## Source map

Verified source: paths listed in sections 3–5. Relevant system context: docs/architecture/SYSTEM_OVERVIEW.md, MODULE_MAP.md, DATA_FLOW.md, TECHNICAL_DEBT.md. Related features: expense-management, salary-and-tax, spending-insights-cash-flow, debt-management, savings-vault, momo-import.

**Section 6 rank 4 source recheck (2026-12-07):** `vaultStore.initForUser` checks ended, non-latest budget cycles without an existing `cycle_rollover` deposit, reads revision-bound exact cycle totals, and queues Savings-vault deposits; repeated initialization has an existing idempotency test. This does not create the next budget cycle. Current `useBudget` creates cycles from Budget UI actions, and its rollover calculation uses the full monthly disposable income rather than the confirmed inclusive-cycle-day/30.44 proration. The schema has a unique `(user_id,start_date,end_date)` cycle constraint, but the reviewed source does not show an atomic, idempotent cycle-plus-categories transition for multi-device catch-up. Expo preflight on 2026-12-07 found one listener on 8081 with the mobile app cwd, but `/status` refused the connection; tests and simulator verification were not run. See the expense execution log's Rank 4 entry. The auto-cycle requirement remains incomplete.

**Section 6 rank 4 implementation update (2026-12-07):** Added authenticated, server-side due-cycle catch-up with an Accra date boundary, inclusive-day/30.44 income proration, exact-spending subtraction followed by one cents rounding, category cloning, overlap protection for new cycle IDs, and an idempotent transition receipt. Existing committed Vault rollover amounts are preserved; late expenses do not rewrite the close-time Savings snapshot. Catch-up uses today’s saved income for each missed cycle. App startup, foreground and reconnect paths run the RPC only after the durable budget queue, batch drafts and expense conflicts are clear; rollover failures do not stop ordinary hydration or SME sync. Budget selection now prefers the cycle covering today in Accra when a future cycle is already saved. Local Supabase has migrations `20261206120000`, `20261207153000`, `20261207161500`, and `20261207162500` applied. Local pgTAP compatibility checks passed (233 assertions across rollover, budget history, edit conflicts and tax provenance); focused mobile suites passed (136 tests across 8 suites), and mobile TypeScript completed without diagnostics. Device Hub verified Home → Profile → Back → Home → Budget on iPhone 17 Pro iOS 26.3.1; the Budget overview rendered the 25 Nov–24 Dec cycle. The due-cycle transition itself remains unverified on-device because that cycle had not ended by the check date. No hosted database, deployment or production write was used.

