# Android E2E run, 2026-12-11 (Pixel_9 emulator, dev client)

Status: E1b (offline edit then delete) NOT completed on Android. Blocked by an offline edit refusal.

## Results
- Online add of test expense "tea" (₵7.00, Groceries): server row created (id 69a29b7d-9a96-4a20-a082-df5b51755062, version 1). Sheet showed "Saved on this device · retry to finish" until closed; the row later showed on Budget.
- Airplane mode on: Expenses shows "Offline" pill and "Showing saved history that may be incomplete while offline" once the cached list loads (about 12 s after opening; screen is briefly blank with a spinner first).
- Offline edit of "tea" to ₵9: refused with "Budget state changed while saving; reload the latest state and retry." Repeated after a force-stop and relaunch. Outbox stayed empty; list still shows ₵7.00. Not applied, not queued.
- Dev-only LogBox overlay shows on each offline fetch console.error and covers the screen (dev build only).

## Screenshots
- e1b-04-after-save-online.png, e1b-07-airplane-expenses.png, e1b-11-after-offline-update.png, e1b-27-expenses.png

## Not run
- E1b offline delete step, E11e (export while unsynced), E2a/E2b (failed Use mine / Delete anyway on Android), E13, E14, item 4.

## Update: fix applied and E1b completed (same day)
- Fix: `hooks/useBudget.ts` wraps `updateTransaction` and `deleteTransaction` in `retryOnStateRevisionChange` (3 attempts, reloads store on retry); `utils/budgetMutationBase.ts` `selectMutationBase` now uses `===` (store ahead of disk falls back to persisted state). New test: store ahead of disk uses persisted.
- Jest: `npx jest budget` 54 suites / 441 tests passed. `tsc --noEmit`: only the pre-existing RNHostView style errors.
- E1b on Android: offline edit 7→9 and 9→8 queued; after reconnect the server row went to 8, version 3, outbox empty. Offline delete queued; after reconnect server row count 0, outbox empty, airplane mode off.
- Caveat: the original refusal was not reproduced after the fix; the fix is unproven against the original trigger. The Edit sheet spinner (~2 min) after a successful save is not diagnosed.

## Update: E11e and follow-on checks (same day)
- E11e offline (airplane on): one offline add ("Groceries ₵5", unsynced). Expenses list showed "Not synced yet" on that row and the offline banner. Export CSV stayed ENABLED offline; tapping it opens "Save expense history?" saying 1001 matching expenses, dates UTC, and "Offline: exported from expenses saved on this device, so older history may be missing." Source (utils/expenseHistoryExport.ts isExpenseExportDisabled) keeps offline export enabled by design; the older CODEX_LOG E11e entry (iOS, 2026-12-08) recorded export disabled offline. Owner decision needed on which is the intended behaviour. Save CSV was not tapped; dialog cancelled.
- E11e online with the unsynced row: Export CSV disabled, message "Sync your pending changes before exporting your complete expense history." (e11e-21.png).
- Sync defect: after airplane mode was turned off, the offline insert_transaction stayed in the outbox (retryCount 128, lastAttemptAt 07:04:57, lastError fetch failed). No Kong requests from the app for about 6 minutes, including after an app relaunch. The emulator's default network switched to cellular (T-Mobile); a raw TCP probe to 192.168.1.230:54321 from the emulator returned no HTTP reply, while the host reaches the same address (200). Not yet diagnosed as an app or emulator-network fault.
- Not run in this pass: E2a, E2b (need server reachable for the conflict setup), E13 (remaining sync-pill and failed-save cases), E14 (TalkBack and 2x text), item 4 (sign-out warning).
- Side observation: the Budget screen showed a "Syncing…" pill while offline and stayed there for several minutes.

