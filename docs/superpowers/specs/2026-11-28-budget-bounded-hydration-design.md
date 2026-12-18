# Budget bounded hydration and full ledger design

**Date:** 2026-11-28  
**Status:** Approved by user after written-spec review
**Scope:** CediWise mobile budget startup hydration, transaction history, and transaction-derived summaries.

## Context

`fetchBudgetStateRemote()` currently fetches every `budget_transactions` row in 500-row keyset pages before it persists the hydrated budget. The `Expenses` screen then filters and groups the full `BudgetState.transactions` array locally. Budget overview calculations and spending insights also derive totals from that array. This prevents the previous total-row cutoff but makes startup work and memory grow with the full ledger.

The table already has a source migration for a `(user_id, occurred_at DESC, id ASC)` cursor index and an owner RLS policy. Neither local source nor migrations prove that the index or policy is deployed remotely.

## Goals

- Render the budget after one bounded recent transaction page instead of waiting for the entire ledger.
- Make every saved transaction reachable through a stable, searchable, paged ledger.
- Keep budget and insight totals exact when the local transaction cache is partial.
- Preserve pending local writes, existing server rows, and account isolation during paging, retries, and cache refresh.
- Keep the active budget cycle and the previous 90 days available offline; older history is fetched online on demand.

## Non-goals

- Change transaction business rules or conflict-resolution policy; local mutation persistence becomes durable and server writes gain idempotent receipts.
- Change income, tax, allocation, rollover, or cycle rules.
- Deploy a migration, Edge Function, or mobile release as part of local implementation.
- Prune remote history or discard pending local mutations.

## Proposed design

### Startup and local cache

1. Continue loading profile preferences, income sources, cycles, and categories as budget setup data.
2. Fetch and persist only the first fixed-size transaction page during initial remote hydration. Choose the initial page size from local measurements; 100 rows is the starting candidate, not an asserted performance result.
3. The retained offline window is the union of transactions whose `cycle_id` is the active cycle and rows whose `occurred_at` is within the prior 90 calendar dates, including today. Use the device's IANA timezone (there is no configured budget timezone) to compute local midnight at the start of the 90th date and local midnight tomorrow as the exclusive end; advance by calendar dates, not fixed 24-hour durations. Both conditions are required because current create/edit flows allow `cycle_id` and `occurred_at` to disagree. The first render page is the newest page of this union.
4. Read the setup inputs used to choose the active cycle and categories at the same captured revision as transaction pages. If that revision changes between setup and the first page or during the scan, discard the staged setup and pages, reload setup inputs, recompute the retained union, and restart at the new revision. Pages carry one owner-scoped budget-history revision that changes transactionally on budget transaction, category, or cycle insert/update/delete, since all can change row membership, labels, search results, or aggregate meaning. Pages, distinct-month metadata, subtotals, and aggregates use/check the same revision; a final completion check confirms it did not change during the scan. Only a scan completed at one unchanged revision can replace authoritative cached rows and mark that revision/window complete. If revision support is unavailable, pages remain best-effort and must never claim complete offline coverage, prune old rows, or replace the prior authoritative snapshot.
5. Keep last-known rows visible during refresh. Stage refreshed authoritative rows separately. Only after a complete successful scan, atomically replace server-confirmed rows for that exact interval, preserve outbox-owned optimistic rows and every unverified legacy row, and commit coverage/cursor metadata together. An unverified legacy row can be promoted to server-confirmed only by ID lookup at the same revision; if absent remotely and without queue intent, preserve it as unresolved local data. This removes server-deleted rows and reflects date/cycle moves without exposing half-refreshed data. A failed or interrupted scan leaves the previous snapshot intact and stale.
6. Serialize local persistence per user and guard every asynchronous page/refresh commit by captured user ID, cache generation, and server snapshot revision. A user switch or mutation acknowledgement invalidates older requests. Introduce one shared durable mutation protocol for every budget transaction writer: atomically persist mutation intent/outbox record and optimistic state before exposing it; the queue is the source of truth for pending overlays after restart. Give each intent a stable UUID and write it through an authenticated idempotent server mutation RPC that stores the operation receipt atomically with the row change. On timeout/restart, query the receipt by UUID; never infer success from matching current row fields or an error-free zero-row update. If the receipt is unavailable, keep the mutation unresolved and its affected aggregates unavailable until explicit recovery/resolution. Refresh/page commits coordinate with intent creation and acknowledgement so no persist-before-enqueue gap can lose an edit/delete or let an old response overwrite it. Keep pending local creates/edits and suppress pending deletes until acknowledgement.
7. The current cache has no per-row sync provenance, so legacy rows cannot be assumed remote-confirmed anywhere in the cache. Reconcile their IDs against the server at the captured revision before treating them as server-owned. Prune only confirmed remote rows outside the retained union, with no pending mutation. If an ID is absent remotely but has no durable queue intent, preserve it as unresolved local data (or recover it as a durable create intent) rather than silently deleting it. Retain the full server ledger.

