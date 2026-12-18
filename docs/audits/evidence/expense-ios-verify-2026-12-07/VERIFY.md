# iOS expense Done-item audit (2026-12-07)

Scope: iOS simulator (iPhone 17 Pro), local Docker DB, read-only DB queries. Rules: handoff section 8.

## Re-run this pass
- Expenses list, qa2 (`iosuser.qa2`): Dec 2026 shows 44 expenses / ₵431.51; DB Dec 2026 = 44 / 431.51. Match.
- E7 category filter, qa2: 24 Nov ₵0.02 and 15 Nov ₵0.11; DB matches (cycle e7000000…0001). Match.
- E8 recurring add (numeric keyboard) and edit (text keyboard): action button visible. Screenshots saved.
- E9 qa3 filters: Dec+Needs+Groceries 11 / ₵138.00 = DB; search "SUM(1,2)" 1 / ₵7.00 = DB.
- `npx tsc --noEmit`: no errors.
- `npx jest`: 201 suites, 1859 tests passed.
- `supabase test db budget_edit_conflict.test.sql`: PASS, 20 tests (log says 17; file now has 20).
- `supabase test db budget_history_api.test.sql`: PASS, 191 tests.

## Not re-run this pass (evidence on disk, rechecked for existence only)
Items 1, 2, 3, 4, 6, 9, 10; E1a, E1b, E2a, E2b, E3, E4a, E4b, E4c, E6, E10a, E10c, E11b.

## Gaps against handoff section 8
- E18a–d (Passed): text notes only, no screenshot files. Section 8 requires a screenshot. Should be Partial until captured.
- Items 1 and 2: no record of a test failing before the fix. Section 8 requires it.
- E1a/E2a offline and conflict flows: evidence exists but not re-run (needs Kong stop/pause).
- Items 15–17, E15–E17: documentation and source review, not device items.

## Device re-runs, iOS, 2026-12-07 (qa2 unless noted)
- **Items 1, 2 fail-before (mutation test, scratch copy, real code untouched):** breaking the refused-delete check fails 1 test (`budget mutation receipts › sends the version with a delete and does not count a refused one as done`); breaking the conflict branch fails 1 test (`keeps a newly refused version conflict in the conflict flow`). Real code: 71/71 and 65/65 pass. iOS device runs of E1a/E1b/E2a/E2b need offline writes; delegated to Android.
- **E18a Passed → device verified:** free account, "Export CSV · Paid", tap opens "Expense CSV export — Upgrade to unlock", no share sheet. `E18a-free-export-upgrade-sheet.png`.
- **E18b verified:** trial/SME, export opens "Share expense history?" with 1268 rows; share not sent (Cancel). `E18b-trial-share-sheet-1268-rows.png`.
- **E18c verified:** expired trial (2026-12-01), Insights/Recurring/Debt locked and export opens upgrade sheet. `E18c-expired-trial-export-upgrade-sheet.png`.
- **E18d partially verified (new finding):** with the preview open, downgrading the DB and pressing Share CSV WITHOUT a foreground refresh still opened the share sheet (85 KB, 1268 rows). After HOME → relaunch (foreground), Share CSV did not share, the button changed to "Export CSV · Paid", and the preview was cleared. `E18d-downgrade-refresh-share-refused.png`. The refusal depends on the tier refreshing on foreground.
- **E11b verified:** exported CSV in app cache: 1268 rows, header "Occurred at (UTC), Bucket, Category, Note, Amount (GHS)", sum 446.47 (matches DB), no UUIDs, 4 apostrophe-escaped formula cells, 4 multi-line notes.
- **E3 verified:** note tapped mid-text and typed "XYZ": result "PA-C-E10-XYZquarterly" (inserted at the cursor, not replaced). DB matches. `E3-note-insert-at-cursor-after-update.png`. Note later restored to "PA-C-E10-quarterly".
- **E6 partially verified (new finding):** after a server-side change (version 2→3), "Use mine" on the first try showed "This expense changed elsewhere … Budget state changed while saving; reload the latest state and retry." and wrote nothing. The second "Use mine" succeeded (DB version 4, local note) and the list returned to full height (44 expenses · ₵431.51, Export at bottom). "Keep theirs" and keyboard-open variants were not run. `E6-conflict-prompt-after-server-change.png`, `E6-use-mine-second-attempt-result.png`.
- **E10a partially verified:** recurring total ₵261.02 = bi-weekly ₵120 × 26/12 (₵260.00) + ₵1.00 + ₵0.02 (DB hand calculation matches). Quarterly item has ended and is not shown. `E10a-recurring-monthly-equivalents.png`.
- **Not re-run this pass:** E10c (manual duplicate), E4a/E4b/E4c (sign-out warnings and isolation need unsynced queues), E1b, E2b. E1a and E2a are delegated to Android (offline).
- **DB restored:** qa2 subscription back to SME trial (ends 2027-01-01); test expense note restored to original text (version 5, row amount unchanged).

## X3 and X1 re-run, 2026-12-07 (iOS, qa2, row 13da74d1…)
- **X3 (Update after a server change spun forever):** reproduced once (12:48, spinner over 90 s; DB unchanged; relaunch cleared it). Log stream (`x3-log.txt`, local only) showed a cancelled `read_budget_history_rows` RPC. Cause: `keepEditConflict` awaited an unbounded server-row refresh after saving the conflict, so a stalled read kept the refused update pending. Fix: 8 s bound on that refresh (`utils/editConflicts.ts`); the conflict is already saved, and the row is restored on the next load. Test: `utils/__tests__/editConflictRefreshTimeout.test.ts` (failed before: never resolved; passes after).
- **Device after fix:** Update after a server change showed "This expense changed elsewhere" within about 7 s, no hang (`X3-fix-update-after-server-change.png`).
- **X1 on the same device run:** first "Use mine" saved on the first attempt (DB version 13 → 14), dialog closed, "Not synced yet" cleared, list full height (`X1-retry-use-mine-first-attempt-after-fix.png`). One run only: not a controlled A/B against the pre-fix build.
- **Not run:** "Keep theirs" and the keyboard-open variant of E6.
- **Restored:** test row note back to `PA-C-E10-quarterly` (version 15).
- **Checks:** `tsc --noEmit` clean; Jest 204 suites, 1866 tests pass.

## X2 fix, 2026-12-07 (iOS, qa2)
- **Cause:** Share CSV checked the in-memory tier, which only refreshes on foreground. A preview prepared while on the trial could still share after a downgrade.
- **Fix:** confirm re-reads the tier from the server (`refreshTierForDecision` in `contexts/TierContext.tsx`) and decides with `confirmExportAllowed` (`utils/expenseExportEntitlement.ts`), falling back to the cached tier only if no fresh tier can be read. Test: `utils/__tests__/expenseExportConfirm.test.ts` (missing before; passes after).
- **Device, no foreground between downgrade and confirm:** preview open on trial, DB set to free, Share CSV → "Upgrade to unlock", no share sheet (`X2-fix-share-refused-after-downgrade-no-foreground.png`).
- **Regression, trial restored:** Share CSV still opens the share sheet with 1268 rows (`X2-regression-paid-share-sheet-opens.png`); dismissed without sharing.
- **Checks:** tsc clean; Jest run after the change (see below).
- **State:** qa2 subscription left on SME trial (ends 2027-01-01).

## E6 completion, 2026-12-07 (iOS, qa2)
- **Keep theirs, keyboard closed — passes:** server version kept (`PA-C-E10-keep-theirs`, v16); local edit dropped; list full height (44 expenses · ₵431.51); Export at bottom (`E6-keep-theirs-keyboard-closed-result.png`).
- **Use mine, keyboard open — saves, list does not recover:** Update with keyboard open raised the conflict; "Use mine" saved on first attempt (v17 → v18, `PA-C-E10-keep-theirs-KB`). The list stayed clipped to one row for 15+ s while the header read 44 expenses (`E6-use-mine-keyboard-open-result.png`). This is the list-shrink-after-conflict defect Codex logged as Open; it is not fixed.
- **Result:** E6 stays Partial on the list-height criterion for the keyboard-open path. The save and conflict outcomes pass.
- **Restored:** test row note back to `PA-C-E10-quarterly` (v19).

## Shrink rerun after local Supabase restart, 2026-12-07 (iOS, qa2)
- **Backend:** `supabase stop` then `supabase start` (volumes kept, DB restored from backup). REST returned 200 in 0.05 s; DB and REST idle (`docker stats` < 1% CPU). The 504 saturation did not return.
- **App relaunch:** the app's queued write from the earlier run flushed on launch and raised "This expense changed elsewhere" (theirs `PA-C-E10-quarterly`, yours `PA-C-E10-keep-theirs-KB-S-K2`). "Keep theirs" resolved it: list back to 44 expenses.
- **Scenario run (edit sheet → Update → conflict → Use mine):** server row set to `PA-C-E10-kb-srv-3` (v25) to force the conflict. Update with the note field focused raised the conflict. Pressing "Use mine" then left the list at **"1 loaded · full month total unavailable"** with one row and a spinner in the dialog for about 10 s. The save completed (DB `PA-C-E10-keep-theirs-KB-S-K3`, v26) and the list returned to **44 expenses · ₵431.51** without any action.
- **Keyboard state:** NOT verified open. The note field had focus, but no on-screen keyboard was drawn in any screenshot, and `set_keyboard show` reported it stays hidden. So this run does not satisfy the keyboard-open condition.
- **Result:** the list-shrink symptom reproduced (transient one-row list during save) but did not persist. This is a different outcome from the earlier keyboard-open run, where the list stayed clipped.
- **Evidence:** `shrink-rerun-1-loaded-during-save.png`, `shrink-rerun-44-after-save.png`. Log stream: `/private/tmp/claude-501/s/102510574281/scratchpad/shrink-log-rerun.txt` (local only, not in repo).
- **Restored:** test row note back to `PA-C-E10-quarterly` (v27).
- **Open:** keyboard-open variant still needs a run where the on-screen keyboard is visible (hardware keyboard appears connected in this simulator session). Root cause not investigated.
- **Operational note:** the wrong bundle (`com.bomuara.app`) was launched once by mistake; CediWise is `com.cediwise.app`. Bomuara was terminated. No Bomuara UI was driven.