## Update: emulator network fixed and E2a run (same day)
- Network: cold boot (`emulator -avd Pixel_9 -no-snapshot-load`) restored the route to the local stack. The queued offline insert then flushed (server row present, outbox empty). Earlier cellular-route state did not reach Kong.
- E2a setup: server row version bumped out-of-band (amount 5→7, v4) while the app held v3; the app's edit (₵9) raised "Changed elsewhere: It was updated on another device" with Current ₵7.00 / Yours ₵9.00.
- E2a step 1 (offline): "Yes, use my update" with airplane mode on queued update_transaction (amount 9, expected_version 4). Server unchanged (₵7.00, v4). The list showed ₵9.00 with "Not synced yet".
- E2a step 2 (reconnect): queue flushed without manual retry; server row amount 9, version 5 (single application, no duplicate). Outbox empty.
- Caveat: the app recorded no "fetch failed" toast for the offline Use-mine tap, and no explicit Retry was tapped. The reconnect path was automatic, not the Retry button path.
- Evidence: e2a-02-conflict.png, e2a-04-use-mine-offline.png.

## Update: E2b (same day)
- Setup: server row bumped out-of-band (₵9→₵8, v6) while app held v5. Online delete showed the "Changed elsewhere" dialog: "You tried to delete an older version. Current: ₵8.00 · Groceries. Delete anyway, or keep the updated version?" (e2b-02-conflict.png, e2b-03.png).
- Offline "Yes, delete anyway": UI stayed on a spinner with "fetch failed" toast; the delete was queued (delete_transaction, expected_version 6, retryCount 0) (e2b-04-delete-anyway-offline.png).
- Reconnect: the first reconnect did not flush (emulator network route fell back to a non-working state after the airplane toggle, same as before). After a cold emulator restart and app relaunch, the queue flushed: server row removed, outbox empty.
- Caveats: the dialog's spinner state after offline submit is a UX defect to log (no error shown inside the dialog). The flush depends on the emulator network route, not app retry. Only one submission was made, so no duplicate delete was observed.

## Update: E13 partial run (same day)
- Sync pill: pull-to-refresh on Budget showed "Sync successful — Your budget has been synced successfully" and cleared. PASS (e13-02-pull.png).
- Failed single save: offline add (₵5, Groceries) showed "Saved on this device · retry to finish" and "1 added" with a Retry button (e13-03-offline-save.png). After reconnect the save reached the server without tapping Retry; server shows one matching row; outbox empty. The Retry tap was therefore not exercised. PASS with that caveat.
- Not run in this pass: filtered CSV content verification (needs the Android file picker; not automated), E7 old-cycle draft, E8 recurring keyboard traversal, E11a New York month-boundary CSV proof, E14 (see below).
- Side note: the offline-save sheet and the Budget sync pill share the same "fetch failed" toast text; not separately diagnosed.

## Update: item 4 (sign-out warning) BLOCKED on Android (same day)
- Setup done: offline add ("Groceries ₵5", unsynced, "Saved on this device · retry to finish"), outbox held 1 item.
- Blocker: the profile control (header top-right, "Open profile") sits under the React Native dev-menu floating button; taps open the dev menu, not the profile. Deep link cediwisemobileapp:///profile landed on Home. Sign-out was NOT reached, so the warning and "Stay signed in" path are unverified on Android.
- Recovery: network restored; the unsynced item flushed (server row present, outbox empty). No sign-out performed.
- Next step options: disable the dev-menu floating button in the debug build, or use a dev-menu-free build for this check.

## Update: item 4 (sign-out warning) on Android (same day)
- Hidden dev-menu button: set debug-only preference `showFab=false` in the emulator app's expo.modules.devmenu.sharedpreferences.xml (device state only; no repo change). The profile control became reachable.
- Setup: airplane mode on, one offline expense saved ("Saved on this device · retry to finish"), outbox length 1.
- Result: Profile > Logout showed "Unsynced data — 1 change hasn't synced yet. Signing out deletes it from this phone for good." with "Sign out and delete" and "Stay signed in". Tapped "Stay signed in": account stayed signed in (Profile still shown) and the outbox kept the 1 item. PASS (i4-23-signout-warning.png).
- Not done: "Sign out and delete" was NOT tapped (destructive).
- Recovery: after network restored, the item did not flush (route issue as before; needs emulator cold restart). Outbox still has 1 item (lastError fetch failed).
- Revert debug setting: showFab back to true in the same prefs file if the floating button is wanted again.

## Update: queue flush after emulator cold restart (same day)
- Cold restart (`emulator -avd Pixel_9 -no-snapshot-load`), adb reverse, app relaunch. Outbox went from 1 to 0; the unsynced ₵5 Groceries expense is on the server (2 matching rows in the last 2 hours, from the item-4 and E13 saves).

