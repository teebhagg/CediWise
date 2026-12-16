# home-overview A1.4 — Android budget-history recovery (2026-12-11, Pixel_9 emulator, 4 GB)

Result: PASS for the Android part of the interrupted-refresh check. The iOS items in A1.4 (stale profile notice retry, iOS dev-bundle port 8082) are not covered here and keep the gate open.

Steps:
1. Budget online: Needs ₵1,206.00 / ₵1,575.70.
2. Airplane mode on, pull-to-refresh (interrupted): Offline chip shown, last totals kept, no "unavailable" message. Evidence 01.
3. Airplane mode off, pull-to-refresh again: "Sync successful", Offline chip gone, 100 / On track score, totals kept. Evidence 02.

Not verified here: iOS retry behaviour; a mid-write refresh with queued changes.

## Queued write during refresh (2026-12-11, Android)
- Result: FAIL for in-session sync. Offline expense (₵5) queued; network restored; pull-to-refresh started a flush attempt (retryCount 1, lastAttemptAt 16:17:48). No completion for more than 2 minutes: no server row, no budget requests at Kong, outbox kept the item.
- Relaunch (app running): the write flushed within about 96 s (outbox empty, one server row). Recovery works; in-session refresh does not complete the flush.
- Likely cause (not confirmed): history-lock contention between the refresh's hydration and the outbox flush, the same stall documented earlier in NOTES.md. Needs a fix before this path can pass.

## Sync stall: root cause and fix (2026-12-11)
- Reproduced (trial 2): refresh with a queued write, the write reached the server (count +1 at ~12 s after refresh) but stayed in the outbox for about 80 s.
- Cause: finalizeBudgetMutationProjection held the history lock for about 18 s. It forced a full replay of the 1000-row state, rewrote the whole state and reset the staged history on every acknowledged write. Every other queue read and flush queued behind it.
- Fix (utils/budgetStorage.ts): replay first; if the projection is unchanged (the optimistic write already holds it), skip the rewrite and the staged-history reset. The forced rewrite still runs when something actually changed.
- Checks: budget/expense/outbox/queue/hydrate 84 suites, 595 tests pass; tsc clean apart from known RNHostView errors.
- Not yet re-verified on device: the device emulator became unresponsive after restart and navigation to Budget failed repeatedly, so the fixed refresh trial is still pending.