## Shrink rerun with on-screen keyboard during Update, 2026-12-07 (iOS, qa2)
- **Setup:** Connect Hardware Keyboard turned off by the user in the Simulator (I/O > Keyboard). Server row set to `PA-C-E10-kb-srv-4` (v28) to force a conflict. Edit sheet, note field focused, note changed to `PA-C-E10-keep-theirs-KB-S-K4`.
- **Keyboard state:** visible during Update (spinner under the sheet, keyboard up: `shrink-kb-open-update-spinner.png`). The keyboard dropped when the conflict dialog appeared, so **Use mine was pressed with the keyboard closed**. The keyboard-open condition covers the save, not the Use mine tap.
- **Conflict dialog:** "This expense changed elsewhere", theirs `PA-C-E10-kb-srv-4`, yours `PA-C-E10-keep-theirs-KB-S-K4`. Header still read "44 expenses", but the list area below the first row was clipped to one row, with black space underneath (`shrink-kb-closed-conflict-dialog-list-clipped.png`).
- **Use mine:** saved (server `PA-C-E10-keep-theirs-KB-S-K4`, v29). List returned to **44 loaded · full month total unavailable** with the full list (`shrink-kb-after-use-mine-44-loaded.png`). The search field then took focus and showed the keyboard again (not a list effect).
- **Result:** the clipped list during the conflict dialog reproduced, but it cleared after Use mine. The earlier closed-keyboard run also cleared. The keyboard-open Use mine tap was not reached because the keyboard had dropped; this run is not a clean keyboard-open Use mine test.
- **Restored:** test row note back to `PA-C-E10-quarterly` (v30).
- **Open:** a clean keyboard-open Use mine needs the field focused when the dialog shows. Root cause not investigated. No code changed.

## Shrink attempt 2: keyboard-open Use mine, 2026-12-07 (iOS, qa2) — not achieved
- **Attempt:** server set to `PA-C-E10-kb-srv-5` (v31). Edit sheet, note focused, keyboard up, text `PA-C-E10-keep-theirs-KB-S-K5`. Update pressed with keyboard up.
- **Keyboard state:** up during the Update spinner; dropped when the conflict dialog appeared. `set_keyboard show` could not restore it while the dialog was open (no focused text field). Use mine was pressed with the keyboard hidden.
- **Dialog:** list header "44 expenses" but the list was clipped to one row, black space underneath (`shrink-kb2-conflict-dialog-keyboard-hidden.png`). Same appearance as attempt 1.
- **Use mine:** saved (server `PA-C-E10-keep-theirs-KB-S-K5`, v32). List back to 44 expenses · ₵431.51 (`shrink-kb2-after-use-mine-44.png`). The search field then took focus and the keyboard came back; this is post-save focus, not the save path.
- **Result:** the clipped-list-under-dialog state reproduces with the keyboard hidden and clears after Use mine. A keyboard-open Use mine tap is still not reached: the conflict dialog removes the keyboard, and there is no field to focus behind it.
- **Restored:** test row note back to `PA-C-E10-quarterly` (v33).
- **Open:** a keyboard-open Use mine needs a conflict raised while a text field stays focused (e.g., a sync-time conflict while search is focused). Not reproduced. No code changed.

## Shrink attempt 3: sync-time conflict route, 2026-12-07 (iOS, qa2) — not achieved
- **Setup:** REST container paused (`docker pause supabase_rest_CediWise`). Edit saved with note `PA-C-E10-queued-sync-K6`: the save hung on the paused REST (no failure, no queue) and never closed the sheet. App terminated; storage check found the edit persisted (`queued-sync-K6` in `RCTAsyncLocalStorage_V1`). Server row changed to `PA-C-E10-kb-srv-6` (v34), REST unpaused, app relaunched.
- **Flush:** no conflict on Home. The conflict appeared when the Expenses screen loaded, as a sheet, before the search field could be focused. Keyboard hidden during the conflict.
- **Result:** the sync-time conflict route does not give a keyboard-open Use mine: the flush raises the sheet on screen load, not while a field is focused.
- **Use mine:** saved (server `PA-C-E10-queued-sync-K6`, v35). Test row restored to `PA-C-E10-quarterly` (v36).
- **Side note:** a paused REST makes saves hang, not queue. Queueing needs the request to fail (e.g. the app offline), which the simulator cannot do.
- **Open:** keyboard-open Use mine not reproduced by any route tried (edit-sheet conflict, sync conflict). Root cause of the clipped list under the dialog not investigated. No code changed.

## Expense list shrink fix, 2026-12-07 (iOS, qa2)
- **Cause A (visual clip under the conflict dialog):** `EditConflictDialog` returned `null` until a conflict existed, so the native `AppDialog` sheet host mounted mid-screen. Clipped the expense list to one row with empty space below. `ConfirmModal` (delete) stays mounted and did not clip. **Fix:** `components/features/expenses/EditConflictDialog.tsx` keeps `AppDialog` mounted and toggles `visible`.
- **Cause B (transient one-row list during Use mine):** `utils/expenseHistory.ts` restarted the load with `emptyState` whenever `hasPendingWrites` flipped, so rows cleared until the server reload finished ("1 loaded" on screen). **Fix:** `createExpenseHistoryLoadingState` keeps rows when only the pending-write flag changed. Test: `utils/__tests__/expenseHistoryPendingReload.test.ts` (failed before: helper not exported; passes after).
- **Device, keyboard closed, four conflict runs on the fixed build:**
  - Run 2 (Cause A fix only): dialog up with the list intact (two rows visible). During Use mine the list dropped to "1 loaded" (Cause B), then recovered to 44 when the save finished.
  - Run 3 (A and B fixed): dialog up with two rows visible ("44 loaded"); during Use mine the list stayed at 44 with three rows visible (no "1 loaded"). Save to v43.
  - Run 4: same as run 3. Evidence: `shrink-fix-use-mine-spinner-44-rows.png`.
- **Keyboard:** the on-screen keyboard was up during the Update spinner, but it drops when the conflict dialog appears, and no text field exists while the dialog is up. So Use mine with the keyboard open cannot happen through the conflict dialog. The keyboard-open variant is not run.
- **Checks:** `npx jest` 206 suites / 1872 tests pass; `npx tsc --noEmit` clean.
- **Not run:** "Keep theirs" after the fix; the keyboard-open variant; Android.
- **Restored:** test row note `PA-C-E10-quarterly` (v44).

## Second pass: conflict, keyboard, E10a, E4 (iOS, qa2, 2026-12-07 ~17:45–17:56 UTC)

Scope: iPhone 17 Pro simulator, local Docker DB only. Android-only items not attempted.

### Item 1 / E6 Keep theirs, keyboard closed — PASSED (sync-time route)
- Setup: server row set to `PA-C-E10-kb-srv-7` (v45). Edit sheet Update with the note field focused raised no dialog; the save hung on a PostgREST 504 pool timeout (`PGRST003`), and the sheet closed with the row shown "Not synced yet".
- Fix to the environment: `supabase_rest_CediWise` restarted (local only). Relaunch flushed the queued edit; the conflict appeared on Expenses load, keyboard hidden.
- Dialog: theirs `PA-C-E10-kb-srv-7`, yours `PA-C-E10-keep-theirs-K7`. Keep theirs tapped.
- Result: dialog closed, list 44 expenses · ₵431.51, Export CSV at bottom, full height. DB: server kept v45 `PA-C-E10-kb-srv-7`.
- Evidence: `F1-conflict-sync-keyboard-closed-theirs-yours.png`, `F1-keep-theirs-keyboard-closed-list-full-height.png`.
- Restored: test row to `PA-C-E10-quarterly` at v46 (amount 300).
- Caveat: this is the flush-on-load conflict route, not the in-sheet Update route used on earlier runs. It does not cover the offline edit-then-delete path (item 1).

### Item 2 / keyboard-open conflict — NOT REACHABLE
- The conflict dialog removes the keyboard, and no text field is focusable behind it.
- Routes tried this pass: edit-sheet Update with note focused (keyboard drops at dialog), and sync-time conflict on Expenses load (dialog appears before search can be focused). Earlier passes tried the same routes; see prior notes above.
- Not recorded as passed.

### E10a / item 10 — re-checked (Partial stays)
- Home recurring (est.) ₵261.02. DB active plans for qa2: `PA-C-E10-biweekly` ₵120 bi_weekly, `PA-C-E10d-upcoming-1204` ₵0.02 monthly (start 2026-12-06), `PA-E8-keyboard-check-edit` ₵1 monthly. ₵120 × 26/12 = ₵260.00, + ₵1.00 + ₵0.02 = ₵261.02. Match.
- `PA-C-E10-quarterly` is inactive (ended), not counted.
- Evidence: `F10-home-recurring-est-261-02.png`.
- Skip and due-day semantics not re-run.

### E4c sign-out with unsynced change — PARTIAL
- Kong stopped (`supabase_kong_CediWise`, local only): requests failed and writes queued. Queued expense: Groceries, Needs, ₵0.01, note none, 7 Dec, shown "Not synced yet". Evidence: `E4c-queued-expense-not-synced-after-kong-stop.png`.
- Logout showed "Unsynced data — 1 change hasn't synced yet. Signing out deletes it from this phone for good." Options: "Sign out and delete" and "Stay signed in". Evidence: `E4c-sign-out-unsynced-warning-one-change.png`.
- Chose Stay signed in (non-destructive). Queue kept.
- Kong restarted; relaunch flushed the row. DB: amount 0.01, version 1, created 2026-12-07 17:55:17 UTC (flush time).
- NOT RUN: forced sign-out with queued data and account isolation. The only sign-out path with queued data is "Sign out and delete", which deletes the test row. It needs the user's OK. A different-account sign-in (`iosfix.qa3`) also needs credentials not available in this session.

### E4a and E4b — NOT RUN
- E4a needs an unsynced SME batch draft; E4b needs an offline lesson completion. Not attempted this pass (time).

### E1a, E1b, E2a, E2b — NOT RUN on iOS (Android delegated per brief)
- Kong stop does make writes queue on iOS (E4c). These could be run on iOS with the same technique. Left as a user decision.

### Side effects left in local DB (qa2)
- The flushed ₵0.01 Groceries row is still present. December totals are now 45 expenses / ₵431.52 (was 44 / ₵431.51). Delete it or keep it as the new baseline: needs the user's OK.
- Test row restored to `PA-C-E10-quarterly` (v46).
- Kong and REST containers running again.