## Update: UX and sync fixes (partial, same day)
- Offline delete: dialog closes at once and the row is queued (verified on device).
- Save wait: `SAVE_SYNC_WAIT_MS` 15s → 1.5s; a still-queued write returns as pending success; queue refresh no longer blocks the save. Jest budget/expense: 73 suites / 548 tests pass; tsc clean apart from the known RNHostView errors.
- Budget sync pill: hidden while offline; pull-to-refresh offline shows "Can't sync offline" toast instead.
- Export: offline export already enabled in code (no change); online-with-pending stays gated.
- Emulator network: after an airplane toggle, the default network moves to cellular and the local stack becomes unreachable. Disabling mobile data (`svc data disable`) keeps Wi-Fi as default; a queued offline write then flushed without a cold restart (verified once).
- Edit sheet: still open for several seconds after an online save; the save-path reads before commit were being timed, not finished. Not confirmed fixed.
- Not done: optimistic UI across the board; search ANR investigation; E18a/E18b, large text, E13 leftovers, E7, E8, E11a; item 4 "Sign out and delete" (approved, not run).

## Update: optimistic edit and add (same day)
- Edit and add now close the sheet immediately; the write runs in the background and the result is shown as a toast. Edit sheet closed in about 2–3 s on device (was 15 s+). Jest 548 pass; tsc clean.
- Still open: after an in-session online edit, the queued update stayed at retryCount 0 with no Kong traffic until the app was relaunched. A temporary lock trace showed queued history-lock operations that did not start in order; root cause not confirmed. Temporary logs removed.
- Delete already closes first (confirmed in code); not re-timed.

## Update: sync wedge trace (same day)
- Instrumented flush (temporary, removed): an online edit's background flush enters promptly, the terminal-failure read is instant, but the queue read waits about 4.4 s on the history lock. After that the flush does not reach its attempt in the observed window; no server requests are made.
- Next suspect: `flushOutbox` (outbox flush lock, utils/offlineOutbox.ts `withOutboxFlushLock`) taken after the queue read in `flushBudgetMutation` (utils/budgetSync.ts). Lock-order between the history lock and the outbox flush lock is unconfirmed.
- Search ANR, optimistic UI across all write paths, and the remaining device checks: not done.

## Update: sync stall trace (same day)
- Background flush after an online edit: account check ~0.7 s; `policy.loadQueue` (budget queue read, history lock) ~8.2 s; then the attempt starts. The outbox flush lock is taken immediately (no outbox-lock wait).
- Not yet split into lock wait vs AsyncStorage read (instrumentation was removed when the emulator became unstable; emulator restarted with 4 GB RAM after a System UI ANR under memory pressure).
- Temporary instrumentation removed from utils/offlineOutbox.ts, utils/budgetStorage.ts and utils/budgetSync.ts. Jest 548 pass; tsc clean.
- Not done: the root cause of the 8 s queue read; optimistic UI across all write paths; search ANR; device checks (E18a/b, large text, E13 leftovers, E7, E8, E11a, sign out and delete).

## Update: queue read investigation (ponytail pass, same day)
- Lock holders on relaunch: budget queue reads hold the history lock 0.1–1.5 s each for a queue of 0–2 items; state hydration holds it ~2.4 s. About ten queue reads run in a few seconds, so waits reach 2.8 s.
- The read itself is two AsyncStorage gets; the holds are latency, not work. Likely cause: JS thread and memory saturation on the emulator (app RSS about 1.2 GB on a 4 GB device) while the 1000-row list renders.
- Not changed: no code change for this finding. Options, pending a decision: (a) coalesce concurrent queue reads per account (must not return a pre-commit snapshot to a flush that just committed); (b) reduce the in-memory expense list (virtualize or page); (c) test on a larger device profile.
- Temporary lock instrumentation removed; utils/budgetHistoryOperationLock.ts restored. Jest 548 pass.

## Update: option (a) queue-read coalescing (same day)
- `loadBudgetQueue` now shares one in-flight read per account, only while no outbox write has started or finished since the read was requested (`outboxGeneration` in utils/offlineOutbox.ts, bumped before and after every outbox write).
- New tests: utils/__tests__/budgetQueueSingleFlight.test.ts (shares a read; does not share across a write). Budget/expense/outbox/queue suites: 84 suites, 594 tests pass. tsc clean apart from known RNHostView errors.
- Not measured on device after this change; the lock-wait reduction is expected, not confirmed.

