# Savings Vault cache reconciliation design

**Date:** 2026-11-28  
**Status:** Approved by the user and spec review; implemented and locally verified 2026-11-28.
**Scope:** CW-MOB-09 improvement A1, reconciling cached deposits with a successful empty remote result.

## Problem

`vaultStore.initForUser` loads the user-scoped AsyncStorage cache, then fetches `vault_deposits`. It currently replaces the cache only when the remote response contains rows. A successful empty response therefore leaves cached deposits visible as if they were still confirmed. The manual refresh path already starts from remote rows and merges queued vault mutations, so startup and refresh currently have different reconciliation behavior.

The store has uncommitted working-tree edits that add account-change clearing and `lastError` reporting. Those edits predate this design and must be preserved when implementation begins.

## Goal

Make startup hydration treat every successful remote response, including an empty result, as the confirmed server state, then overlay identified pending vault mutations. On remote failure, keep the account's cache as last-known data and retain the failure state; do not present the failed read as a successful empty result.

## Design

Keep reconciliation in `stores/vaultStore.ts` and reuse `mergeRemoteDepositsWithPendingQueue` for both startup hydration and manual refresh. This helper uses the remote rows as the base, applies a queued update only when its deposit is present remotely, and adds queued inserts that are not yet present remotely. It scopes queued rows to the active user and deduplicates by deposit ID.

For `initForUser(userId)`:

1. Load the user-keyed cache as a fallback while the remote request is pending. Preserve the existing behavior of publishing startup state after the remote attempt settles; this change does not add an intermediate cached-value render.
2. If the remote query resolves without an error and returns a row array, map its rows even when the array is empty, merge identified pending queue entries, and use that reconciled list as the state and cache value. Only an actual empty array is authoritative empty data.
3. If the remote read fails, retain the loaded cache, set the existing error state, and do not advance `lastSyncedAt`.
4. If there is no Supabase client, keep the local-cache behavior and do not advance `lastSyncedAt`. If a query returns `data: null` without an error, treat it as unavailable rather than as a successful empty response; keep the cache, set the error state, and do not advance `lastSyncedAt`.
5. After each asynchronous boundary and before persisting or applying results, require both the captured logout epoch and `get().userId` to still match `userId`. This prevents a request started for one account from updating the cache/state after a direct account switch.

Manual refresh continues using the same reconciliation helper and empty/failure semantics. If there is no active user, it keeps the existing recompute-and-return behavior. If a user is active but no Supabase client is configured, it preserves the current deposits and sync/error metadata without claiming a successful sync. For a configured client, it must recheck both the captured logout epoch and active user ID after the Supabase request and queue load, and immediately before cache persistence and state updates. No schema or queue format change is needed.

## User-visible behavior

- A successful empty server read clears cached confirmed deposits from the displayed total and history.
- A queued local insert remains visible once until the queue is synchronized.
- A queued update is applied to its matching remote deposit.
- A failed server read retains the last-known cached value and exposes the failure through the store's existing error state.

## Acceptance criteria

1. Startup with stale cached deposits and a successful empty remote response results in no confirmed deposits and a zero deposit total when no pending inserts exist.
2. Startup with a successful nonempty response replaces stale cached rows with remote rows.
3. Queued inserts absent remotely remain in the reconciled state exactly once; a matching remote row is not duplicated.
4. Queued updates apply to matching remote rows without restoring unrelated cached rows.
5. A failed remote read or a response with `data: null` retains the cached deposits, sets an error, and does not advance the successful-sync timestamp. With no configured client, startup retains local-cache behavior and refresh preserves current state and metadata; neither claims a successful sync.
6. Account changes and logout races cannot apply one user's result to another user's vault, including startup and refresh requests already in flight during a direct account switch.
7. The same remote-plus-queue and empty/failure rules hold for startup and manual refresh.

## Test coverage

Extend `stores/__tests__/vaultStore.test.ts` to cover successful empty and nonempty startup reads, queued insert reconciliation and deduplication, queued updates, failed reads and `data: null` with a cached value, empty refresh results, and account/logout race protection for both startup and refresh. Tests must assert deposits and computed totals, not only helper return values.

## Alternatives considered

- **Union remote data with cache:** rejected because stale rows can persist after an authoritative server deletion or clear.
- **Replace cache with remote rows only:** rejected because it drops identified offline inserts that have not reached the server.
- **Share remote-base reconciliation between startup and refresh:** selected because it preserves pending queue semantics while allowing an empty successful response to clear stale confirmed data.

## Out of scope

- Withdrawals, transfers, savings goals, scheduled contributions, or a schema migration.
- Changing the meaning or label of the vault total.
- Resolving whether the vault is a cumulative deposit tracker or a ledger for available savings.
- Changing budget queue ownership, retry behavior, or mutation formats.

## Risks and evidence boundaries

- A multiple-device test is still needed to validate reconciliation against hosted persistence behavior; local store tests do not prove remote RLS or deployment state.
- Cache data remains a fallback held during startup hydration and is published after the remote attempt settles; no intermediate cached-value render is added.
- Pending updates whose referenced row is absent remotely are not restored from cache. The remote result remains authoritative for confirmed rows; this design does not add conflict recovery or deletion semantics.
- The current working tree contains unrelated staged, unstaged, and untracked changes. Implementation must preserve them and review only the intended vault diff.
