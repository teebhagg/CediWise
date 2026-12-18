# Budget Bounded Hydration and Full Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bound budget startup hydration to one transaction page, retain the approved offline window, expose all saved transactions through a searchable paged ledger, and keep transaction-derived financial decisions exact.

**Architecture:** Add owner-scoped revision, read, aggregate, and idempotent mutation APIs in additive Supabase migrations. Use a shared mobile history repository for revision-bound pages and aggregates, a staged per-user cache refresh, and the existing shared outbox as a durable write-ahead source for optimistic mutations. Route expense history and every transaction-derived financial decision through complete local coverage or exact server results; unavailable data must not drive writes or recommendations.

**Tech Stack:** Supabase Postgres migrations and pgTAP; Expo / React Native / TypeScript; Supabase JS; Zustand; AsyncStorage; Jest.

**Spec:** [docs/superpowers/specs/2026-11-28-budget-bounded-hydration-design.md](../specs/2026-11-28-budget-bounded-hydration-design.md)

## Global Constraints

- The offline window is the active cycle by `cycle_id` plus the prior 90 local calendar dates, including today, using the device IANA timezone.
- Transaction ordering is `(occurred_at DESC, id ASC)`.
- Only a stable owner-scoped budget-history revision may certify a completed cache window.
- Read RPCs use `SECURITY INVOKER`, derive ownership from `auth.uid()`, preserve RLS, and grant execute only to `authenticated`.
- Idempotent mutation receipts are keyed by owner and intent UUID and are stored atomically with the row change.
- Pending, in-flight, or ambiguously acknowledged mutations make affected exact aggregates unavailable until receipt reconciliation and fresh aggregate fetch.
- Never discard a legacy cache row without remote ID confirmation; pending local writes and all server history remain preserved.
- No Supabase push, function deployment, app-store submission, staging, commit, or push is included.
- Do not attribute existing dirty-working-tree lint/typecheck failures to this work; verify only scoped behavior and report evidence boundaries.

---

## File and Interface Map

| Path | Responsibility in this plan |
| --- | --- |
| `supabase/migrations/20261128180000_budget_history_revision_and_api.sql` | Owner-scoped history revision, transaction/category/cycle triggers, paged history and summary RPCs, mutation receipt table and idempotent mutation RPC. Adjust timestamp to the next unused migration slot at implementation time. |
| `supabase/tests/budget_history_api.test.sql` | pgTAP coverage for revisions, authenticated ownership, search/page boundaries, aggregates and idempotent receipts. |
| `cediwise-mobile-app/types/budget.ts` | Optional cache coverage metadata and mutation intent/receipt types that remain backward compatible with version 1 snapshots. |
| `cediwise-mobile-app/utils/budgetHistoryApi.ts` | Typed signed-in client adapter for page, revision, month, aggregate and mutation RPCs; maps database rows to budget types. |
| `cediwise-mobile-app/utils/budgetHistoryCache.ts` | Window math, snapshot generations, staged pages, atomic stage cursor writes, complete/stale/partial coverage transitions and safe cache replacement. |
| `cediwise-mobile-app/utils/budgetHydrate.ts` and `utils/budgetHydrateSession.ts` | Fetch setup and first bounded page at a matching revision; continue the retained window in background without blocking initial render. |
| `cediwise-mobile-app/utils/budgetStorage.ts`, `stores/budgetStore.ts` | Persist history metadata with rows, serialize user-scoped commits, preserve legacy rows, and expose coverage state. |
| `cediwise-mobile-app/utils/budgetSync.ts`, `utils/offlineOutbox.ts`, `hooks/useBudget.ts` | Durable intent-first transaction writes, receipt reconciliation, paged-row mutation lookup, and financial writer gates. Keep the shared outbox compatible with its literacy domain and other users of the engine. |
| `cediwise-mobile-app/hooks/useSmsImport.ts` | Reuse shared hydration/reconciliation so imports cannot replace a newer snapshot. |
| `cediwise-mobile-app/utils/budgetAggregateState.ts` (new) | Pure scope invalidation and aggregate-availability model for pending, ambiguous, stale, exact and unavailable values. |
| `cediwise-mobile-app/components/features/budget/useBudgetScreenState.ts`, `app/(tabs)/budget.tsx`, `app/budget/categories.tsx`, `app/budget/cash-flow.tsx`, `app/budget/insights.tsx`, `stores/vaultStore.ts`, `hooks/useHomeVisitSummary.ts` | Route each transaction-derived decision or display to an exact aggregate or explicit incomplete/unavailable state. Include other transaction-consuming budget routes found in the implementation inventory. |
| `cediwise-mobile-app/utils/expenseHistory.ts` (new), `app/expenses.tsx` | Shared query/filter/page state, month availability and full-month subtotal; keep old rows editable/deletable through the existing queue. |
| `cediwise-mobile-app/utils/__tests__/budgetHistory*.test.ts` (new) | Pure models, API mapping, cache races, hydration, mutation recovery, exact-consumer scope and ledger behavior. |
| `docs/features/budget-tracking/CURRENT_STATE.md`, `IMPROVEMENTS.md`, `IMPLEMENTATION_PLAN.md`, `docs/audits/FULL_SCALE_AUDIT.md`, `docs/architecture/SYSTEM_OVERVIEW.md`, `DATA_FLOW.md`, `TECHNICAL_DEBT.md`, `MODULE_MAP.md` | Update only after matching source/check evidence; retain clear source-vs-runtime/deployment labels. |