### Environment incidents
- PostgREST pool saturation (504 `PGRST003`, 2 requests in the window). Left `pg_stat_activity` with many `idle in transaction` PostgREST connections. Restarted `supabase_rest_CediWise`; REST returned 200 after 0.06 s.
- The earlier simulator relaunch of CediWise used bundle `com.cediwise.app` (not Bomuara).

### Cleanup (approved by user, 2026-12-07 ~17:58 UTC)
- Deleted the synced ₵0.01 Groceries test expense in the app (Delete expense? confirm, Delete). DB: qa2 December back to 44 expenses / ₵431.51. No ₵0.01 test row with a null note from the last day remains.
- Test row `PA-C-E10-quarterly` still v46, amount 300.
- E4c isolation still NOT RUN: a different-account sign-in needs the qa3 credentials (not supplied). The sign-out-and-delete branch needs a new queued test row first.

## Offline and failed-write pass: E1a, E1b, E2a, E2b (iOS, qa2, 2026-12-07 18:14–18:23 local)

Method: Kong stopped (local only) to queue writes; restarted to flush. Test rows inserted in local DB: PA-E1A-K-1207, PA-E1A-D-1207, PA-E1B-1207, PA-E2A-1207, PA-E2B-1207.

### E2a: failed Use mine, then retry — PARTIAL
- Setup: server row set to v2 after app loaded v1 (first try did not conflict: app had reloaded v2, so the edit was a clean write to v3; not used). Second setup: server v4 `PA-E2A-SRV2-1207` with app holding v3, Update raised "This expense changed elsewhere" (theirs SRV2, yours MINE2).
- Kong stopped, Use mine tapped: toast "fetch failed … Could not connect to the server". DB unchanged at v4. Pass.
- Conflict kept? NOT CONFIRMED. The dialog closed and the Expenses list went blank under the offline banner. Relaunch offline did not bring the dialog back.
- Kong restarted, relaunch: the queued Use mine flushed once. DB v5 `PA-E2A-MINE2-1207`. Retry saved once. Pass.
- Open: whether the conflict should stay visible after a failed Use mine (criterion says kept). Blank list after failure is a likely defect to check.

### E1b: offline edit then delete, no server change — PASS (DB)
- PA-E1B-1207: edit to `PA-E1B-EDIT` ("Edit saved", fetch error shown), then delete (confirm). Both queued offline.
- Kong restarted, relaunch: row absent in DB (edit and delete both applied). No conflict prompt seen on Home. Expenses screen not re-checked after flush.
- Note: the delete dialog stayed on a spinner for about 40 s before the queued delete was accepted.

### E1a: offline edit then delete, server changed — NOT RUN
- Rows PA-E1A-K-1207 and PA-E1A-D-1207 are untouched (v1). Next step: queue edit+delete offline, change server (v2), flush, then Keep (K) and Delete anyway (D).

### E2b: failed Delete anyway, then retry — NOT COMPLETED; FINDING
- Setup: server change to v2 (`PA-E2B-SRV-1207`) while the app held v1. Online delete tapped. The delete APPLIED silently: no "changed elsewhere" prompt. Row removed from the DB. The server's newer edit was deleted without a conflict. Possible data loss; needs investigation.
- Not re-run because the online delete does not produce the conflict prompt. The Delete anyway failure path needs the offline queue (E1a style).

### State after this pass
- Kong and REST running. App signed in as qa2.
- Remaining rows: PA-E1A-K-1207 (v1), PA-E1A-D-1207 (v1), PA-E2A-MINE2-1207 (v5). Test rows still need cleanup with the user's OK.
- qa2 December: check totals before the next run.

## Home flicker: Flexible left and Spent (fixed, 2026-12-07)

- Observed: after relaunch (Home at ~21.9s), Flexible left and Spent blanked to "—" for 1–2 s in several windows, then returned to ₵3,507.19 / ₵432.06. TAXES moved left while they were blank. Recorded at 20 fps (screen recording): `launch2.mp4` frames 438–477.
- Cause: `hooks/useBudgetAggregateSync.ts` re-runs its effect when `state` changes. Each run marks the cycle aggregate `stale` (`markBudgetAggregateStale`). `useBudget` only displayed totals with status `exact`/`empty`, so each stale-marking blanked the figures until the re-read finished (slow on this stack).
- Fix: `isBudgetAggregateDisplayable` (utils/budgetAggregateState.ts) keeps a stale total visible while the history revision still matches; `useBudget` uses it. Pending writes, unavailable totals and other-revision totals stay hidden.
- Test first: `utils/__tests__/budgetAggregateStaleDisplay.test.ts` (failed: export missing; passes after fix, 4 tests).
- Device after fix: relaunch recording, 30 frames sampled every 150 ms from first Home frame over 4.5 s: values stable, no "—".
- Checks: budgetAggregate and hooks suites 6/6 suites, 35/35 tests pass.
- Open: offline cold start still shows "—" for both fields (no cached totals offline); not changed.

## E2b root-cause status (not fixed)
- Online delete of a row the app held at v1 while the server was at v2 applied silently. Server `delete` does guard on `expected_version`; the request must have arrived without it (or with the stale version after a re-read). Not yet confirmed which: the receipt does not store the request payload. Next step: capture the queued delete payload from the outbox (offline queue) and check for `expected_version`.

## Launch splash: why the morph and zoom did not show (2026-12-07)

- Observed before: native splash (static wordmark image, `cediwise-splash-wordmark.png`) stayed up ~19 s; no morph, no zoom, no fade; Home at ~21.9 s.
- Causes found:
  1. The Skia launch overlay is only started after JS runs (font load, two rAFs, progress animation, and the 3.5 s hard-stop timer), so nothing can animate until the JS bundle has evaluated. Dev bundle here: 29.5 MB unminified, minified 26 MB, 6,228 modules (fetched from Metro, `.expo/.virtual-metro-entry.bundle`). Bundle evaluation alone is about 9–12 s on this simulator dev build.
  2. The app tree rendered in the same pass as the overlay, so the JS thread was busy mounting the app when the overlay should have started.
- Change: `components/launch/launchMountGate.ts` and `app/_layout.tsx`. The app tree mounts only after the overlay reports it painted (`handleLaunchVisible`, which also hides the native splash). Test first: `utils/__tests__/launchMountGate.test.ts` (failed, module missing; 3 pass after). `tsc --noEmit` exit 0.
- Device after change (recording, 20 fps): CediWise static from ~2.5 s; overlay starts ~12.6 s; morph visible 12.7–12.9 s ("CeCWise" → "CW"); overlay removed ~13.2 s; app "Loading…" then Home at ~14.5 s (was ~21.9 s).
- Still open: (a) zoom and fade never reach the screen: the overlay disappears about 0.6 s into the morph; the removal path is not yet identified (candidate: a native screen covering the overlay; not verified). (b) The bundle evaluation delay is dev-build cost; a release build must be measured before claiming the final load time.

## Early overlay removal: cause found (2026-12-07)

- Cause: the simulator had Reduce Motion ON (`com.apple.Accessibility ReduceMotionEnabled = 1`). `useReducedMotion()` returned true, so `AnimatedLaunchScreen` used the 16 ms reduced duration. The 2.15 s timeline finished in one frame, `animationDone` fired, and the 550 ms exit fade removed the overlay after the morph. The zoom never ran.
- Evidence: timestamped probe marks (temporary, removed) logged `reduced=true progress=0` at start, `progress finished` about 150 ms later, then `setDone true` about 1 s after start.
- Confirmed: with Reduce Motion OFF (`ReduceMotionEnabled = 0`), the probe logged `reduced=false`, the progress timeline ran about 3.1 s, and the recording shows the full sequence: CediWise → CW (≈15.6 s) → C zooms to fill the screen in brand green (≈16.2–16.8 s) → fade to Home (≈17.4 s).
- Reduced-motion behaviour is intended (near-instant). No code change was needed for the cause; the setting was restored to ON after the test. Probes and temporary files removed; `tsc` clean; launch tests 7/7.
- Open: real load time in a release build (dev bundle evaluation is still ~9–12 s before the overlay can start).

## Offline pass (2026-12-07 ~19:40–19:52): E1a PASS; E2b in progress

- Setup: Kong stopped (gateway unreachable, app shows offline banners). Release build still compiling (not used yet).
- E1a (edit then delete offline, server changed, reconnect):
  - PA-E1A-K-1207 and PA-E1A-D-1207 edited then deleted while offline; both queued ("Not synced yet" on the edit).
  - Server changed to v2 via DB (`PA-E1A-K-SRV`, `PA-E1A-D-SRV`) while offline.
  - Kong restarted and app relaunched: rows still present (nothing deleted before a choice). Prompt "This expense changed elsewhere … You deleted an older version of it" with Delete anyway / Keep it.
  - Keep it on K: server row kept (v2, `PA-E1A-K-SRV`). Local edit dropped.
  - Delete anyway on D: deleted once (receipt `applied`, revision 1379; row count 0).
  - Result: PASS for both branches.
- E2b (in progress): offline delete of PA-E2A-MINE2 with the server at v6 did not complete. The Delete dialog stayed open with no queued item in the outbox (outbox items []), and the server row remained. Cancelled. Root cause not yet found; the earlier online silent delete (E2b finding) is still unexplained.

## E2b and E12a (Release build, 2026-12-07 ~20:00–20:19)

- Investigation (sonnet 5.5 medium subagent, read-only): the offline delete was a silent no-op. Root cause: `resolveBudgetTransactionForMutation` did a network read for rows not in local state, which throws offline; `handleDeleteConfirm` had no error handling, and `AppDialog` swallows handler throws.
- Fix in this pass: (1) `seenRow` fallback in `utils/budgetMutationRecovery.ts` and `hooks/useBudget.ts` (delete passes the row the user acted on); (2) `app/expenses.tsx` `handleDeleteConfirm` now shows an error and keeps the sheet open on throw or sync error. Unit test: `budgetMutationRecovery.test.ts` offline case. Limitation: no failing test for the expenses-screen error path (screen-level test judged too heavy); the fix is not yet covered by a test.
- Device (Release, offline): delete queued (outbox `delete_transaction`, `expected_version: 6`, row v6). Retry counter 1 (first flush while offline).
- E2b conflict (server bumped to v7, gateway restored): server refused the stale delete (receipt `delete|conflict|1381`); row kept at v7. App Budget list shows the server row `PA-E2A-SRV4-1207`. The app-side "changed elsewhere" prompt was not confirmed on screen.
- E2b verdict: server-side conflict PASS; app-side prompt NOT VERIFIED; offline queue PASS after fix.
- Side observation: after relaunch on Home, Flexible left and Spent show "—" and Budget shows "Spending totals unavailable". This is the history-refresh state, not the earlier flicker fix; it is still open.
- E12a (offline add, reconnect without relaunch): add of ₵0.03 queued (outbox insert, 20:10:38). Not yet verified that it flushes without relaunch; not run in this pass.