The offline indicator must distinguish a fully cached offline window from a window still downloading. A partial cache is never presented as complete.

### Full history ledger

Add a shared transaction-history read seam used by startup hydration and the Expenses screen. It will return a page, next cursor, and whether more rows exist. Ordering is the existing deterministic `(occurred_at DESC, id ASC)` order.

The Expenses screen will load further pages as the user scrolls, with retry that retains already loaded rows. Cursor, cache and in-flight request identity include user ID, query, bucket, month range, timezone, and server snapshot revision. Stale responses are canceled or ignored. Search matches notes and currently existing same-owner category names across server history; literal search escaping and case-folding are defined once and shared by page queries and subtotal queries. The current schema nulls category references on category deletion and stores no label snapshot, so those rows display/search as Uncategorized unless a separately approved schema addition preserves the historical label. Month options come from a server-backed distinct-month query or equivalent page metadata, not only currently loaded rows. A month subtotal represents the full matching month, not only its loaded page.

Paged rows must enter the existing transaction mutation workflow. Selecting an older row for edit/delete first hydrates that exact row into the mutation state (or uses an equivalent ID-based mutation seam); a missing row may never silently no-op. After an acknowledged mutation, invalidate affected pages, month availability, subtotals, and cursors. For an in-flight read, apply the mutation/outbox overlay or discard its response so an edit, delete, occurred-at move, or bucket move cannot be undone by stale data.

Search and paging use the signed-in Supabase client and the existing owner RLS contract. Add an index only if query-plan or timing evidence shows the current cursor index does not support the chosen search path.

### Exact summaries

Add the smallest additive database RPC contract needed for exact aggregates:

- Exact totals by explicit cycle ID(s), grouped by bucket and category, for active-cycle overview, rollover preview, rollover execution, and historical rollover backfill. Totals follow the current cycle-membership rules, not just transaction date. Until exact totals are available for the specific source cycle, any operation that creates/deposits rollover from it must wait or fail visibly; it must never use a partial local sum.
- Before implementation, inventory every transaction-derived financial decision in `useBudgetScreenState`, category-limit checks, reconciliation, cash-flow, home-visit summaries, vault, and budget hooks. Route each decision to an exact aggregate contract or make it unavailable/disabled while its required coverage is incomplete; a visual-only summary may be marked incomplete, but must not feed a write or recommendation as if exact.
- Selected Insights ranges and chart buckets, grouped by the dimensions and rules already displayed by Insights. The contract must match existing behavior for date-range selection, cycle-membership calculations (including 6-month/1-year comparisons), calendar chart buckets, debt and uncategorized handling, and case-folded category grouping. Define local timezone boundaries, exclusive range end, currency precision/rounding, and duplicate category-name behavior. Server aggregate fixtures must match the existing independent client calculation for all supported ranges.
- Full matching month totals for the Expenses section headers.

For the first implementation, do not apply optimistic deltas to aggregate values. Mark every aggregate scope affected by a pending, in-flight, or ambiguously acknowledged transaction/category mutation unavailable until the mutation is acknowledged and a fresh aggregate has been fetched. An ambiguous timeout remains unresolved until server reconciliation determines whether the write committed. Apply the same rule to offline cached totals; a same-device mutation makes them unavailable immediately. After acknowledgement, invalidate affected aggregates/pages and fetch a fresh base before displaying an exact value. Category deletion effects use the same durable mutation protocol and cannot leave stale category totals visible. Cross-device freshness is represented by server snapshot revision and last-confirmed time; offline data is exact only as of that revision/time, not guaranteed current against other devices.

The RPC must be `SECURITY INVOKER`, derive ownership from `auth.uid()`, validate cycle IDs and ranges, use parameter-bound search inputs, and grant `EXECUTE` only to `authenticated`. It must preserve underlying RLS for transaction, cycle, category, and change-revision lookups. The mobile client distinguishes an empty aggregate from unavailable/failed and never substitutes a partial local sum or zero on failure. Missing-RPC compatibility fallback is allowed only when local cache coverage for the requested scope is complete at its recorded revision and no unresolved outbox mutations affect it; otherwise show unavailable and prevent financial writers or recommendations that depend on exact totals.

When offline, use aggregates cached for the retained window where possible and label older or uncached ranges unavailable until reconnect. Do not imply that a partial local sum is a complete historical total.

### Compatibility and failure handling

- Keep old client reads and writes compatible; new read/mutation RPCs, revision tracking, and indexes are additive. Deploy ordering must be documented: server migration/RPC before client code that requires it, with the complete-cache fallback above for phased rollout.
- `useSmsImport` independently hydrates and can replace the same cache. Route it through the shared user/generation-guarded reconciliation seam, or ensure it cannot replace a newer cache snapshot. All persistence paths serialize per user.
- A later page failure leaves last-known rows intact, marks relevant coverage stale/incomplete, and retry restarts the staged scan from the beginning at a newly read revision. Cursor and staged rows are committed atomically; a changed revision invalidates the scan, including changes from a second device.
- Account changes cancel or ignore the old user's fetch and never merge data across user IDs. Refresh responses are similarly invalidated on mutation acknowledgement.
- Empty history, unavailable remote data, failed requests, and stale cached history remain distinct states.
- No remote deployment or database push is included in this implementation.