Existing routes and hooks contain user changes; inspect each target diff and preserve unrelated edits. Do not stage any file.

---

### Task 1: Add stable owner-scoped history revisions and read contracts

**Files:**
- Create: `supabase/migrations/20261128180000_budget_history_revision_and_api.sql`
- Create: `supabase/tests/budget_history_api.test.sql`
- Test fixtures: `supabase/tests/fixtures/budget_history_api.sql`
- Reference: `supabase/docs/database-change-workflow.md`, `supabase/migrations/20261125120000_mobile_history_cursor_indexes.sql`

**Interfaces:**
- Produce `read_budget_history_page(expected_revision, cursor, page_size, filters)` returning `{ revision, rows, next_cursor, has_more }`.
- Produce revision-bound setup metadata, distinct months, matching-month subtotal, selected-cycle totals, and Insights range/chart aggregates through typed JSON/table returns.
- Revision advances transactionally for every relevant owner transaction, category, and cycle insert/update/delete.

The SQL read contract must follow this shape (column names may follow the actual existing DDL):

```sql
read_budget_history_page(
  p_expected_revision bigint,
  p_cursor_occurred_at timestamptz,
  p_cursor_id uuid,
  p_page_size integer,
  p_search text,
  p_bucket text,
  p_cycle_id uuid,
  p_window_start timestamptz,
  p_window_end timestamptz,
  p_month_start date,
  p_month_end date
) returns table (revision bigint, rows jsonb, next_cursor jsonb, has_more boolean)
language sql stable security invoker;
```

Revision comparison and row selection share one MVCC snapshot. Owner identity stays in SQL as `auth.uid()`; do not add a client-supplied user ID parameter.

- [x] Inspect the current DDL and policy for `budget_transactions`, `budget_categories`, `budget_cycles`; record actual ownership columns and foreign-key behavior in the migration comments.
- [x] Write pgTAP cases that create two owners and assert an owner revision, cross-owner isolation, and revision changes on transaction/category/cycle inserts, updates, and deletes.
- [x] Add the revision table with RLS enabled, owner-only policy, authenticated read access, and triggers that advance the correct owner revision in the same write transaction. Handle deletes using `OLD.user_id` and updates that change owner using both affected owners.
- [x] Implement the page RPC as one snapshot-consistent query. Reject a supplied revision that differs from the snapshot revision; cap page size to the configured maximum; order by `occurred_at DESC, id ASC`; parameterize filters and escape literal search metacharacters.
- [x] Add pgTAP fixtures at 0, page-size-minus-one, page size, page-size-plus-one, and multiple pages with tied timestamps. Assert stable revision, no duplicate/missing IDs, bucket/month filtering, note/category-name search, and a full final page with `has_more = false` on the next request.
- [x] Run `supabase db reset` and `supabase test db`; verify RLS behavior with `anon`, owner A, and owner B. Do not run `supabase db push`.