## Offline data pass (2026-12-07 ~20:20–20:52)

- Changes: local cycle totals (`utils/budgetLocalTotals.ts`), connectivity = device network AND backend probe (`utils/connectivityState.ts`, `hooks/useConnectivity.ts`), Offline pill on Expenses (added), offline export from the device ledger (`utils/expenseLocalExport.ts`, `app/expenses.tsx`), export button and message unblocked when the local ledger is complete. Tests: budgetLocalTotals 5/5, connectivityState 4/4, expenseLocalExport 3/3; full jest 211 suites, 1892 tests pass; tsc clean.
- Release build (offline, cold start): Home shows Flexible left ₵3,507.21, Spent ₵432.04, Taxes ₵1,060.75 with the Offline pill. Before the fix this showed "—". Budget overview shows Unspent ₵3,507.21 offline.
- Expenses screen offline: Offline pill shown; list loads from the device ledger (46 rows).
- Export offline: the button was still dimmed in the Release build (built before the button fix). Fix applied after that build; the debug build check did not reach the Expenses export (stuck on the Add-expense sheet). NOT VERIFIED on device.
- Reconnect auto-sync: NOT VERIFIED on device in this pass. Existing app-level reconnect flush is in app/_layout.tsx; with the new connectivity signal it should trigger when the backend returns.
- Open gaps: Insights, Vault, Recurring and other data screens do not all have an offline indicator yet (only Home, Budget, Expenses, Literacy, SME show the pill). Offline Vault balance still shows "may be out of date".

## Offline export on device (2026-12-07, Kong stopped)

- Setup: debug build on iPhone 17 Pro simulator, Metro 8081. Cold start with Kong down stayed on a spinner until Kong was restarted; not investigated.
- Expenses → Export CSV (Offline pill shown, ledger complete): sheet "687 matching expenses will be shared as CSV" built from the device ledger.
- Before fix: Share CSV → "Could not share export — Couldn't connect to CediWise." Cause: `assertExpenseHistoryOwner` calls `supabase.auth.getUser()` (network) inside the share guard.
- Fix: `utils/expenseExportOwnerGuard.ts` (`createExportOwnerGuard`). Local-ledger exports check the signed-in user id on the device; server-loaded exports keep the server owner check. Test: `utils/__tests__/expenseExportOwnerGuard.test.ts` (5 tests; written failing first).
- After fix: Share CSV no longer shows the connection error; the sheet closes.
- NOT VERIFIED: that a CSV was produced and shared. No `cediwise_expenses_*.csv` appeared in the app cache, and no iOS share sheet was captured. Temporary `DBG_EXPORT` logging did not surface (RN console is not visible in simctl logs); the logging was removed.
- NOT VERIFIED: the 687 count against the server row count, and CSV contents.
- Debug-build side effect: backend-probe `console.error` raises a LogBox red screen that blocks taps until dismissed.

## Share sheet trace (2026-12-07, Kong stopped)

- Method: temporary file markers written to the app cache (`dbg_*.txt`), read via simctl; all markers and the experiment removed afterwards.
- Trace on Share CSV: confirm reached, owner check OK, `Sharing.isAvailableAsync` true, CSV written (687 rows), then `Sharing.shareAsync` called. `shareAsync` never resolved and no share sheet appeared. The CSV stayed in the cache; the `finally` cleanup never ran because the promise stayed pending.
- Experiment: adding a 1.5 s delay before `shareAsync` made the iOS share sheet appear (CSV 47 KB, "Save to Files" offered).
- Likely cause (inferred from source, not captured in logs): the confirm dialog is a native SwiftUI `BottomSheet` (`components/AppDialog.tsx`, iOS path). `expo-sharing` 57.0.26 presents `UIActivityViewController` on `currentViewController()` and resolves only in `completionWithItemsHandler` (`node_modules/expo-sharing/ios/SharingModule.swift`). Presenting while the sheet is still dismissing is dropped by UIKit, so the handler never fires.
- Side observation: after a Metro reload while Kong was down, the persisted history coverage read `stale` and Export showed "Export unavailable" until Kong was back and coverage returned to `complete`.
- NOT FIXED. Proposed: start the share only after the confirm sheet reports it dismissed, and add a timeout so a pending share cannot leave `sharingExport` stuck.

## Share sheet fix (2026-12-08, device)

- Fix: `utils/exportSharePresentation.ts` (`presentAfterSheetSettles`, `SHEET_SETTLE_MS = 800`). The iOS share path waits before `shareExpenseHistoryCsv`. Tests (written failing first): `utils/__tests__/exportSharePresentation.test.ts` (3 tests).
- Device, Kong stopped, ledger coverage `complete`: Export CSV → Share CSV → iOS share sheet appears; exported file "Records included: 687", 47 KB.
- Single successful run after the fix. One repeat attempt did not reach the share (no trace markers, no file); a debug LogBox overlay from the backend probe was on screen at the time. Not reproduced cleanly yet.
- Not implemented: the timeout from the proposal. A timeout cannot tell a dropped presentation from a share sheet the user is still reading, so it would clear the spinner while the sheet is open. Left as an open item.
- Remaining: the 800 ms wait is timing-based. It was chosen from one experiment with 1.5 s working and 0 s failing.
- Full Jest: 213 suites, 1900 tests passing. `tsc --noEmit` clean. Trace markers removed.

## Offline and conflict re-run, 2026-12-08 (iOS, qa2, row 5a63e7d9… "PA-E2A-SRV4-1207")

Method: DB changes via the local Docker DB (`budget_transactions`, `budget_mutation_receipts`), app storage read from the simulator container manifest. Kong stopped and restarted to queue and flush writes. Screenshots taken in-session (not saved to disk).

### E2a: failed Use mine, then retry (offline)
- Setup: server changed to v8 (`PA-E2A-SRV5-1207`). Edit with stale v7, note `PA-E2A-MINE6-1207`, Update online.
- Online Update: server refused (receipt `update|conflict|1382`), DB unchanged. Conflict dialog did NOT appear until the app was relaunched. Saved conflict was in app storage (`@cediwise_edit_conflicts`). Observed once; not yet reproduced.
- Kong stopped. Use mine: dialog spinner ~10 s, then closed. Local outbox held one `update_transaction`; saved conflict cleared; row shown "Not synced yet". Toast: `fetch failed: UnexpectedException: Could not…` (raw technical text, shown although the write was queued).
- Kong restarted: queued write applied once (receipt `update|applied|1383`, server v9 with the MINE6 note). Outbox empty.
- Verdict: server-side "retry saves once" PASS. Conflict-kept and plain-language error criteria NOT MET: conflict dropped on queue, raw toast. Still Partial.

### E2b: delete with changed server row
- Setup: server changed to v10 (`PA-E2A-SRV6-1207`), app holding v9.
- Online Delete: server refused (receipt `delete|conflict|1384`), row kept at v10. App prompt shown: "This expense changed elsewhere … You deleted an older version of it." with Delete anyway / Keep it. Resolves the prior "app-side prompt not verified" item. The earlier silent online delete was NOT reproduced.
- Offline "Delete anyway": queued (`delete_transaction`). Dialog closed with the raw `fetch failed: UnexpectedException` toast; saved conflict cleared (not kept).
- Kong restarted, app relaunched: queued delete applied once (receipt `delete|applied|1385`), row removed from DB (count 0).
- Verdict: server refusal PASS, app-side prompt PASS (online), offline delete applied once PASS. "Visible error, row kept, retry deletes" NOT MET as written: the conflict is not kept and the error text is raw. Still Partial.

### Defect for review (not fixed in this pass)
- Queued offline Use mine and Delete anyway show a raw `fetch failed: UnexpectedException…` toast although the write is queued. The source is not yet traced. Violates plain-language rule.
- The saved conflict is cleared when a choice is queued offline, so the user is not asked again if the queued write conflicts on flush (the queued Use mine and Delete anyway were built on the server version shown in the dialog, so a later server change would make the flush refuse again; this was not tested).
- Online refused Update did not show the conflict dialog until relaunch (observed once).
- Test row was deleted during E2b (intended); no further cleanup needed for this row.

## Defect triage, 2026-12-08 (no code change)

- **Raw "fetch failed: UnexpectedException…" text (E2a/E2b):** not an app toast. App toasts (`hooks/useAppToast.tsx`) sit at the top and map network text through `getPlainLanguageErrorDescription`. The observed bar sat at the bottom with a red "!" and a close X, which matches the dev-build LogBox notification for `console.error`. The source is `log.error("[budgetSync] flushBudgetQueue finished with failed mutations")` in `utils/budgetSync.ts` (~line 1313), using `utils/logger.ts` (`consoleTransport`). Dev-only: `consoleTransport` writes to the console in release too, but release shows no LogBox. Not verified on a release build.
- **Saved conflict cleared when a choice is queued (E2a/E2b):** intended. `utils/editConflicts.ts` / `EditConflictDialog` close the decision once the write is durable, to avoid adding it twice. Changing that would reopen the double-add risk. The E2a "conflict kept" wording covers failure, not a queued success. Needs an owner decision on the spec.
- Options: (a) accept the queued behaviour and reword the E2a/E2b criteria; (b) downgrade the expected offline flush failure from `error` to `warn` (removes the dev LogBox and changes error telemetry, needs a test first).

## Criteria reworded for queued choices, 2026-12-08 (owner decision)
- See `docs/features/expense-management/CODEX_LOG.md` 'Owner decision (2026-12-08)'. Queued-path sub-criteria E2a-queued and E2b-queued added; original wording kept.
- Open: confirm the "Saved on this phone" message on screen for an offline Use mine and Delete anyway (not captured in the 2026-12-08 run).