## Update: lock waits re-measured (same day, emulator 4 GB)
- Budget open then Expenses: 55 history-lock operations. Queue reads: 41 calls, wait sum 3.0 s, hold sum 2.3 s (about 55 ms each). History commits (`commitHistoryStage`, 10 calls, ~1.1 s hold) and hydration snapshot (`loadBudgetHydrationSnapshot`, ~1 s hold) are the long holders that the queue reads queue behind.
- Earlier run (before coalescing, 2 GB emulator): max wait 2.8 s; this run max wait 1.0 s.
- Coalescing shares reads only between outbox writes; 41 reads still ran because history commits write the outbox during startup.
- Temporary instrumentation removed; lock module restored.

## Update: optimistic write paths (same day)
- `commitAndTry` and `enqueueAndTry` (utils via hooks/useBudget.ts) return once the write is durable in the queue; the sync attempt runs behind the screen. Conflicts and terminal failures reach the UI through the queue and its event subscribers (EditConflictDialog subscribes).
- Expense add/edit/delete, income add/edit/delete and category delete now return after the queued write; income and category writes sync in order in the background (`syncQueuedInBackground`).
- Debt payment wait window: 15 s → 1.5 s (stores/debtStore.ts); the test expectation updated.
- Kept awaited on purpose: cycle creation (sync order before rollover writes), setup (onboarding), explicit retry and recalculation.
- Not covered: recurring-expense, cash-flow, vault, progress, SME and literacy stores (own queues; separate change).
- Jest: budget/expense/debt suites pass after the change; tsc clean; eslint: no new hook-dependency warnings in the edited functions.

## Update: "Spending totals unavailable" (same day)
- Source: components/features/budget/BudgetOverviewCard.tsx:238 and BudgetAllocationCard.tsx:36 show it when `spentTotal` is null. `spentTotal` comes from utils/budgetLocalTotals.ts `computeLocalCycleTotals`, which returned null unless history coverage was "complete". Local writes and sync paths set coverage to "stale" (utils/budgetStorage.ts commitBudgetMutations, finalizeBudgetMutationProjection; utils/budgetSync.ts), and an offline device cannot return it to "complete".
- Change: "stale" coverage now uses the local ledger (window still covers the cycle). "partial" (scan still loading) stays hidden. Test added; budget/expense/local-totals suites: 74 suites, 551 tests pass; tsc clean.
- Not fixed: a history scan that never finishes offline leaves "partial", so totals stay hidden in that case. Needs a device check.
- Search ANR (static, sonnet subagent): ranked causes are whole-screen re-render per keystroke with a 1000-row SectionList and unmemoized rows; per-row Intl.DateTimeFormat; a history reload per debounced term. Needs a Hermes profile or ANR trace before changing anything.

## Update: device checks, offline totals and optimistic edit (same day)
- Online Budget: totals shown (Needs ₵1,193.00 / ₵1,575.70), no "unavailable" message.
- Offline after a local expense save: totals still shown (Needs ₵1,198.00 / ₵1,575.70), no "unavailable" message. Evidence: on3.png. PASS.
- Defect seen offline: header pill showed "Syncing…" and a retry countdown ("Trying again in 10…") while offline, and the card "Some updates haven't synced yet" with a toast "fetch failed". Code fix applied after this run (header pill and countdown gated on online state, app/(tabs)/budget.tsx); not verified on device.
- Optimistic edit: NOT verified on device this session (navigation to the expense list was unreliable on the emulator after relaunch). Earlier timing (2–3 s close) predates the latest change.
- Mobile data was left disabled (`svc data disable`) on the emulator; airplane mode restored to off.

## Update: offline header fix verified on device (same day)
- Offline Budget (airplane on, after relaunch): no "Syncing…" pill and no "Trying again in …" countdown. Header shows "Sync: 1" (queued count), the card "Some updates haven't synced yet" (accurate), and totals (Needs ₵1,198.00 / ₵1,575.70). Evidence: offline-budget-header-fixed.png. PASS.
- The "fetch failed" text is the dev-only LogBox console overlay (Console Error from an offline fetch), not product UI; it is absent in release builds. Not a product defect.
- Airplane mode restored to off after the check.

