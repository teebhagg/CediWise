# Performance audit

**Last reviewed:** 2026-11-26 11:36 UTC  
**Method:** Static query/render-path inspection. No profiler, Lighthouse run, device benchmark, production trace or load test was run.

## Findings

### PERF-001 — Budget history hydration loads all pages before persisting

- **Priority:** High for startup/resource scaling; current history-completeness source fix is not device-verified
- **Evidence:** `cediwise-mobile-app/utils/budgetHydrate.ts` uses `fetchAllCursorPages()` with 500-row requests, stable `occurred_at` plus `id` order, and a keyset cursor. It loads every page before returning the hydrated state.
- **Impact:** The former total 500-row omission is corrected in source, but initial hydration still transfers and retains the full history before persistence. Startup request count, bytes and memory therefore grow with account size; no runtime measurement was taken.
- **Next step:** Introduce bounded first-page hydration and explicit list pagination, preserving pending edits and older cached pages. Add server-side period totals/search where calculations require complete history before reducing client data. See [budget implementation plan](../features/budget-tracking/IMPLEMENTATION_PLAN.md).

### PERF-002 — Independent budget reads are issued sequentially

- **Priority:** Medium
- **Evidence:** `fetchBudgetStateRemote()` awaits profile, income sources, cycles, categories and transactions in sequence (`utils/budgetHydrate.ts:41-174`).
- **Impact:** Hydration latency accumulates across independent network round trips.
- **Next step:** Measure cold and warm hydration first; if material, run independent reads concurrently while preserving failure/partial-state semantics and RLS.

### PERF-003 — Admin user list materializes a large fixed page

- **Priority:** Medium; confirm scale before changing
- **Evidence:** `cediwise-dashboard/lib/actions/users.ts:70-108` requests up to 1,000 Auth users, then fetches profile/subscription/device rows and constructs maps before returning a page.
- **Impact:** Memory, query size and response time grow with the user base; behavior beyond the requested page size is tied to the fixed Auth limit.
- **Next step:** Page Auth and related data together or use a server-side query/RPC designed for the filters. Preserve exact counts and search semantics.

## Measurement plan

Capture budget hydration duration and row counts at 0, 100, 500 and 1,000+ transactions; record query count and transferred bytes. Capture admin user-list latency at representative account sizes. Profile a low-end supported device before optimizing screen components.

There is no measured regression finding in this audit. The current source observations were checked on 2026-11-26; no profiler, release build, or representative device measurement was run. See [technical debt](../architecture/TECHNICAL_DEBT.md) for the current prioritization.