### Task 2: Implement exact aggregates and idempotent mutation receipts

**Files:**
- Modify: `supabase/migrations/20261128180000_budget_history_revision_and_api.sql`
- Modify: `supabase/tests/budget_history_api.test.sql`
- Modify: `supabase/tests/fixtures/budget_history_api.sql`

**Interfaces:**
- Produce `read_budget_cycle_totals(cycle_ids, expected_revision)` with exact totals by cycle, bucket and category.
- Produce `read_budget_insights(range, chart_granularity, expected_revision)` with outputs matching current Insights rules.
- Produce `read_budget_month_totals(month, filters, expected_revision)` using the same search predicate as the page RPC.
- Produce `apply_budget_mutation(intent_uuid, entity, operation, record_id, payload)` for transaction and category create/update/delete, returning a durable receipt `{ intent_uuid, outcome, record_id, revision }`.

Receipt uniqueness and authenticated execution must be enforced in SQL:

```sql
unique (user_id, intent_uuid)
-- Derive user_id from auth.uid(); store payload_hash + outcome with the row
-- change and return the immutable stored receipt on an identical replay.
```

- [x] Add independent SQL fixtures and expected totals for active and historical cycles, out-of-cycle timestamps, debt-linked transactions, uncategorized rows, duplicate category names differing only by case, midnight boundaries, and daylight-saving transitions.
- [x] Implement cycle totals by explicit `cycle_id`, not transaction date. Implement each Insights window's existing cycle-membership and calendar-chart behavior, timezone boundary, and precision/rounding rule; do not approximate client behavior.
- [x] Implement month totals using the exact same filter/search predicate and expected revision as history pages. Return revision with every response and reject stale expected revisions.
- [x] Add an owner-scoped mutation-receipt table with unique `(user_id, intent_uuid)`, payload hash, final operation outcome and transaction ID. Enable RLS and deny direct writes from client roles.
- [x] Implement the transaction/category mutation RPC so the row change and immutable receipt commit in one database transaction. Replaying an identical UUID/payload returns the stored receipt; reusing the UUID with a different payload fails. A zero-row update records a non-success outcome rather than a success receipt.
- [x] Add SQL tests for insert/edit/delete receipts, replay, mismatched-payload rejection, lost response followed by another device edit, category deletion effects, anon denial and two-owner isolation.
- [x] Run `supabase db reset` and `supabase test db`; check grants, `SECURITY INVOKER`, owner-derived predicates, and that the existing D5 outbox can still upsert transaction IDs through the new adapter. Do not deploy.

### Task 3: Add the mobile history API and revision-bound cache state

**Files:**
- Create: `cediwise-mobile-app/utils/budgetHistoryApi.ts`
- Create: `cediwise-mobile-app/utils/budgetHistoryCache.ts`
- Create: `cediwise-mobile-app/utils/__tests__/budgetHistoryApi.test.ts`
- Create: `cediwise-mobile-app/utils/__tests__/budgetHistoryCache.test.ts`
- Modify: `cediwise-mobile-app/types/budget.ts`
- Modify: `cediwise-mobile-app/utils/budgetStorage.ts`
- Modify: `cediwise-mobile-app/stores/budgetStore.ts`

**Interfaces:**
- `readBudgetHistoryPage(args): Promise<BudgetHistoryPage>` where page has `revision`, typed rows, cursor and `hasMore`.
- `resolveBudgetHistoryWindow(cycles, now, ianaTimeZone): BudgetHistoryWindow`.
- `commitHistoryStage(userId, generation, revision, page, cursor): Promise<void>` and `replaceConfirmedWindow(userId, generation, revision, window): Promise<void>`.
- `BudgetHistoryCoverage = { revision?: string; windowStart: string; windowEnd: string; state: "partial" | "complete" | "stale" | "unverified"; checkedAt?: string }`.

TypeScript boundary:

```ts
type BudgetHistoryPage = {
  revision: string;
  rows: BudgetTransaction[];
  nextCursor: PageCursor | null;
  hasMore: boolean;
};
```

