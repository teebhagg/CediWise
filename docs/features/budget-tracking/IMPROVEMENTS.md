# CW-MOB-04 — Budget tracking improvements

**Last reviewed:** 2026-12-05
**Evidence basis:** [Current state](CURRENT_STATE.md), useBudget, hydration, reconciliation, storage and queue paths. Confirmed owner decisions remain in force; source/runtime gaps are called out below.

## A. Fix existing defects

### A1. Bound transaction hydration and page full history safely — P1

- **Evidence:** The former 500-row total cap is removed in source. The approved bounded-retention, revision-bound aggregate and paged-ledger implementation is present in local source (2026-11-29), including server search/month totals and a revision-locked rollover writer. Migrations applied to the isolated local project `cediwise-history-a1-check`; its budget history pgTAP suite passed 182 checks. A synthetic local request-stage benchmark shows the first response stays near 44 KB at 500+ records; device UI, end-to-end performance and hosted migration remain unverified.
- **User benefit:** Restores complete history, trustworthy summaries and predictable edits across devices.
- **Approved design (2026-11-28):** Revision-bound first-page hydration with background retention of the active cycle plus the prior 90 local calendar dates, including today; paged/searchable online history; exact server aggregates and idempotent mutation receipts; preserve pending and unverified legacy rows. See [design spec](../superpowers/specs/2026-11-28-budget-bounded-hydration-design.md) and [implementation plan](../superpowers/plans/2026-11-28-budget-bounded-hydration.md).
- **Approach:** Hydrate a bounded first page; provide stable cursor pages in the full ledger; merge by transaction ID while preserving pending edits; use server-side search and period aggregates wherever a summary depends on records outside the loaded page.
- **Complexity:** L.
- **Dependencies:** Supabase transaction ordering/search indexes, budgetStorage, budgetSync and insight consumers.
- **Risks:** Bounded cache pages can make existing totals incorrect unless all summary consumers use complete server aggregates or fetch the relevant range. Preserve offline cache contents, refresh/page ordering and retries.
- **Test strategy:** Database-backed tests at 0/499/500/501/1000 rows, equal timestamps, pending local writes, retries and account switching.
- **Priority:** P1.

- **Implementation status (2026-11-29):** Source and mobile unit tests cover bounded hydration, aggregate freshness, Vault rollover and paged Expenses search. The full mobile Jest suite passed (100 suites, 953 tests). Full TypeScript remains blocked by existing app-wide NativeWind typing and declaration-order errors. No migration was applied, and iOS/Android behavior remains open.

### A2. Validate and version tax inputs before budgeting from net income — P1

- **Evidence:** Budget income calculations consume mobile tax configuration; tax implementations and effective dates are not consistent across client surfaces (utils/taxSync.ts, utils/ghanaTax.ts; see CW-MOB-07). Source path: `cediwise-mobile-app/utils/budgetHydrate.ts`.
- **User benefit:** Prevents inaccurate available-income allocations from propagating into all budget recommendations.
- **Approach:** Reject invalid bracket shapes/effective dates, expose active rule version and keep a clearly labelled offline fallback.
- **Complexity:** M.
- **Dependencies:** Tax-config admin workflow, GRA/SSNIT verification and shared test fixtures.
- **Risks:** Strict rejection can block budget setup if config is unavailable; define a safe stale fallback.
- **Test strategy:** Schema/boundary/effective-date fixtures and integration tests for remote config, cache and offline fallback.
- **Priority:** P1.

### A3. Create the next budget cycle automatically at the end date — P1