## "Saved on this phone" check, 2026-12-08 (iOS, qa2, row 422eadd0… "PA-E1A")
- Two runs of the same path: online Update raised the conflict (receipts `update|conflict|1378`, `1387`, `1389`); Kong stopped; Use mine.
- Run 1 (MINE9): queued (outbox `update_transaction`), saved conflict cleared, server unchanged, applied once on reconnect (`update|applied|1388`, v5).
- Run 2 (MINE11): queued, saved conflict cleared, server unchanged at v6, applied once on reconnect (`update|applied|1390`, v7, note `PA-E1A-MINE11`).
- "Saved on this phone" message: NOT observed. Screenshots during and after the spinner showed no top toast, only the dev LogBox bar at the bottom. The info toast is set after the action resolves (`components/features/expenses/EditConflictDialog.tsx`). Not conclusive; needs a screenshot taken within the toast's visible window.
- Verdict: queued path PASS on DB (single apply, no duplicate); "Saved on this phone" message UNVERIFIED.

## App-wide unhandled error handling, 2026-12-08 (no device run)
- Gap found: uncaught JS errors and unhandled promise rejections had no app-level handler. Release builds silently dropped rejections. Both error boundaries showed raw `error.message` text to users.
- Change (tests written first, failing, then passing):
  - `utils/plainErrorMessage.ts` (`toUserFacingMessage`): network text becomes the connection message, domain messages pass through, runtime, native, database and stack text becomes "Something went wrong. Please try again.", length capped at 160. Tests: `utils/__tests__/plainErrorMessage.test.ts` (9).
  - `utils/globalErrorHandlers.ts` (`installGlobalErrorHandlers`, `installAppGlobalErrorHandlers`): reports uncaught errors and unhandled rejections through `reportError`; non-fatal errors do not reach the previous handler in release; fatal errors still do; reporting failures never throw. Tests: `utils/__tests__/globalErrorHandlers.test.ts` (4).
  - Wired at module load in `app/_layout.tsx`. `RootErrorBoundary` and `FeatureErrorBoundary` show `toUserFacingMessage(error)`; the stack stays dev-only.
- Verification: `tsc --noEmit` clean; full Jest 215 suites / 1913 tests passing.
- NOT verified on device: the handlers and boundary text were not triggered on the simulator.
- Open gap (owner decision): no `Sentry.init` exists in the app, so `reportError` and `Sentry.wrap` capture nothing. Init needs a DSN from the environment and a privacy review.
- Not changed: the dev-only LogBox from `log.error` in `budgetSync` (see Defect triage).

## Conflict dialog copy, 2026-12-08 (iOS, qa2, row 422eadd0… PA-E1A)
- Copy now in `utils/editConflictCopy.ts` (tests: `utils/__tests__/editConflictCopy.test.ts`, 3). Title "Changed elsewhere"; buttons "Keep mine" / "Keep current"; delete case "Delete anyway" / "Keep it".
- Device: conflict raised (receipt `update|conflict|1391`) and the new dialog rendered: "It was updated on another device. / Current: … / Yours: …".
- Full Jest 216 suites / 1916 tests; `tsc --noEmit` clean.

## E2a-queued message verified, 2026-12-08 (iOS, qa2)
- Earlier misses were timing: the toast shows after the spinner ends and stays about 3 s. A 0.25 s screenshot burst caught it.
- Frame `E2a-queued-saved-on-this-phone.png`: top toast "Saved on this phone — Your choice will sync when the connection is available." Row shows "Not synced yet".
- Receipts: `update|applied|1392` once after reconnect; server v9 `PA-E1A-MINE12`.
- Copy updated to "Yes, use my update" / "No, keep the other change" (delete: "Yes, delete anyway" / "No, keep it"). Dialog question rendered on device.
- E2b (Delete anyway, queued) uses the same branch; its toast was not captured separately.

## E11e offline export blocked state, 2026-12-08 (iOS, qa2)
- Setup: Kong stopped; edit to note `PA-E11E-QUEUED` queued ("Not synced yet").
- Result: Export is replaced by "Reconnect and sync your changes before exporting your complete expense history." The banner reads "Showing saved history that may be incomplete while offline." Evidence: `E11e-offline-export-blocked-queued.png`. PASS (blocked and clearly marked).
- Reconnect: queued update applied once (`update|applied|1393`). Row now `PA-E11E-QUEUED` v10 (test row note left as is; no restore done).

## Offline cold start and cache sweep, 2026-12-08 (iOS, qa2, Kong stopped)
- E18e (partial): offline cold start reached Home with the Offline pill, "Profile data may be out of date" and "Updates couldn't refresh" notices, and Taxes ₵1,060.75. Flexible left and Spent show "—" (open since 2026-12-07). No paywall seen in captured frames. The bundle reload is slow in the dev build, so timing is not valid.
- E11c (not verified): an expired `cediwise_expenses_1000.csv` and a fresh file were placed in the app cache. Sweep runs only while the Expenses screen is mounted (`observeExpenseExportCacheCleanup`), and the attempt to reach it was interrupted by the Safari browser opening from a stray tap. Not re-run.
- Dev LogBox: a full-screen "Console Error: fetch failed …" from `ExceptionsManager` confirms the triage: dev-only console.error from the failed flush log.
- Full Jest 216 suites / 1916 tests and `tsc` clean after the copy change.

## E5/E6 keyboard-open conflict, 2026-12-08 (iOS, qa2, row 422eadd0… "PA-E1A")
- E11c, cache sweep: PASS. Expired `cediwise_expenses_1000.csv` removed when Expenses mounted; fresh file kept.
- Keyboard-open Update (on-screen keyboard shown, note focused): conflict raised (`update|conflict|1395`); dialog shown; list stayed at 45 expenses.
- Keyboard-open "Yes, use my update": the dialog closed and the list stayed clipped to one row with a blank area below. No write reached the server (server still `PA-E1A-SRV13` v12, no applied receipt). Saved conflict cleared and outbox empty, so the user's choice was dropped silently. This is a data-loss defect, not only the list-height issue.
- Likely cause (code, not yet confirmed): `hooks/useBudget.ts` `updateTransaction` returns `undefined` when `!userId`, and `EditConflictDialog.resolve` then treats the undefined result as "resolved" and clears the saved conflict. The clipped list matches the list-shrink path recorded on 2026-12-07.
- Not fixed in this pass. Next: reproduce with logging, add a failing test that an undefined write result does not clear the saved conflict, then fix.
- Keyboard-closed control: not re-run in this pass (passed on 2026-12-07, `F1-keep-theirs-keyboard-closed-list-full-height.png`).

## Keyboard-open "Use mine" fix, 2026-12-08 (iOS, qa2)
- Cause found in code: `updateTransaction` (`hooks/useBudget.ts`) returned `undefined` both on success and when `!userId`. `EditConflictDialog` treated `undefined` as resolved and cleared the saved conflict, so no write happened.
- Fix (test first: `utils/__tests__/editConflictWriteSaved.test.ts`, suite failed before the helper existed): `updateTransaction` now returns `{ saved: true }` on success and `{ syncError: "Sign in again to save your change." }` when there is no user. `confirmConflictWriteSaved` (`utils/editConflictResolution.ts`) refuses an empty result, and the Use mine path in `app/expenses.tsx` uses it.
- Full Jest 217 suites / 1919 tests; `tsc --noEmit` clean.
- Device: "Yes, use my update" now writes once (receipt `update|applied|1399`). "No, keep the other change" drops the conflict without a write (receipt `update|conflict|1397`), which is the intended choice.
- Found while testing (NOT fixed): the dialog's "Yours" line and the saved value showed the previous note (`PA-E5-SRV15`) instead of the typed note (`PA-E5-FIXED2`), and the applied write stored `PA-E5-SRV15`. Cause not found. Reproduction in progress: the keyboard covers the Update button after typing, so tap Update after the keyboard is dismissed.
- Test row note now `PA-E5-SRV15` v16, not the user's typed text.

## Wrong-note reproduction attempt, 2026-12-08 (iOS, qa2)
- Not reproduced. Typed note `PA-REPRO-K` with the keyboard open and Update: the queued write carried the typed note (`note=PA-REPRO-K`, `expected_version=16`) and stayed queued with `Timed out acquiring connection from connection pool` (PostgREST pool timeout). The server was at v17 at that point, so the queued write will conflict when it flushes. Not yet confirmed.
- Likely cause (code, not confirmed on device): `keepEditConflict` in `utils/editConflicts.ts` takes `queued[0]` and comments it as "newest first", but `utils/offlineOutbox.ts` appends new items at the end (oldest first). When two queued edits exist for one row, the dialog's "Yours" can show the older edit. The stored value the user saw came from that older item.
- To confirm: create two queued edits for the same row (offline), then force a conflict and read "Yours". Not run.

## Two queued edits on one row, 2026-12-08 (iOS, qa2, row 422eadd0…)
- Kong stopped. Edit 1 note `PA-Q-FIRST` queued (outbox item, expected_version 17). Edit 2 note `PA-Q-SECOND` queued (expected_version 18, lastError "An earlier change to this budget record is waiting"). Both kept in the outbox (`f330a7c5…` storage file; the manifest does not list large values, so earlier empty checks were wrong).
- Server changed to v18 (`PA-Q-SERVER`), Kong restarted. Flush produced `update|conflict|1400`. Dialog showed Current `PA-Q-SERVER`, Yours `PA-Q-SECOND`.
- Result: the displayed "Yours" was the latest edit, so the two-item case did NOT reproduce the hypothesis. The hypothesis needs the refused item to be removed from the queue and at least two other queued edits remaining (for example refused FIRST with queued SECOND and THIRD). Not tested.
- Dialog choice "No, keep the other change" applied to clean up (no write).
- Storage note: outbox and conflict values live in separate storage files; check them there, not in `manifest.json`.

## Merged out-of-date card on Home, 2026-12-08 (iOS, offline)
- Before: separate cards for profile, Savings Vault, updates (and budget), each with its own Try again.
- After: one card "Some data may be out of date — Last loaded values stay visible for profile, Savings Vault and updates." with one "Try again" that refreshes every stale source together (`utils/homeSyncNotice.ts`, `app/(tabs)/index.tsx`). One failure does not block the others.
- Tests written first: `utils/__tests__/homeSyncNotice.test.ts` (5). Jest 218 suites / 1924 tests; `tsc` clean.
- Device (Kong stopped, relaunch): merged card shown; the separate cards are gone. Evidence not saved to disk; the card was seen in the simulator.
- Budget-load error card (no data at all) is unchanged and still separate.