- [x] Add backward-compatible optional `historyCoverage` to the persisted budget state; legacy JSON without this field loads as `unverified` and remains readable.
- [x] Implement local 90-calendar-date calculation including today using IANA timezone and calendar-day arithmetic. Test month/year boundaries, leap day, midnight inclusivity/exclusivity, and a daylight-saving transition.
- [x] Implement safe cursor/search argument validation and row mapping tests for nullable category/debt IDs, bucket normalization, and literal wildcard characters.
- [x] Persist staged page rows and their cursor/revision in the same per-user storage record. Before each write, verify user ID and generation; discard stage on revision mismatch, mutation acknowledgement, logout, or query-scope change.
- [x] Implement atomic final replacement of only server-confirmed rows for the scanned union while preserving outbox rows and all unverified legacy rows. Confirm a legacy row by ID at the same revision before treating it as server-owned; never prune an absent, unqueued legacy row.
- [x] Test remote deletion, remote date/cycle movement, refresh interrupted mid-page, two overlapping refreshes, user switching during I/O, and an SMS import arriving during a staged scan.
- [x] Run focused Jest tests for the new history API/cache modules and the existing `budgetStorage` and logout-race suites.

### Task 4: Bound startup hydration and recover safely after restart

**Files:**
- Modify: `cediwise-mobile-app/utils/budgetHydrate.ts`
- Modify: `cediwise-mobile-app/utils/budgetHydrateSession.ts`
- Modify: `cediwise-mobile-app/stores/budgetStore.ts`
- Modify: `cediwise-mobile-app/hooks/useSmsImport.ts`
- Create: `cediwise-mobile-app/utils/__tests__/budgetHydrateBounded.test.ts`
- Modify/add: `cediwise-mobile-app/services/__tests__/useSmsImport.test.ts`

**Interfaces:**
- `hydrateBudgetFirstPage(userId): Promise<{ state: BudgetState; revision: string; coverage: BudgetHistoryCoverage }>`.
- `continueBudgetHistoryFill(userId, generation, revision, window): Promise<void>`.
- A hydration session exposes loading/error/coverage separately; transaction page two and onward never gate first render.

- [x] Replace `fetchAllCursorPages` in initial hydration with a fixed-size first page (start at 100) and reuse setup+page reads only when their captured budget-history revision matches.
- [x] On revision mismatch between setup and page one, reload cycles/categories, recompute active-cycle-plus-90-day window, and restart. On mismatch in a later page, discard staging and restart at the new revision.
- [x] Persist first page and metadata, publish first render, then start resumable background fill. Do not claim complete coverage or prune if revision RPC is unavailable.
- [x] Reconcile local outbox before publishing; preserve unresolved legacy rows. Keep current-cycle rows regardless of `occurred_at`, and recent rows regardless of `cycle_id`.
- [x] Route `useSmsImport` through the same generation-guarded staged hydration; make import completion unable to overwrite a newer cache or pending mutation.
- [x] Test first-page publication, setup revision restart, stale-session rejection, suspended retry rollback, cache resume, and account-switch-safe SMS refresh.
- [x] Run focused Jest hydration/session/store suites: 8 suites, 60 tests passed; `git diff --check` passed.
- [ ] Run `cd cediwise-mobile-app && npx tsc --noEmit`. Current run remains blocked by the existing duplicate `seedMode` declaration at `cediwise-mobile-app/hooks/useBudget.ts:173` and `:183` (also present at `HEAD`).

### Task 5: Make local mutations durable and receipt-aware

**Files:**
- Modify: `cediwise-mobile-app/utils/offlineOutbox.ts`
- Modify: `cediwise-mobile-app/utils/budgetStorage.ts`
- Modify: `cediwise-mobile-app/utils/budgetSync.ts`
- Modify: `cediwise-mobile-app/hooks/useBudget.ts`
- Modify: `cediwise-mobile-app/stores/budgetStore.ts`
- Create: `cediwise-mobile-app/utils/__tests__/budgetMutationRecovery.test.ts`
- Modify: `cediwise-mobile-app/utils/__tests__/budgetSync.batch.test.ts`, `budgetQueueLock.test.ts`, and `budgetOutboxMigration.test.ts`