- **Evidence:** The inspected `cediwise-mobile-app/components/features/budget/useBudgetScreenState.ts` starts a new cycle from a user action and invokes rollover there; no date-triggered cycle-creation path was found. `cediwise-mobile-app/hooks/useBudget.ts` computes rollover from monthly disposable income minus transactions in the prior cycle; it also supports shorter cycle lengths without visible proration. **Confirmed owner requirement (2026-10-28):** create the next cycle automatically on the prior cycle's end date, pool positive net surplus into Savings, and do not carry deficits into later cycles.
- **User benefit:** Users enter a new payday cycle with the carried Savings amount without having to notice and manually start the cycle.
- **Approach:** Calculate the cycle's income basis as monthly disposable income multiplied by inclusive cycle days divided by 30.44, then add an idempotent due-cycle transition that runs at the end date and catches up on the next app open/reconnect after downtime, creating each missed cycle in sequence. Ensure one next cycle per prior cycle, add only a positive surplus to Savings, and carry no negative balance into later cycles.
- **Complexity:** L.
- **Dependencies:** Budget cycle date/timezone semantics, durable backend or scheduler processing, budgetSync conflict handling, and Savings category mapping.
- **Risks:** Duplicate cycles or repeated rollover during retries; timezone and DST boundary mistakes; dates may pass while the app is offline; using a monthly income amount unchanged for a short cycle may overstate Savings carry-forward. Define a stable cycle idempotency key for each sequential transition.
- **Test strategy:** Boundary tests at end date and timezone changes; 14-day and monthly income/spending fixtures; positive, zero and negative net results; duplicate delivery; app offline across one or more cycle ends; retry after partial failure; missing Savings category; and concurrent device resume.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Make budget save and sync states explicit at the point of action — P2

- **Evidence:** Budget mutations are optimistic and queued through budgetStorage/budgetSync; the tab has a sync bar and pending-sync UI. The user must infer what is local versus remote. Relevant source: `cediwise-mobile-app/utils/budgetHydrate.ts`.
- **User benefit:** Builds trust and clarifies when it is safe to switch devices or rely on totals.
- **Approach:** Use consistent saved-locally, syncing, synced and needs-attention states per operation; show last successful sync and a retry explanation.
- **Complexity:** M.
- **Dependencies:** Queue result events, connectivity and budget/store UI.
- **Risks:** Too much status detail can overwhelm; use compact summaries and accessible announcements.
- **Test strategy:** Airplane-mode save, app restart, reconnect, retry failure/success and account switch walkthroughs.
- **Priority:** P2.

### B2. Detect cross-device transaction conflicts and ask the user to choose — P1

- **Evidence:** **Needs Validation:** the audit did not exercise two devices editing the same transaction before either change synced. The source has optimistic local mutations and queued writes in `cediwise-mobile-app/utils/budgetStorage.ts` and `budgetSync.ts`; the current conflict outcome is unknown. **Confirmed owner requirement (2026-10-28):** show the conflict and let the user choose.
- **User benefit:** Prevents silent loss or unexpected replacement of financial records when multiple devices have pending edits.
- **Approach:** Detect a server version change against the version the local edit was based on; preserve both candidates, present the changed values clearly and require an explicit user choice before writing the resolved record. Keep the conflict visible through retries and app restarts.
- **Complexity:** L.
- **Dependencies:** Stable transaction IDs/version metadata, budgetSync queue semantics, conflict UI and account-scoped local storage.
- **Risks:** Poorly ordered retries may reintroduce the rejected version; never discard either candidate before a successful resolution write.
- **Test strategy:** Two-device concurrent edit fixtures, both possible user choices, app restart with unresolved conflict, retry after partial failure, duplicate mutation delivery and account switching.
- **Priority:** P1.

## C. Add high-value enhancements

### C1. Support irregular income and user-controlled scenario comparison — P2

- **Evidence:** Budget setup is organized around income sources, allocation percentages and payday cycles; no scenario comparison is established in current state. Relevant source: `cediwise-mobile-app/utils/budgetHydrate.ts`.
- **User benefit:** Better supports gig, seasonal and variable-pay users without silently changing their active plan.
- **Approach:** Let users compare a baseline and alternate income amount/frequency, show resulting bucket/category headroom, and apply only after confirmation.
- **Complexity:** L.
- **Dependencies:** Income/tax model, cycle rules, templates and budget history.
- **Risks:** Could imply certainty for nonrecurring income; label assumptions and avoid automatic persistence.
- **Test strategy:** Deterministic scenario fixtures for zero/variable/side income, cycle boundaries, tax config changes and reversal.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Offer cycle surplus as a confirmed sweep instead of an automatic Savings deposit — challenges a confirmed decision