## E12a offline add, edit, delete, reconnect without relaunch, 2026-12-08 (iOS, qa2)
- Kong stopped. Offline: added `PA-E12A-ADD` (0.03, General), edited the test row to `PA-E12A-EDIT`, deleted the added row. All three queued (outbox).
- Reconnect: Kong restarted, app NOT relaunched. Flush applied each once: create `1402 applied`, update `1403 applied` (row v19 `PA-E12A-EDIT`), delete `1404 applied`. Added row gone from the server (count 0). Outbox empty.
- Screenshot: `E12a-offline-add-edit-delete-reconnect.png` was taken while the delete confirm was still on screen. It does NOT show the final state; the DB and outbox are the evidence.
- Finding (UX, not fixed): the delete confirm stayed open while the offline delete request waited for the network (`handleDeleteConfirm` awaits `deleteTransaction` before closing). The sheet gives no pending indicator. Cancelled the stale confirm after reconnect; no write from that tap.
- Finding (not fixed): while offline, the sheet showed "Budget sync paused because the active account changed." The session check in `utils/budgetSync.ts` (`getActiveBudgetSessionIdentity`) returns null when offline, so an offline state reads as an account change. The queue still flushed on reconnect, but the message is wrong.
- Earlier conflict receipts 1400/1401 came from the two-edit test, not from E12a.

## Fix: E12a findings, 2026-12-08 (code and Jest only; device not re-run)

- Offline "active account changed" message (fixed, test first). Root cause: `getActiveBudgetAccount` and `getActiveBudgetSessionIdentity` return null when `getSession` returns an error, and the outbox treats null as an account switch and cancels. Added `budgetSessionUnreadable()` in `utils/budgetSync.ts`. An unreadable session now returns a retryable "Budget sync is waiting for a connection before it can confirm your session." result. A different signed-in account still returns the account-changed result. Tests: `utils/__tests__/budgetSync.batch.test.ts` (2 new).
- Delete confirm stayed open (fixed, test first). `handleDeleteConfirm` now closes the confirm before awaiting the delete, via `confirmExpenseDelete` in `utils/expenseDeleteFlow.ts`. Behavior change: a failed delete now also closes the sheet; the error toast shows and the row stays in the list. Tests: `utils/__tests__/expenseDeleteFlow.test.ts` (5 new).
- Checks: `npx jest` 219 suites / 1931 tests pass; `npx tsc --noEmit` exit 0.
- Not done: device re-run of offline edit/delete. Expected result to confirm on device: no "active account changed" text while Kong is stopped; the delete sheet closes on tap.
- Not covered: `budgetSync.ts` throws of ACCOUNT_CHANGED_ERROR in the vault/rollover paths (about lines 1025-1053 and 1431-1457) still use the old wording when offline.

## Offline pull-to-refresh and E11e UI, 2026-12-08

- Pull-to-refresh while offline (Budget tab, Kong stopped): toast "You're offline. Sync can only work when internet connectivity is available. Reconnect and pull to refresh again." appeared; no sync request started. Spinner end not captured mid-animation (touch tooling ends the gesture on release).
- Online pull after Kong restart: "Syncing…" shown (no regression).
- E11e UI (Expenses, Kong stopped): Export CSV disabled; "Reconnect and refresh your expenses before exporting your complete history."; header "45 loaded · full month total unavailable"; offline banner. Screenshot `E11e-offline-export-disabled-ui.png`.
- Dev-only LogBox overlay appeared for the offline `fetch failed` log; dismissed. Not an app toast.

## Remaining iOS items, 2026-12-08 (batch 1)

- E18e offline cold start: PASS (iOS). Kong stopped, app terminated and relaunched. Home opened from cache with the Offline badge and one "Some data may be out of date" card (profile, Savings Vault, updates). Dev-only LogBox/error bar appeared for the offline fetch; not an app toast. Evidence: `E18e-offline-cold-start-home.png`. Restarting Kong then tapping Try again on Budget refreshed.
- E10c manual duplicate: PASS. Manual "Others / Wants" ₵120 with note `PA-C-E10-biweekly` (same name as the active bi-weekly plan). DB: one `manual` row (120, wants, note matches); plan `PA-C-E10-biweekly` unchanged (version 1, active, 120). Wants total rose to ₵120.00 and the plan stayed in "Recurring (est.)". Skip-occurrence: not supported (no workflow in source; product scope like E10b).
- E11d export: PASS for the export half. Share sheet said 1270 matching expenses. Exported CSV has 1270 data rows, sum 566.49; DB for the same account: 1270 rows, sum 566.49. No UUID cells. Continuous scroll through all six month sections (Jul–Dec 2026) was NOT completed: only four swipes were sampled.
- E11c expiry (simulated): PASS for the cache sweep. A file named with a timestamp 25 hours old was added to the app cache; after opening Expenses it was deleted. Files younger than 24 hours were kept. The in-process 24-hour timer was not exercised (needs a 24-hour run).

## E4c and E12d: forced sign-out, account isolation, queued drafts, 2026-12-08 (iOS, local only)

- Setup: qa2 (`iosuser.qa2`) with Kong stopped queued two drafts: `PA-E4C-A-QUEUED` (₵0.02) and `PA-E4C-B-QUEUED` (₵0.03). Kong restarted: A flushed once (DB owner qa2). B was queued at the time of the forced sign-out below.
- Forced sign-out simulated by deleting qa2's `auth.sessions` and `auth.refresh_tokens` rows in the local DB. App returned to sign-in on the next session check.
- Account B: signed in as `iosfix.qa3` with the local email code (read from the local mail inbox, not printed). Home totals match DB for qa3: spent ₵195.00, 15 rows. No `PA-E4C-*` row is owned by qa3. qa2's queued draft B did not show for qa3 (isolation PASS).
- Logout as qa3 (no queued data): confirm dialog, sign-out to welcome screen.
- Back to qa2 by local email code: queued B flushed once (DB owner qa2, ₵0.03). A and B each appear exactly once. Survival PASS.
- Not covered: the "Unsynced data" warning on a user-initiated sign-out with queued data (the only path that deletes data; not run). Forced sign-out wiped no queue.
- Stray input: one text entry ("PLACEHOLDER") was sent while the OTP screen had focus; the OTP boxes only accept digits and were empty afterward. No data written.

## Android edit sheet disappears when the keyboard opens (fixed 2026-12-08, device-checked)

- Symptom: on Android, tapping the Note field in the Edit Expense sheet made the whole sheet disappear; the list showed behind the keyboard. Closing the keyboard brought the sheet back. Reproduced on Pixel_9 (API 36) with the debug build.
- Cause: `components/BudgetTransactionModal.tsx` (Android branch) wrapped the sheet in `KeyboardAvoidingView behavior="height"` inside a React Native `Modal`, while the activity uses `windowSoftInputMode="adjustResize"`. The window already resizes for the keyboard, so the height-based avoider subtracted the keyboard height a second time and the sheet collapsed out of view. Bounds dump confirmed the modal was not in the window while the keyboard was open. Inferred mechanism; the device result is what was verified.
- Experiment: `behavior={undefined}` on the same wrapper kept the sheet and the Update button visible above the keyboard.
- Fix: removed the Android-only `KeyboardAvoidingView` wrapper, replaced with a plain `View` and a comment explaining why. iOS branch unchanged. `KeyboardAvoidingView` import removed.
- Checks: `npx jest` 220 suites / 1937 tests pass; `tsc --noEmit` exit 0. Device: after the fix the sheet stayed visible with the keyboard open and Update was reachable (screenshot taken; evidence not saved to the repo).
- Test gap: no unit test renders the Modal; the device check is the verification.
- Also added: `utils/__tests__/budgetMutationRecovery.test.ts` offline-edit case, and `updateTransaction` now passes the row the user is editing (`seenRow`) so an offline edit of a row not in the local budget ledger queues instead of failing. Root cause of the earlier "Could not save. Try again." on Android offline edit (E1b): the edit path looked the row up over the network because the list row was not in the local ledger; the PostgREST error was a non-Error object, so the modal showed the generic message.

## Android E2b: delete conflict and offline retry, 2026-12-08 (Pixel_9, local only)

- Setup: fresh row `PA-AND-E2B-2-1208` loaded in Expenses at version 1. Server row changed to version 2 (note `PA-AND-E2B-2-SRV`) via local DB.
- Online delete: PASS. "Changed elsewhere" prompt appeared ("You tried to delete an older version", current ₵12.00, Savings). Buttons: "Yes, delete anyway" / "No, keep it". Evidence screen capture only, not saved to the repo.
- Offline "Yes, delete anyway": PASS for no server write. Kong stopped, the dialog spun, closed, the row hid locally and a toast showed `fetch failed: java.net.ConnectException`. DB: row still at version 2, no new receipt for it.
- Retry after Kong restart: PASS, applied once. Receipts for this record: `delete / conflict / rev 34` (online attempt), `delete / applied / rev 35` (retry). Row gone from `budget_transactions`.
- Still open: the earlier E2b run (older row, `PA-AND-E2B-old`) applied at revision 32 with no prompt. Its receipt has `request_payload` null, so the version sent cannot be read back. Not confirmed as a silent delete.

## Android E13 partial, 2026-12-08

- Search keyboard: PASS. With the keyboard open the search field stayed visible and the list filtered to the one Groceries row for "groc".
- Not run in this pass: add/edit/recurring keyboard checks (an add-sheet tap missed), save-failure messages, "Syncing…" pill while the server is paused, Export CSV while online.

## Android E13 remaining checks, 2026-12-08 (Pixel_9, local only)

- Add-expense sheet keyboard: PASS. Amount and Note fields typed with the keyboard up; the sheet stayed visible and the Note field sat above the keyboard. Save was partly behind the keyboard edge.
- Save while server down (Kong stopped): PASS for queued save. The draft saved locally with "Not synced yet"; the Offline badge and the "Showing saved history" banner appeared.
- Save with PostgREST paused and Kong up: row shows "Sync failed" (red). The offline banner stayed. Pull-to-refresh did not flush it, and the row did not reach the DB.
- Recovery: after PostgREST restart, app force-stop and relaunch flushed the queued draft once. DB: one `savefail` row, amount 3, version 1.
- Export CSV online: PASS for the entry point. Confirm dialog said "4 matching expenses" (matches the visible list). Cancelled; the file save was not run.
- Not run: "Syncing…" pill captured mid-flush (the flush was too fast to catch), edit-sheet keyboard with a note field, recurring-expense keyboard.