**Interfaces:**
- `BudgetMutationIntent` contains a stable operation UUID, owner ID, entity (`transaction` or `category`), operation kind, target record ID, immutable payload, and receipt state.
- `commitBudgetMutation(intent, optimisticState)` persists the queue intent before exposing the optimistic state; startup replays queued intents onto the local state if the app stopped between these writes.
- `applyBudgetMutation(userId, intent): Promise<MutationReceipt>` calls the owner-scoped idempotent transaction/category RPC; receipt lookup resolves retries before reapplying.

Commit/recovery order:

```ts
await enqueueMutation(userId, intent); // durable intent first
await persistOptimisticProjection(intent);
publishBudgetChanged(userId);
```

On reload, queued intents replay onto local state before it is presented. A server attempt leaves the queue only after its immutable receipt has been read and reconciled.

- [x] Characterized transaction writers and queue operations across single, batch, edit, delete, SMS import, category deletion, rollover and dependent backfill paths. Preserved unrelated working-tree changes.
- [x] Added stable intent UUIDs and replay payloads; sent intents remain distinct and queued edits preserve ordered recovery semantics.
- [x] Persisted mutation intents before optimistic projections; startup replay and projection retry cover interruption between those writes.
- [x] Routed transaction and category writes through the mutation receipt RPC, preserving remote fields on edit and keeping unresolved receipts queued.
- [x] Resolved edits/deletes by ID, including ledger-paged rows; missing rows return an explicit stale-record error.
- [x] Invalidate staged refreshes and page cursors after durable intents and receipts; generation guards prevent late reads from reverting the local projection.
- [ ] Invalidate exact aggregate scopes after durable intents and receipts. **Pending Task 6**, which introduces aggregate availability and freshness state.
- [x] Added crash, receipt retry/loss, zero-row, concurrent field preservation, account-switch and paged-record regressions. The focused suites pass.
- [x] Focused outbox/sync/store validation: 27 suites and 207 tests passed; `git diff --check` passed.
- [ ] `cd cediwise-mobile-app && npx tsc --noEmit` remains blocked by pre-existing app-wide React Native `className`/component prop typing errors and the duplicate `seedMode` declaration in `hooks/useBudget.ts`; no new errors were reported in the added category-selection utility or `budgetStorage.ts`.

### Task 6: Route every financial decision through exact or unavailable aggregates

**Files:**
- Create: `cediwise-mobile-app/utils/budgetAggregateState.ts`
- Create: `cediwise-mobile-app/utils/__tests__/budgetAggregateState.test.ts`
- Modify: `cediwise-mobile-app/hooks/useBudget.ts`
- Modify: `cediwise-mobile-app/components/features/budget/useBudgetScreenState.ts`
- Modify: `cediwise-mobile-app/components/features/budget/insights/insightsData.ts`
- Modify: `cediwise-mobile-app/app/budget/insights.tsx`, `app/budget/cash-flow.tsx`, `app/budget/categories.tsx`, `app/(tabs)/budget.tsx`
- Modify: `cediwise-mobile-app/stores/vaultStore.ts`, `cediwise-mobile-app/hooks/useHomeVisitSummary.ts`
- Add focused tests adjacent to each currently transaction-derived module.

**Interfaces:**
- Aggregate state distinguishes `exact`, `stale`, `pending`, `unavailable`, and `empty`; it never maps a partial/missing/error value to zero.
- Hook contracts return `{ value, status, revision, checkedAt }` for each scope and accept only matching revision data.