- **Evidence:** **Verified:** cycle rollover calls `useVaultStore.getState().addCycleRolloverDeposit` (`cediwise-mobile-app/hooks/useBudget.ts:883`, `:1010`). The vault has no withdrawal flow (CW-MOB-09 B1/C1).
- **Downside of A3 as written:** Surplus is unspent *budget*, not confirmed saved cash. Unlogged spending becomes a vault deposit, and with no withdrawals the vault total only grows.
- **Alternative:** Create the next cycle automatically as confirmed, but present the surplus as "Move GHS X to Savings?" with accept/edit/skip. Do not enable automatic deposits until vault withdrawals (CW-MOB-09 C1) exist.

### D2. Derive cycle income from pay frequency or logged income, not 30.44-day proration — challenges a confirmed decision

- **Evidence:** **Verified:** `IncomeFrequency` is `"weekly" | "bi_weekly" | "monthly"` (`cediwise-mobile-app/types/budget.ts:155`).
- **Downside:** For payday-to-payday cycles the cycle income is the actual pay. Proration gives a 31-day cycle ~1.8% more income than was earned, and that phantom surplus flows into Savings.
- **Alternative:** Cycle income = income logged in the cycle, falling back to the pay amount for the configured frequency. Use day-based proration only when cycle length differs from pay frequency.

### D3. Surface deficits without carrying them forward

- **Downside:** Dropping deficits each cycle hides chronic overspending.
- **Alternative:** Keep the confirmed no-carry rule, but show a deficit trend across cycles and offer "cover from Savings" as an explicit user action.

### D4. Use delta sync with a bounded local window instead of full-history hydration

- **Downside of A1 as written:** Committing only after all pages reconcile downloads the whole ledger on each hydration, which is costly on metered mobile data and slow on low-end Android.
- **Alternative:** Sync changes since the last cursor (`updated_at` plus tombstones), keep the current and recent cycles on device, and serve older history, search and Insights totals from server-side queries/RPCs. This still satisfies the confirmed full-ledger requirement.

### D5. Build one shared offline outbox for every domain

- **Downside:** Separate queue proposals exist for budget, SME (CW-MOB-10 A2), debt (CW-MOB-08 A2), vault (CW-MOB-09 A1), batch expenses (CW-MOB-05 A1) and lesson progress (CW-MOB-11 A2). Each would reimplement ordering, retry and idempotency.
- **Alternative:** One outbox engine: per-user single-flight, client-generated mutation UUIDs, server upsert on that ID, and account-switch invalidation. Domain-specific ordering/retry policy stays as configuration. Characterize current budget/SME queue behavior first.

### D6. Narrow the conflict prompt to real conflicts — refines a confirmed decision

- **Downside:** Prompting for every concurrent edit confuses users; most concurrent edits touch different fields.
- **Alternative:** Merge automatically when different fields changed; prompt only when the same field changed on both devices or one side deleted the record.

## Confirmed requirement and open questions

**Confirmed owner requirement (2026-10-28):** users need the full saved transaction ledger with on-screen pagination and search. Source keyset fetching now includes records beyond 500 rows, but bounded hydration, screen-level paging/search and server period aggregates remain unfinished.

**Confirmed conflict requirement (2026-10-28):** when the same transaction is edited on two devices before sync completes, show the conflict and let the user choose.

**Confirmed cycle policy (2026-10-28):** create the next cycle automatically on the end date, catch up on the next app open/reconnect after a missed boundary by creating each missed cycle in sequence, prorate income to cycle length, pool positive net cycle surplus into Savings, and do not carry deficits into later cycles. Existing source computes an aggregate positive surplus from full monthly disposable income and assigns it to Savings in its default mode, without visible cycle-length proration, but only when the user starts a new cycle; both proration and date-triggered creation are confirmed implementation gaps.

Open questions:

- How should rollover handle category overspending, deleted/renamed categories and carried amounts across multiple cycles?
- Should scenario planning support irregular income, shared households or multiple concurrent plans?

**Offline history decision (2026-11-28):** A1 design retains the active cycle plus the prior 90 local calendar dates, including today. See `docs/superpowers/specs/2026-11-28-budget-bounded-hydration-design.md`.