## Android E13 edit and recurring keyboard, Syncing pill, 2026-12-08 (Pixel_9, local only)

- Edit-expense sheet keyboard: PASS. Amount and Note fields focused with the keyboard up; the sheet and the Update button stayed visible. Sheet closed with X without saving.
- Recurring expense keyboard: PASS. Name and Amount (numeric pad) focused; the sheet stayed open. Closed without saving.
- "Syncing…" pill: NOT CAPTURED. The `BudgetPendingSyncCard` never appeared on the Budget tab. A queued draft flushed on app relaunch before any screenshot. Only the offline/"Sync failed" row state was observed.
- Note: pressing ESC (keyevent 111) to hide the keyboard also closed the Add Expense sheet. Use the keyboard's own dismiss key, not ESC.

## Android offline Offline pill overlap fix, 2026-12-08 (device-checked)

- Symptom: the Offline pill sat over the centred "Expenses" title on Android.
- Cause: in `components/CediWiseHeader.tsx`, `NavBarContent` reserves `LEADING_WIDTH` (88 on Android) for the actions row when `centered`. The offline pill with text plus the calendar and add buttons is wider than that, so it overflowed into the title.
- Fix (`app/expenses.tsx`): the offline indicator is now a 28 px icon-only badge with `accessibilityLabel="Offline"`, and the header passes `centeredSideWidth={EXPENSES_HEADER_SIDE_WIDTH}` (128). Both sides stay equal, so the title stays centred.
- Device check: offline screenshot shows the icon to the left of the calendar button with no overlap; online header is unchanged.
- Test gap: no unit test covers header layout. Checked with `tsc --noEmit` (exit 0) and the device screenshot only.

## Android splash, measured 2026-12-08 (arm64 debug build, device)

- Native splash drawable in the built APK: `res/drawable-xxxhdpi-v4/splashscreen_logo.png` is the CediWise wordmark (1152 px). The stale CW monogram is gone from the native asset.
- Launch overlay (JS Skia wordmark, first frame after `am start -W`): green wordmark bbox is 44.1% of screen width and centred at 49.8% horizontally. This is a fade-in frame, so the edges are approximate.
- Not measured: an iOS frame in this pass. Earlier iOS target (about 45% of width, centred) is from the previous run and was not re-captured here, so "identical" is not yet confirmed.
- Not captured: the native splash before JS loads (window background frame). The first frame caught was already the JS overlay.

## iOS vs Android launch wordmark, 2026-12-08 (simulator iPhone 17 Pro, Release build)

- iOS build: the installed Release app (Dec 5) predated the launch-overlay edits (Dec 7), so it was rebuilt. First build failed at the Sentry source-map upload step (no auth token). Rebuilt with `SENTRY_DISABLE_AUTO_UPLOAD=true`; BUILD SUCCEEDED, installed, relaunched.
- iOS steady frame (frames 2–10): wordmark width 45.3% of screen, centred at 49.8%, y 1263–1355 px of 2622.
- Android (Pixel_9, arm64 debug build, first JS-overlay frame): wordmark width 44.1%, centred at 49.8%. This frame is still fading in, so the width is a lower bound.
- Result: both centred within 0.1%; widths differ by about 1 percentage point, with the Android frame not at full opacity. Not confirmed identical until an Android frame at full opacity is measured.
- Not compared: the native splash before JS loads (Android window background / iOS LaunchScreen). Neither was captured at matching time.

## E12c cold start with hung server, 2026-12-08 (iOS simulator iPhone 17 Pro, Release build, local only)

- Setup: saved sign-in (`Kofi` profile, cached Home data). Local Kong paused with `docker pause` (requests hang, not refused). App terminated, then cold-launched with `simctl launch`. Kong unpaused after capture (paused 05:25:45, unpaused 05:25:57).
- Timing (frame capture times, ±0.5 s screenshot latency): launch splash (CW monogram) from about 6.4 s; transitional frame at 7.3 s; steady Home (cached data, Offline badge, "Some data may be out of date" card, "Try again") from about 7.8 s.
- Result: PASS against the 8-second criterion, with little margin. Earlier measured cold start with the same hang was 84.7 s before the source fix, so the fix is confirmed by this run.
- Caveats: one timed run plus a longer confirmation run (the third run had the same profile). Frames are 0.5 s apart, so the figure is ±0.5 s. Not measured: Kong in the refused (not hung) mode, and whether Home stays responsive after the hang ends.
- Earlier 6.2 s capture (first attempt) still showed the splash; that is consistent with the timing above.

## E12c cold start with hung server, Android release build, 2026-12-08 (Pixel_9, local only)

- Build: `assembleRelease` arm64-only, signed with the debug keystore (local test only; not a store build). Built with `SENTRY_DISABLE_AUTO_UPLOAD=true`. BUILD SUCCESSFUL in 7m 3s. Installed over the debug build (same package and signature, data kept).
- Setup: Kong paused with `docker pause` (05:38:04), app force-stopped, cold-launched with `am start`, frames captured with timestamps, Kong unpaused (05:38:10).
- Timing (frame capture times, ±0.2 s): launcher-to-splash transition at about 0.8 s; green native splash from about 3.1 s; JS overlay fading in at about 4.0 s; steady Home (cached data, Offline badge, "Some data may be out of date" card) from about 4.2 s.
- Result: PASS against the 8-second criterion. Home at about 4.2 s.
- Observation: the Android native splash is a solid green screen before the JS overlay. The iOS launch is black. This is the `splashscreen_background` colour, not a bug in the test, but it is a visible difference between the platforms to note in the splash comparison.
- Note: this run is a release build. The earlier debug run (dev-client launcher) is not valid for E12c and is not counted.

## CORRECTION 2026-12-08: release-build results above are not valid for local-server tests

- `.env.local` sets `EXPO_PUBLIC_SUPABASE_URL` to a hosted Supabase project (`https://ihvnyefiazsksxsrauiv.supabase.co`). `.env.development.local` points to local Kong (`http://192.168.1.230:54321`).
- Both release builds (Android `assembleRelease` and iOS Release simulator) embed the hosted URL. Release builds also block cleartext HTTP, so they cannot reach local Kong at all.
- Invalidated: E12c iOS (7.8 s) and E12c Android (4.2 s) "PASS". Those runs measured cached startup with the hosted backend unreachable (app showed Offline), not a hung local server. Kong/REST pauses had no effect on release builds.
- Invalidated: the Android release offline delete run (05:53) as a local-DB flush check, the release REST-pause runs (Syncing attempts and the ~56 s startup), and the release "pendtest"/"syncpill" flush checks.
- Still valid: all debug-build (local Kong) results above, including E13 keyboard checks, E2b, and the header fix.
- Device state: the Android device had the release build installed (hosted URL) and queued test items (`syncpill`, `pendtest` delete, `savefail`) in app storage. The debug build (local URL) was reinstalled with `install -r` so the device points at local Kong again. Queued items may now flush to local Kong.
- Needs a decision: a valid release-style E12c needs a test-only build that allows cleartext to the local gateway. That changes network security config, so it was not done here.

## E12c VALID re-run with local backend, 2026-12-08 (test-only release config, approved)

- Test-only config, reverted after the run: Android generated manifest `usesCleartextTraffic="true"`; iOS generated Info.plist `NSAllowsArbitraryLoads`. Both release builds embedded the local URL (`http://192.168.1.230:54321` Android, `http://127.0.0.1:54321` iOS), verified in the bundles. Online check: no Offline badge on either.
- Android release, Kong paused, cold start: Home usable at about 10 s (loading state until about 9.5 s, Home by about 10.2 s). FAILS the 8 s criterion.
- iOS Release simulator, Kong paused, cold start: Home usable at about 13.4 s. FAILS the 8 s criterion.
- Likely cause (not yet proven): the update-policy gate waits up to `POLICY_CHECK_TIMEOUT_MS` = 8 s (`hooks/useUpdateCheck.ts`) before releasing navigation, and other bounded waits add on top. The 8 s policy bound alone equals the criterion.
- Supersedes the invalid "PASS" entries above.

## Status pass, 2026-12-08 (not a pass for E12c; partial for the rest)

- E12c: NOT complete on either platform. Valid local-backend runs: Android release about 10 s, iOS release about 13.4 s, against an 8 s criterion.
- 24-hour export cache expiry: boundary test added (`utils/__tests__/expenseHistoryExport.test.ts`): kept at 24 h minus 1 ms, swept at exactly 24 h; 13 tests pass. Finding: the code has no in-process 24-hour timer. Expired exports are swept only on Expenses screen entry and on app foreground (`observeExpenseExportCacheCleanup`), so a session that stays in the foreground never sweeps. The earlier note about an "in-process timer" did not match the code.
- iOS six-month export scroll: NOT complete. The list scrolls with touch_path (simulator swipe did not move it). Expected per-month counts for the iOS user (DB, `a7074ea3…`, all-time total 1272, ₵566.54): Jul 258, Aug 258, Sep 250, Oct 236, Nov 222, Dec 48. The month picker's "All time" did not expand the list, so these months were not visually confirmed.
- iOS sign-out "Unsynced data" warning: NOT run.
- Android offline export gap: root cause. Export offline is allowed only when the on-device ledger `historyCoverage.state === "complete"` (`app/expenses.tsx`, `prepareExport` and the button `disabled` expression). iOS coverage is complete; Android's is partial, so Export CSV stays disabled offline. Offline export of synced and unsynced rows works when coverage is complete (unsynced rows are included). The fix needs the Android history hydration to finish while online; cause of the stall not yet found.

## Android offline export gate, 2026-12-08 (debug build, Pixel_9, Kong stopped)

- Root cause of "Export disabled offline": the local ledger's history coverage was `complete` for the window 2026-09-10..2026-12-09 (checked in the device's budget state), but the offline export only checked `state === "complete"`. An all-time export then returned only window rows, with no warning. This was a silent-truncation bug, not a missing feature.
- Fix (`utils/expenseLocalExport.ts`): offline export now needs a month filter, and that month must start on or after the first fully covered month of the window. All-time, or a month that starts before the window, is refused with "Export unavailable ... Reconnect so they can load, then export."
- Tests (`utils/__tests__/expenseLocalExport.test.ts`): all-time refused; month before window refused; in-window month exported. Old test that allowed all-time offline was changed. 5 tests pass; `tsc --noEmit` exit 0.
- Device, offline: all-time export shows "Export unavailable" (expected). December 2026 filter then Export CSV offline showed "5 matching expenses ... Filters: 2026-12" and included queued rows. Save was cancelled, so the file was not written.
- Limit: all-time export offline is still not possible. Full history is only known online. Offline export covers months inside the confirmed window.
- Behaviour change also applies to iOS, since the filter is shared. Needs confirmation.
- Earlier "partial coverage" finding is resolved for this device: coverage became complete on 2026-12-08 06:06 during an online release-local run. The stall was an interrupted fill, not a code bug proven here. `budgetHydrationAttemptKey` returns null for `partial` coverage, so an interrupted fill is not resumed automatically. Not fixed in this pass.