- [x] Use `rg` to inventory every `transactions.reduce/filter/map` in budget screens, hooks, summaries, and stores. Mark each consumer as display-only or write/recommendation input before changing it.
- [x] Implement pure scope invalidation so a pending/in-flight/ambiguous transaction or category mutation makes all affected cycle, bucket/category, month, Insights and offline aggregate scopes unavailable.
- [x] Fetch active and historical cycle totals for overview, category limits, reconciliation, rollover preview/execution and vault backfill. Rollover deposits now use a revision-locked server writer that recomputes cycle spending and rejects stale or mismatched amounts.
- [x] Route Insights range totals and chart buckets to revision-bound RPC results. Preserve client-presented cycle membership, calendar bucket boundaries, debt and uncategorized rules, case-folding, timezone and rounding.
- [x] Route cash-flow, home-visit summaries, and remaining budget decisions through server exact data or render explicit incomplete status without feeding recommendations/actions.
- [x] On mutation receipt, invalidate scope and fetch a new aggregate before changing status to exact. During offline use, expose only aggregates known complete at their last confirmed revision/time and show that cross-device freshness is unknown.
- [x] Test pure state transitions and independent expected financial fixtures, including rollover blocked by a missing cycle aggregate, pending edits moving between cycles/months, failed RPC, stale revision, empty result, debt/uncategorized and rounding.
- [x] Run affected aggregate, insight, vault, category-limit and cash-flow unit suites: full mobile Jest run passed (100 suites, 953 tests); focused rollover and history/API tests passed (54 tests).
- [ ] TypeScript check remains blocked by existing repository errors, including duplicate `seedMode` parameters in `hooks/useBudget.ts`, declaration-order errors in `components/features/budget/useBudgetScreenState.ts`, and NativeWind `className` typing errors across the app. No type errors were reported in the changed rollover RPC/client/store files.
- [x] Run the local pgTAP suite after applying migrations to the isolated disposable project `cediwise-history-a1-check`: 182 checks passed, including stale-revision and mismatched-rollover rejection, idempotent rollover retry, and missing transaction/category edit receipt recovery. No hosted database was accessed.

### Task 7: Ship the paged searchable Expenses ledger

**Files:**
- Create: `cediwise-mobile-app/utils/expenseHistory.ts`
- Create: `cediwise-mobile-app/utils/__tests__/expenseHistory.test.ts`
- Modify: `cediwise-mobile-app/app/expenses.tsx`
- Modify: `cediwise-mobile-app/hooks/useBudget.ts`
- Modify: `cediwise-mobile-app/utils/budgetHistoryApi.ts`

**Interfaces:**
- Expense history query inputs include `userId`, search, bucket, month and time zone; the first page captures a revision that is reused by continuation pages and subtotal requests.
- `loadExpensePage(query, cursor)` returns rows, cursor, `hasMore`, revision and full matching month subtotal.
- Month picker options are read at the same revision; category display resolves same-owner current label or Uncategorized.

- [x] Extract query and page state from `app/expenses.tsx`; make a query change clear old cursor/rows, increment request generation, and ignore late responses for the old query.
- [x] Load the first query page and month choices from server, then append pages as the user scrolls; preserve loaded rows on retry and restart query pages if revision changes.
- [x] Use the shared literal, case-folded server predicate for notes/current same-owner category names in page and subtotal RPCs. Bucket/month/search are combined server-side.
- [x] Show full month totals only when the subtotal matches the query/revision and has no affected pending mutation; represent unavailable subtotal explicitly.
- [x] Ensure historical row edit/delete uses the shared ID-based mutation seam; after edit/delete, invalidate pages and monthly metadata.
- [x] Run the database-backed edge cases for older ledger pages, case-insensitive category search, category deletion, page boundaries, stale revisions, and missing-row edits as part of the 182-check local pgTAP suite.
- [x] Run focused expense-history tests: passed with API, vault and sync tests.
- [ ] Manually exercise the screen on iOS and Android; simulator/device behavior remains unverified.

### Task 8: Complete verification evidence and update the feature knowledge base

**Files:**
- Modify: `docs/features/budget-tracking/CURRENT_STATE.md`
- Modify: `docs/features/budget-tracking/IMPROVEMENTS.md`
- Modify: `docs/features/budget-tracking/IMPLEMENTATION_PLAN.md`
- Modify: `docs/audits/FULL_SCALE_AUDIT.md`
- Modify: `docs/architecture/SYSTEM_OVERVIEW.md`, `DATA_FLOW.md`, `TECHNICAL_DEBT.md`, `MODULE_MAP.md`
- Modify: `docs/superpowers/specs/2026-11-28-budget-bounded-hydration-design.md`