## Alternatives considered

1. **Server pages plus exact aggregates (selected):** bounds startup and preserves exact summaries. Requires a small database read API and client pagination state.
2. **Progressively load all rows into one client array:** avoids blocking first render but grows client memory and can make totals incomplete until every page arrives.
3. **Maintain denormalized totals on each write:** makes reads fast but adds consistency and repair paths to every create, edit, delete, import, and retry.

## Validation and acceptance

- Page boundaries at 0, one less than configured page size, exactly page size, one more, and multiple pages (including 499/500/501/1000 regression cases), with equal timestamps, produce no omissions or duplicates.
- Search, bucket/month filters, distinct month options, and month subtotals cover records beyond the first page; test literal wildcard characters, duplicate category labels with case differences, and a paged-only old row edited/deleted by ID.
- Independently calculated fixtures match explicit-cycle rollover/overview totals and each Insights range/chart rule, including out-of-cycle timestamps, daylight-saving or timezone-midnight boundaries, debt and uncategorized cases, and rounding.
- Pending create/edit/delete survives page fetch, refresh, failure, retry, restart, and account switching. Include late page response after an acknowledged delete, date/cycle move, amount/bucket/category edit, failed refresh, and SMS-import hydration; no stale response may resurrect or revert data.
- A cross-device transaction/category/cycle change during multi-page fill changes the revision; the staged scan restarts and only a stable-revision scan may replace cache or mark coverage complete. Without revision support, verify the app retains prior authoritative cache and labels new pages best-effort/incomplete. A category rename between search pages also restarts the query snapshot.
- A cycle update between setup load and first transaction page restarts full hydration, recomputes the active-cycle scope, and does not mark the former cycle complete.
- Crash/restart during mutation-intent creation, between local optimistic persistence and queue submission, and after the server write but before acknowledgment cannot lose the mutation. A lost reply followed by a second-device overwrite resolves from the immutable receipt. In-flight or ambiguous writes make affected totals unavailable until receipt reconciliation and fresh aggregate fetch.
- Legacy cache rows without sync provenance, both inside and outside the retained union, are never discarded without server ID confirmation. A row absent remotely and absent from the outbox is preserved/recovered and surfaced for resolution.
- Rollover and historical backfill cannot over-deposit from a partial/missing cycle aggregate; verify writers remain unavailable until exact totals or complete eligible local coverage exists.
- Initial render needs only one bounded transaction page; background window fetch resumes safely after interruption. Use active-cycle rows with old timestamps and recent rows assigned to another cycle.
- Offline state identifies complete/stale/partial coverage, honors current-cycle-plus-90-day boundary, and does not show stale or partial aggregates as exact after a pending outbox mutation.
- Validate the RPC against a disposable/local database: `anon` denied, two owners isolated, owner-derived reads, category/cycle joins and totals constrained to caller ownership, and authenticated execute grants only.
- Validate mutation RPCs as authenticated owner-scoped operations. Replaying the same `(owner_id, intent_uuid)` and payload returns the stored receipt without applying a second mutation; reusing the UUID with a different payload is rejected. A lost response followed by a second-device overwrite still resolves from the immutable receipt.
- Record query count, transferred bytes, and hydration duration before/after at 0, 100, 500, and 1000+ rows. Do not infer a performance improvement without measurements.
- Simulator/device, deployed migration, and production behavior remain separate verification gates.

## Relevant source

- `cediwise-mobile-app/utils/budgetHydrate.ts`
- `cediwise-mobile-app/utils/cursorPagination.ts`
- `cediwise-mobile-app/stores/budgetStore.ts`
- `cediwise-mobile-app/app/expenses.tsx`
- `cediwise-mobile-app/hooks/useBudget.ts`
- `cediwise-mobile-app/app/budget/insights.tsx`
- `cediwise-mobile-app/components/features/budget/insights/insightsData.ts`
- `supabase/migrations/20261125120000_mobile_history_cursor_indexes.sql`
- `docs/features/budget-tracking/IMPLEMENTATION_PLAN.md`

## Implementation evidence update (2026-11-29)

Local source now contains bounded retained-window hydration, revision-bound aggregate consumers, the searchable paged Expenses route, and a guarded cycle-rollover writer. Mobile unit tests cover the client paths. The new SQL migrations and pgTAP assertions have not been applied/run; device behavior, cross-device revision races, performance measurements and deployment remain open. See `docs/superpowers/plans/2026-11-28-budget-bounded-hydration.md` for verified task status and remaining gates.
