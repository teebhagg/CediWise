# Savings Vault Cache Reconciliation Implementation Plan

> **For agentic workers:** Follow this plan task by task; preserve all pre-existing worktree changes.

**Goal:** Make startup and manual refresh reconcile authoritative remote vault rows with identified pending queue mutations, so successful empty responses clear stale confirmed deposits without losing offline inserts.

**Architecture:** Keep the behavior in `stores/vaultStore.ts` and reuse `mergeRemoteDepositsWithPendingQueue` for startup and refresh. Retain the per-user cache only as a fallback when remote data is unavailable, and reject in-flight results after account switches or logout.

**Tech Stack:** Expo React Native, TypeScript, Zustand, Supabase JS, AsyncStorage, Jest.

**Spec:** `docs/superpowers/specs/2026-11-28-savings-vault-cache-reconciliation-design.md`

## Global Constraints

- A successful remote row array, including `[]`, is authoritative for confirmed rows.
- Overlay only identified pending queue inserts and updates; do not union stale cache rows into confirmed remote data.
- On failed/unavailable reads, keep cached/current deposits and do not advance `lastSyncedAt`.
- Before applying asynchronous results, require both the captured `logoutEpoch` and active `userId` to match.
- Preserve all existing user changes; do not stage, commit, or push.

---

## File structure

- `cediwise-mobile-app/stores/vaultStore.ts` owns active-user preparation, startup hydration, manual refresh, pending-queue reconciliation, cache persistence, and account/logout race guards.
- `cediwise-mobile-app/stores/__tests__/vaultStore.test.ts` owns deterministic tests of the public store behavior using AsyncStorage and the existing Supabase test double.
- `cediwise-mobile-app/app/vault.tsx` disables starting-balance submission while the store is prepared/loading; the store action independently rejects writes until hydration settles.
- `cediwise-mobile-app/utils/resetStoresOnLogout.ts` connects auth logout to the vault store's logout epoch reset, invalidating in-flight requests.
- `cediwise-mobile-app/contexts/AuthContext.tsx` invokes the shared reset before clearing persisted auth data in both explicit logout and `SIGNED_OUT` cleanup, closing the cache-purge ordering window.
- `cediwise-mobile-app/app/_layout.tsx` prepares Vault identity synchronously per authenticated user, then initializes after queue sync and budget hydration; stale bootstrap work is cancelled by user and effect ownership.
- The approved design spec remains the behavior source; no schema, queue format, or UI changes are planned.

## Task 1: Cover startup reconciliation behavior

**Files:**
- Modify: `cediwise-mobile-app/stores/__tests__/vaultStore.test.ts`

**Interfaces:**
- Consumes: `useVaultStore.initForUser(userId)`, the mocked Supabase query chain, `loadBudgetQueue` storage behavior.
- Produces: regression cases for successful empty/nonempty remote reads and queued mutations.

- [ ] Add a successful-empty startup test with no pending inserts: save one stale cached deposit and at least one ended budget cycle, configure Supabase to return `{ data: [], error: null }`, call `initForUser`, and assert `deposits` is empty and `summary.totalBalance` is `0`.
- [ ] Add a queued-insert test using the real `saveBudgetQueue` export from the partially mocked `budgetStorage` module. Persist one `insert_vault_deposit` for the same user, return an empty remote array, initialize, and assert the pending deposit appears exactly once.
- [ ] Add a queued-update test with a remote deposit of ID `d-update` and a matching queued update that changes amount and note. Assert the updated values appear and an unrelated cached row does not.
- [ ] Run focused tests only if the user has asked for verification; otherwise keep the test additions as implementation coverage and report they were not run.

## Task 2: Share reconciliation during startup

**Files:**
- Modify: `cediwise-mobile-app/stores/vaultStore.ts`
- Test: `cediwise-mobile-app/stores/__tests__/vaultStore.test.ts`

**Interfaces:**
- Consumes: `mergeRemoteDepositsWithPendingQueue(userId, remote)`.
- Produces: `initForUser` uses the same remote-base and pending-queue rules as `refreshFromRemote`.

- [ ] Keep the loaded user cache in `deposits` until the remote query and queue merge both succeed; do not assign a remote-only list before queue reconciliation completes.
- [ ] Treat a response with `error === null` and `Array.isArray(data)` as a successful read. Map `data`, including an empty array, and await `mergeRemoteDepositsWithPendingQueue(userId, remote)` before replacing the cache-derived `deposits` variable.
- [ ] Treat a query error or `data === null` as unavailable. Leave the cache-derived `deposits` unchanged, set `lastError`, and leave `lastSyncedAt` unchanged.
- [ ] Apply queued updates oldest-to-newest (the budget queue is exposed newest-first); multiple pending updates to one remote row must leave the newest queued amount visible.
- [ ] Do not run historical cycle backfill after a successful empty remote result; otherwise backfill can recreate the rows an authoritative empty read cleared. Preserve backfill behavior for other paths and make its test mock model a successful flush becoming visible remotely.
- [ ] After AsyncStorage read, Supabase response, queue merge, and any later async backfill work, abort if either `get().logoutEpoch !== epoch` or `get().userId !== userId`.
- [ ] Preserve no-client behavior: hydrate from the user cache and do not claim a remote sync.