- [x] Run full mobile Jest suite (100 suites, 953 tests) and focused history/Vault/sync checks. `npx tsc --noEmit` was attempted and fails on repository errors including duplicate `seedMode`, `proceedPendingCategoryAction` used before declaration, and widespread NativeWind `className` typings; the new history utility reported no type errors.
- [x] Run local Supabase reset and pgTAP on `cediwise-history-a1-check`: 182 checks passed for two-owner isolation, anon denial, revision races and receipt replay. The project used a temporary CLI config and unique local port; no migration was pushed.
- [x] Measure the baseline and current Supabase request stages with synthetic 0, 100, 500 and 1,200 row accounts. Local Mac loopback API (port 55321), database (55432), median of five runs after one warmup; request bytes count URL plus body, response bytes count response bodies. The timings cover serialized Supabase request/response and JSON parsing, not AsyncStorage writes, screen rendering, or device startup.

  | Rows | Baseline rows / queries / request+response bytes / ms | Bounded startup rows / queries / request+response bytes / ms | Full retained-window rows / queries / request+response bytes / ms |
  | ---: | --- | --- | --- |
  | 0 | 0 / 5 / 1,079+408 / 23.38 | 0 / 5 / 862+561 / 19.10 | 0 / 5 / 862+561 / 19.11 |
  | 100 | 100 / 5 / 1,079+41,596 / 17.98 | 100 / 5 / 866+43,657 / 17.74 | 100 / 5 / 866+43,657 / 17.75 |
  | 500 | 500 / 5 / 1,079+207,364 / 26.37 | 100 / 5 / 866+43,943 / 25.06 | 500 / 9 / 2,682+217,641 / 61.20 |
  | 1,200 | 500 / 5 / 1,079+207,350 / 23.87 | 100 / 5 / 868+43,947 / 31.89 | 1,200 / 16 / 5,873+521,777 / 172.14 |

  **Interpretation:** At 500 and 1,200 rows, the bounded first response was about 79% smaller than the capped baseline. The baseline returned only 500 rows at 1,200. Completing the 1,200-row retained window required 16 requests and 172.14 ms locally. This is a request-stage benchmark, not an on-device end-to-end latency result.