## Update: optimistic edit check (same day, cold-restarted emulator)
- Online edit (₵9 → ₵7): the Edit sheet closed right after Update; the write was queued (outbox update_transaction amount 7, retryCount 0). UI part: PASS.
- Server sync: NOT confirmed. No budget requests reached Kong during the session or after an app relaunch; retryCount stayed 0, so the background attempt never started. The server row still shows the previous amount. This is the sync stall documented above, still open.
- Two Update taps were needed in the first attempt (the first tap was blocked by the keyboard); recorded as a usability note.

## Update: sync stall re-examined (same day)
- The queued edit (₵9 → ₵7) did reach the server: server row amount 7, version 9; local ledger matches; outbox empty. It synced after roughly 1–2 minutes following an app relaunch, not never.
- Earlier "never attempted" readings were taken within that window, while startup history work (commitHistoryStage, replaceConfirmedWindow, ~60–150 ms holds each, about 40 queue reads) held the history lock.
- Startup flush traces showed the queue empty at the time of the trace (the item had already synced), so the trace did not capture the delayed attempt. Instrumentation removed; files restored from pre-trace copies.
- Open: sync latency of minutes is too long for an offline-first app. Options: (a) keep queue reads out of the history lock; (b) run startup hydration in smaller slices so the queue flushes first.

## Update: option (b) implemented (same day)
- utils/budgetHydrate.ts: before a history scan starts, the hydration path flushes pending budget writes (`flushBudgetQueue`, dynamic import) so writes do not queue behind the scan. Scan behaviour is unchanged.
- Checks: budget/expense/outbox/queue/hydrate suites 84 suites, 595 tests pass; tsc clean apart from known RNHostView errors.
- Device verification of the startup ordering was NOT completed: creating an offline pending write through the UI failed on the emulator this session; network restored afterwards.

## Update: pending write verification (same day)
- Created an offline expense through the UI (outbox insert_transaction ₵5). Relaunch with the network still settling: first attempt failed (fetch failed, retryCount 2); no further attempts happened in-session, including after pull-to-refresh on Budget. FAIL for in-session retry.
- Relaunch with a stable network: the pending write flushed within about 3 s (outbox empty, server row present, count 1). PASS for startup flush.
- Defect: a failed sync attempt is not retried while the app stays open, even on manual refresh. Needs a retry trigger (network-reconnect listener or timer) and a check that pull-to-refresh reaches the flush.

## Update: retry on reconnect and refresh (same day)
- Retry: the one-shot retry now backs off (10 s, 20 s, 40 s, then 60 s) and re-runs sync until the queue is clear (hooks/useBudget.ts). Retry attempts use a ref to the current sync function.
- Reconnect: when the backend becomes reachable again and writes are pending, the Budget screen runs sync (app/(tabs)/budget.tsx).
- Refresh: pull-to-refresh already calls sync.
- Device check: offline save with Budget mounted; on reconnect, the queued write synced without relaunch (outbox emptied within about 29 s, which includes the connectivity probe interval).
- Checks: budget/expense/outbox/queue/hydrate suites 84 suites, 595 tests pass; tsc clean apart from known RNHostView errors.

## Refresh with queued write (post finalize fix), 2026-12-12

- Setup: Pixel_9 emulator, 6 GB RAM, Metro via `adb reverse tcp:8081`, dev-client deep link to relaunch. Test user `abd924f5-8377-478a-a547-4e403d72f786`, cycle `83c665e5-2131-423d-b303-8d656e47f1a9`.
- Baseline: 1009 server rows in cycle (75 from an earlier online save).
- Airplane mode on, Add expense 60 / Groceries / Save: shell outbox held 1 `insert_transaction`; Offline chip shown; no "unavailable" text.
- Airplane off, pull-to-refresh on Home: server rows 1009 -> 1010 at ~11 s; outbox 1 -> 0 at ~14 s (before the fix: outbox stuck ~80-120 s).
- Verified server row amount 60, single row, no duplicate.
- Observed (not budget): "Some data may be out of date / Retry out-of-date data" banner on Home, appears from profile load; not investigated.
- Still not run: iOS, multi-device, and repeat runs to confirm timing is stable.