## Task 3: Protect manual refresh and test failures/races

**Files:**
- Modify: `cediwise-mobile-app/stores/vaultStore.ts`
- Test: `cediwise-mobile-app/stores/__tests__/vaultStore.test.ts`

**Interfaces:**
- Consumes: the existing `refreshFromRemote()` action and store state guards.
- Produces: refresh cannot publish or persist results for an account that is no longer active.

- [ ] In `refreshFromRemote`, capture `userId` and `logoutEpoch`; keep the current recompute behavior when there is no active user.
- [ ] When a user is active but Supabase is not configured, preserve deposits, `lastError`, and `lastSyncedAt` unchanged.
- [ ] Treat `{ data: [], error: null }` as authoritative empty plus pending queue overlay. Treat errors or `data: null` as failures that set `lastError` without replacing deposits or advancing `lastSyncedAt`.
- [ ] After the Supabase response and queue merge, and immediately before cache persistence and state updates, verify both captured values still match the active store. Abort stale work without modifying the new user's store state.
- [ ] Add `useVaultStore.resetForLogout()` to the shared `resetStoresOnLogout` utility so actual auth logout increments the vault logout epoch and clears in-memory deposits.
- [ ] In both `AuthContext` exit paths, await `resetStoresOnLogout()` before `clearAuthData()` so stale requests are invalidated before the vault cache purge begins.
- [ ] Add startup and refresh race tests with deferred Supabase responses: wait until A's remote query has started, switch from `user-A` to `user-B` or invoke the shared logout reset before resolving A's request; assert A's deposits never enter B's state or repopulate the logged-out cache. Keep the existing store-level logout-race test.
- [ ] Add a failed-refresh test asserting cached/current deposits remain and the successful-sync timestamp does not change.
- [ ] In the app bootstrap effect, start user-scoped Vault initialization before the session-only hydration guard. On effect cleanup, cancel stale continuation; check active effect ownership and vault user/epoch after awaited bootstrap steps and before late Vault initialization or marking hydration complete. When no user is active, reset Vault to null.
- [ ] Separate synchronous `prepareForUser(userId)` from remote hydration: it sets active owner/clears prior account state without fetching. Run `initForUser(userId)` only after `syncNow()` and `hydrateFromRemote()` complete, and only if the effect still owns the current Vault user/epoch.
- [ ] Key bootstrap ownership to `userId` so a direct account switch runs the new user's sync/hydration path instead of being skipped by a session-wide boolean.
- [ ] Include the Vault epoch in the successfully hydrated user marker; returning to a prior user after another account preparation must not skip hydration after that preparation cleared state.
- [ ] Keep `isLoading` true during `prepareForUser`. Gate `setInitialBalance` while loading and disable the app dialog primary action and input until hydration completes.
- [ ] If budget queue sync or budget hydration rejects before Vault init, attempt `initForUser` for the still-current owner so cache/remote state settles and loading can end; do not mark the broader session hydrated. Preserve cancellation and user/epoch checks.
- [ ] Add a two-update/one-deposit assertion and a shared-logout cleanup case that resets Vault, clears its cache, then releases an in-flight response and confirms the cache remains absent.
- [ ] Add a store test proving `setInitialBalance` does not enqueue a mutation before hydration and an A→B→A ownership regression if a test seam is available.
- [ ] Run focused tests only if the user has asked for verification; otherwise report the tests added but not executed.

## Execution notes

- Do not alter `app/vault.tsx`; its working-tree changes are unrelated to A1.
- Do not create migrations or change vault labels, withdrawal semantics, or goals.
- Do not stage or commit. Repository governance requires a separate explicit commit approval and a structured proposal.

## Self-review

- Spec coverage: empty/nonempty remote, pending inserts/updates, failure/data-null, no-client behavior, account/logout races, shared startup/refresh rules, and evidence limits are represented above.
- Placeholder scan: no TODO/TBD or unassigned implementation steps.
- Type consistency: tasks use existing `initForUser(userId)`, `refreshFromRemote()`, `mergeRemoteDepositsWithPendingQueue(userId, remote)`, `logoutEpoch`, and `userId` contracts.