- [ ] Verify startup/background/offline/restart/account-switch/page mutation flows in simulator/device and note these results independently from local tests.
- **Device gate (2026-11-29):** Approved temporary native projects were generated under `/private/tmp/cediwise-budget-native-qa-20261129`; prebuild made no tracked source changes. The iOS release build succeeded with `SENTRY_DISABLE_AUTO_UPLOAD=true`; its bundle contains `127.0.0.1:55321` and no hosted Supabase URL. The app installed and launched in the iPhone simulator to the onboarding screen. Android arm64 `assembleRelease` succeeded with the Sentry upload task excluded; its bundle contains `10.0.2.2:55321` and no hosted Supabase URL. The APK installed and launched in the emulator; onboarding, Home, Savings Vault, and Budget routes rendered. At first, the isolated API health check reset connections while Docker was unhealthy. After the approved Docker force stop/start, the API recovered and the host auth health endpoint returned HTTP 200; all 182 local pgTAP checks passed again. The initial Android manifest targeted SDK 36 but omitted `usesCleartextTraffic`; HTTP to the local Supabase endpoint was therefore blocked by Android before reaching Kong, matching the app's `Network request failed` error. A second temporary Android release build compiled with `http://127.0.0.1:55321`, the local Supabase anon key, Sentry upload excluded, and `usesCleartextTraffic=true` added only to the generated QA manifest. It was installed with app data preserved and `adb reverse` configured. The corrected app launched to its sign-in screen. The app's phone sign-in uses Firebase Phone Auth, and no Firebase Auth emulator connection is configured in source; using the hosted Firebase auth service would violate the local-only QA boundary. Therefore no authenticated device session was available to reopen the server-backed expense ledger. No transaction was created or changed. The host auth health endpoint remains HTTP 200, while server-backed startup, account switch, pagination, mutation, offline and restart flows remain unverified. A local Firebase Auth emulator path is required to finish authenticated device checks under the local-only constraint. Earlier build attempts used `SENTRY_DISABLE_AUTO_UPLOAD=1`, which Sentry treated as false; its upload step failed because no auth token was configured. The successful builds used the correct disable setting or excluded the upload task, and no successful source-map upload was reported.
- **Local-only follow-up (2026-11-30):** Reran seven focused mobile Jest suites for hydration, cached history, expense-history paging, and offline outbox/account scoping: 69 tests passed. Reran the isolated local Supabase pgTAP suite: 182 tests passed. The local auth health endpoint returned HTTP 200 and all project containers were healthy. No Firebase or hosted endpoint was used. The emulator remains at sign-in, so authenticated device scenarios remain open. The phone-auth path exchanges its Firebase ID token through `auth-phone-firebase`, but that function source is absent from this checkout; local Supabase also has `[auth.third_party.firebase].enabled = false`. Do not use hosted auth to close the device gate. A local Supabase test session can exercise budget flows under real local RLS without testing Firebase, while a Firebase emulator path would need a new local token exchange and separate auth review.
- **Synthetic session attempt (2026-11-30):** Tried three short-lived synthetic users in the isolated local Supabase project through the existing app callback, first with fragment tokens and then query tokens. The app returned to its sign-in error screen. A loopback relay received the emulator's `/auth/v1/health` request and got HTTP 200, but the callback still did not establish a session. Removed all three synthetic users, stopped the relay, restored the emulator's original reverse-port mapping, and confirmed no budget transactions were created. No source auth code was changed; the authenticated device gate remains open pending a reviewed local auth path.
- **Local service failure and recovery:** The host data volume was 99% used with 10 GiB available. Docker Desktop logged `no space left on device` writing its VM console at 18:32:55 UTC. At 18:33 UTC, Docker daemon logs showed I/O errors writing container logs; the VM kernel logged failed writes to `vda`, an aborted EXT4 journal and a superblock write failure. Docker's local API socket timed out and port 55321 reset connections. This strongly indicates host storage pressure caused Docker VM write failures and left its filesystem unusable; the logs establish the failure mode but not the exact initiating write. With approval, the temporary native QA directory was removed and host free space increased to 19 GiB. The approved graceful restart and detached stop both timed out; after separate approval, `docker desktop stop --force` and `docker desktop start` restored the isolated local stack. All project containers became healthy, the local auth health endpoint returned HTTP 200, and the 182-check pgTAP suite passed. No prune, reset or volume deletion was performed. The corrected Android QA build was stopped at the unauthenticated sign-in screen; an authenticated API request has not yet been verified on device.
- [x] Update CURRENT_STATE, audit, and architecture statements only to the evidence actually obtained. Keep unverified device/database/runtime statements explicit.
- [x] Record offline retention as current cycle plus 90 local calendar dates including today. Record deployment and production behavior as unverified until a separately authorized rollout.
- [x] Run `git diff --check` and inspect the exact working-tree diff. Do not stage, commit or push; repository policy requires a separate structured commit approval proposal.

## Handoff and gates

- Apply Tasks 1–8 in order; Tasks 1–2 establish server contracts, Tasks 3–5 establish safe client persistence, Tasks 6–7 integrate exact consumers and UI, and Task 8 closes source/runtime evidence.
- A database push, function deployment, store release, or production claim is outside this plan and requires explicit separate authorization.
- Do not mark A1 complete until financial writer gates, cross-device revision races, legacy-row recovery, ledger pagination/edit/delete, and scoped validation all pass.
- No commit is part of this plan. If later requested, prepare the repository-mandated pre-commit proposal with exact files and message, then wait for explicit permission.

## Self-review: spec coverage

| Spec requirement | Plan tasks |
| --- | --- |
| First-page render, background fill, retained offline window, revision races, setup coherence, legacy row safety | 3–4 |
| Searchable full ledger, stable cursors, month choices/subtotals, old-row edit/delete | 1, 5, 7 |
| Exact cycle/Insights/month aggregates and financial-writer gating | 1–2, 6 |
| Pending/in-flight/ambiguous mutation behavior and crash recovery | 2, 5–6 |
| SMS import reconciliation and account isolation | 3–5 |
| RLS, authenticated RPC execution, idempotent receipt replay | 1–2, 5, 8 |
| Performance measurements and separate simulator/deployment evidence | 8 |

Placeholder review found no unresolved implementation placeholders. Commit, push, and deployment commands are intentionally excluded because this repository requires separate approval for those operations.