## Export, 24 h sweep, hydration, iOS six-month check, 2026-12-08

- Offline export rule (per user): cached expenses are exported as they are, offline. All-time export online stays the full server export. Offline all-time now exports the cached rows and warns in the confirm dialog ("Offline: exported from expenses saved on this device, so older history may be missing."). This replaces the earlier refusal, which I wrote and then reversed.
- Device check (Android, Kong stopped): all-time offline export showed "5 matching expenses", with the offline warning. The earlier refused state is no longer shown.
- 24 h cache sweep: the code now runs an hourly in-process sweep while the app is in the foreground, and the timer is cleared when the subscription is removed. Tested with fake timers. Earlier "no timer" finding is resolved.
- Hydration stall: the investigation subagent (Sonnet 5.5, medium) corrected my earlier claim: nothing restarts a partial fill is refuted, because app start, foreground, reconnect and the rollover catches all call hydrate, and each hydrate first marks coverage stale. It identified a real gap: an orphaned `partial` (a stage whose generation is no longer active) got no retry key. Applied the fix: `budgetHydrationAttemptKey` now gives an orphaned partial one attempt per revision. A live fill is left alone. Tests pass (4 in attempt suite; 73 across budget sync suites). Not verified on device.
- iOS six-month check: attempt 1 (agent) was blocked because I had stopped local Kong for the Android offline test. Kong was restored; re-run is in progress (see below).

## iOS six-month count check, re-run with Kong up, 2026-12-08 (simulator, read from list header)

- Result (subagent report): Jul 258 · ₵3.09, Aug 258 · ₵3.10, Sep 250 · ₵3.03, Oct 236 · ₵2.90, Nov 222 · ₵2.84, Dec 48 · ₵551.58. All match the DB expectations.
- Caveat: July was reported as already selected after the deep link, not chosen through the month wheel. The orchestrator did not independently re-read July; the simulator was left on December at check time. Treat July as reported, not independently verified.
- Gotcha: a swipe sent right after the calendar tap was lost while the sheet was still opening; waiting for the sheet fixed it. Month wheel: one month per quick flick (about 25 points).
- Not checked: the six-month scroll of the full list (month sections in a single scroll). Counts were checked via the month filter.

## iOS sign-out "Unsynced data" warning, 2026-12-08 (simulator, local only)

- Setup: Kong stopped; one expense added offline (amount 0.07, note typed as "signoutchec" after a dropped character). Row showed "Not synced yet".
- Profile > Logout: warning sheet "Unsynced data": "1 change hasn't synced yet. Signing out deletes it from this phone for good. Connect to the internet and let it sync first." Buttons: "Sign out and delete" (red) and "Stay signed in". PASS for the warning.
- Chose "Stay signed in" (no sign-out, no data deleted). Kong restarted, app relaunched: the queued row reached the local DB once (1 row, amount 0.07, version 1, created 06:36:52 UTC). Home showed online, no Offline badge.
- Not covered: the "Sign out and delete" path itself (deliberately not run, because it deletes the queue).

## Android Syncing pill, Export CSV save, offline delete, hydration device check, 2026-12-08 (debug build)

- Syncing pill: NOT captured. With PostgREST paused, a Log Expense save stayed on a spinner. The sheet could not be closed while saving (X ignored), and no row was queued. Restoring PostgREST did not complete the save. A force-stop and relaunch did not flush it: the row never reached the DB.
- Finding (save flow): the Log Expense save has no timeout, and the sheet cannot be dismissed while the save is pending. Needs a product decision (timeout, or allow dismissal with the row kept queued).
- Export CSV save: partial. Online dialog showed "6 matching expenses". The Android folder picker: storage root and Download folder were not usable ("Can't use this folder"); Documents was selectable. Allowed CediWise access to Documents (the save step under test). The app then restarted and no CSV was found in /sdcard/Documents. Save NOT confirmed.
- Offline delete re-run: NOT run (app unstable, see below).
- Hydration device check: NOT run.
- Debug build instability: startup ANR ("failed to complete startup", bg ANR, process killed) on one launch; after a reinstall the app ran; the app returned to the dev launcher after the save.

## Android debug-build fixes and retried checks, 2026-12-08 (release build with local URL)

- Debug build: not used for these checks. Root cause of the unstable debug runs: the dev-client launcher and bundle load on a loaded emulator (qemu ~135% CPU, host load ~8) caused startup ANRs and restarts. Metro itself was healthy (bundle served in 0.4 s). A release build with the local URL was used instead.
- Save hang (root cause, from code): `replaceConfirmedWindow` awaited `readBudgetHistoryRevision` (a Supabase RPC with no timeout) while holding the history operation lock. While that call hung, every queue write waited behind the lock, so a save never reached the queue. Fix: the revision check now runs before the lock. Regression test added (`budgetHistoryCache.test.ts`, fails before the fix).
- Save hang (second cause): the save also waited on an unbounded sync attempt and on an unawaited-audit log insert. Fix: sync wait is bounded (15 s, `trySyncMutationWithin`; the write stays queued); audit log is no longer awaited on the add path. Test added (`budgetSync.batch.test.ts`).
- Syncing pill: PASS. With PostgREST paused, Budget showed "Syncing…" (pill and card). After PostgREST was restored, all three queued expenses reached the DB once each.
- Export CSV save: PASS. Saved to Documents as `cediwise_expenses_*.csv` (698 bytes at 07:32). 8 records in the file; the DB has 8 for that user. Permission: CediWise was allowed access to the Documents folder (the save step under test). The Documents folder was the only usable target; storage root and Download were not selectable.
- Offline delete re-run: PASS. Kong stopped; delete of "bounded" showed the notice "Deleted on this device / It will sync when the connection is back." and removed the row. The row still existed in the DB before reconnect (1) and was removed after (0), with one apply request in the window. Note: no delete receipt appeared in `budget_mutation_receipts` for that delete, so "applied once" rests on the single apply request, not on a receipt.
- Earlier offline delete (before the notice fix): the row was removed and a "Couldn't delete expense" toast showed the sync error, which was misleading for a queued delete. Fixed with `onQueued` (test added in `expenseDeleteFlow.test.ts`).
- Hydration fix on device: PASS for recovery. iOS Release (local URL). An orphaned partial fill was injected into the app's storage (coverage partial, stage with an inactive generation). After relaunch, coverage returned to complete at revision 1408 and the stage was cleared. Caveat: app start also clears a partial stage, so this confirms recovery, but does not isolate the orphan-key change, which is covered by its Jest test.
- Test-only settings reverted: Android generated manifest and iOS generated Info.plist no longer allow cleartext. Built test APK and app still contain it; do not ship these builds.

## X1 first "Use mine" after a server change, 2026-12-08 (iOS release, local URL)

- Setup: iOS-owned expense `signoutchec` at version 1 on device; server changed to ₵0.33 version 2. Device edit to ₵0.44 and Update.
- Result: "Changed elsewhere" prompt (Current ₵0.33, Yours ₵0.44). "Yes, use my update" applied on the first click: server row ₵0.44 version 3. Receipts: update conflict (1409) then update applied (1410). Sheet closed; list showed ₵0.44 and the day total updated.
- PASS. The earlier failed first attempt (12-07) was not reproduced after the lock and bounded-sync fixes of this session.

## E12c iOS cold start after gate change, 2026-12-08 (Release simulator, Kong paused)

- Source change: a previously confirmed update decision on this device now releases startup at once (`hooks/useUpdateCheck.ts`, `services/versionUpdatePolicy.ts` `hasCachedUpdateDecision`, `utils/updateStartup.ts`). Jest: 30 pass in the two touched suites.
- Build: Release simulator, `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, Sentry upload disabled, test-only ATS config applied for the run and reverted afterwards.
- Run: `docker pause supabase_kong_CediWise`, cold launch, frames at about 1 s intervals. Loading spinner until about 12 s; Home (Kofi, cached totals) visible at about 13–14 s.
- Result: FAIL against the 8 s criterion, the same as the earlier valid run (about 13.4 s). The policy-gate change did not move iOS cold start, so the remaining wait is elsewhere and not yet traced (candidates: the bounded profile/session reads).
- Gateway unpaused and healthy after the run.

## E12c iOS cold start after 3 s deadline, 2026-12-08 (Release simulator, Kong paused)

- Change: `app/index.tsx` `STARTUP_DEADLINE_MS` 8000 → 3000. Typecheck passes; 268 tests across services and utils pass.
- Run: same method as above. Frames at 1 s intervals (scratchpad `e12c3/`). Green launch frame at about 7 s, black at about 8 s, Home (Kofi, cached totals) at about 9 s.
- Result: about 9 s, still over the 8 s criterion by about 1 s. Down from about 13.4 s. Remaining time is mostly before the first app screen renders (about 6–7 s from launch), outside the deadline.
- ATS test config reverted afterwards; gateway unpaused and healthy.

## E12c Android cold start after 3 s deadline, 2026-12-08 (Pixel_9 release build, Kong paused)

- Build: release APK with the startup change, `EXPO_PUBLIC_SUPABASE_URL=http://192.168.1.230:54321`, Sentry upload disabled, test-only `usesCleartextTraffic` for the run and reverted afterwards.
- Run: `docker pause supabase_kong_CediWise`, `am force-stop`, cold launch via monkey, `screencap` frames (timestamps taken after each capture). Loading screen at about 6.3 s, Home at about 6.9 s from launch.
- Result: PASS against the 8 s criterion, with about 1 s margin. Previously about 10 s before the gate change and the deadline change.
- Caveat: Home showed "Here's your financial overview" and Spent ₵58.12, so the signed-in account on this emulator was not checked against iOS data.
- Gateway unpaused and healthy afterwards.
