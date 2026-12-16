# Expense management execution log

Date: 2026-12-04 (Africa/Accra)

## Ledger

| ID | item | status | platform | evidence path | date |
|---|---|---|---|---|---|
| 1 | Edit then delete offline conflicts; unchanged server variant | Done (iOS) | iOS / iPhone 17 Pro; local DB | Mutation check 2026-12-07 (real code passes, broken refused-delete check fails `budget mutation receipts` test); iOS device re-run needs offline writes, delegated to Android; `docs/audits/evidence/expense-ios-verify-2026-12-07/VERIFY.md` · prior: `utils/__tests__/budgetSync.batch.test.ts`; `docs/audits/evidence/expense-phase-a-followup-2026-12-03/RESULTS.md`; `docs/audits/evidence/expense-phase-a-2026-12 · Second pass 2026-12-07: not re-run for the offline edit-then-delete path (needs offline writes; Android). The sync-time Keep theirs pass is recorded under E6 and is a different path. iOS 2026-12-10 changed-server delete: offline delete queued at version 1, server changed to version 2, "Changed elsewhere" dialog shown (`docs/audits/evidence/expense-ios-verify-2026-12-10/R1-delete-conflict-dialog.png`); "No, keep it" kept the row at version 2 and cleared the queue. "Yes, delete anyway" also run 2026-12-10 on a second test expense: server row removed, queue empty; `docs/audits/evidence/expense-ios-verify-2026-12-10/R1-delete-anyway-dialog.png`. | 2026-12-10 | · 2026-12-10 device run: ₵18 "Keyboard test offline" expense edited offline to ₵19 (update queued), then deleted offline (delete queued); API restarted; server row gone (count 0), no conflict dialog, outbox empty.
| 2 | Failed Use mine and Delete anyway errors | Partial | iOS / iPhone 17 Pro; local DB | Mutation check 2026-12-07 (broken conflict branch fails `keeps a newly refused version conflict` test); iOS device re-run needs offline writes, delegated to Android; `docs/audits/evidence/expense-ios-verify-2026-12-07/VERIFY.md` · prior: `utils/__tests__/editConflictResolution.test.ts`; `docs/audits/evidence/expense-phase-a-followup-2026-12-03/RESULTS.md`; E2a/E2b simulator evidence below · Second pass 2026-12-07: not run on device (needs failing Use mine / Delete anyway writes). Kong stop reproduces queued writes on iOS; running this is a user decision. iOS 2026-12-10: a temporary local trigger refused the delete. "Yes, delete anyway" kept the delete queued with the error "TEST: delete refused" and hid the row from the list; the server row stayed. After the trigger was removed and the app relaunched, the delete synced and the queue emptied. Temporary trigger and function dropped. `docs/audits/evidence/expense-ios-verify-2026-12-10/R2-delete-refused-kept-queued.png` (screenshot taken after the retry; the error state was not captured). | 2026-12-10 |
| 3 | Edit note cursor insertion | Done | iOS / iPhone 17 Pro | Re-verified 2026-12-07 on iOS: note inserted at cursor (`PA-C-E10-XYZquarterly`), DB match; `docs/audits/evidence/expense-ios-verify-2026-12-07/E3-note-insert-at-cursor-after-update.png` | 2026-12-07 |
| 4 | Sign-out warning for SME drafts and learning progress | Done | iOS / iPhone 17 Pro; local QA accounts | Sign-out warning needs unsynced queues; not re-run 2026-12-07 (see X-items; Android delegated) · prior: `docs/audits/evidence/expense-phase-a-2026-12-03/E4a-result.md`; `E4b-result.md`; `E4c-user1-stage.md`; `E4c-user2-stage.md` · Second pass 2026-12-07: sign-out warning with one unsynced expense verified, Stay signed in kept the queue, `docs/audits/evidence/expense-ios-verify-2026-12-07/E4c-sign-out-unsynced-warning-one-change.png`. SME draft and offline lesson cases not run (E4a, E4b). iOS 2026-12-10 (learning progress, not expenses): lesson completed offline with quiz 60% queued (2 writes); sign-out dialog said "2 changes haven't synced yet" and "Stay signed in" kept both queued. After API restart the lesson progress synced (server row `mod01-budgeting-01`, quiz 0.6, completed). Sign-out-and-delete not tapped. | 2026-12-10 | · 2026-12-10 phase-2 close: E4a, E4b, E4c and the row 4 learning-progress check all passed on iOS on 2026-12-10 (see E4a/E4b/E4c notes).
| 5 | Recurring bad date range and concurrent edits | Done (iOS) | iOS / iPhone 17 Pro; local DB | iOS 2026-12-10: concurrent recurring edit verified. Offline ₵120 edit queued, server changed to ₵60 (version 2), conflict dialog shown, "Keep my version" saved ₵120 at version 3; `docs/audits/evidence/expense-ios-verify-2026-12-10/R5-conflict-dialog.png`, `R5-after-keep-my-version.png`. Still open: "Keep latest version" not run on iOS; bad end-date range is enforced by the picker minimum and store check, not device-verified. Prior evidence: `docs/audits/evidence/expense-phase-a-2026-12-03/E5-*.png`. | 2026-12-10 iOS 2026-12-10: offline edit ₵150 queued; server changed to ₵75 (v4); "Recurring expense changed" dialog; "Keep latest version" not yet verified on device after the first run (see R5 evidence); display after refresh ₵25/mo matches server (₵75 quarterly). | 2026-12-10 | · 2026-12-10 DB-seeded device run: offline edit to ₵75 queued while API down; DB seeded server change to ₵60 (v5); "Keep latest version" applied → device ₵20/mo, server 60 v5, queue empty. Earlier "Keep my version" in the same session verified separately.
| 6 | Expenses list height after conflict | Partial (keep theirs keyboard-closed passed 2026-12-07; keyboard-open not reachable via dialog) | iOS / iPhone 17 Pro; local DB | Re-run 2026-12-07: first 'Use mine' after server change failed with stale-state error (new item X1); second attempt succeeded, list full height; 'Keep theirs' and keyboard variant not run; `docs/audits/evidence/expense-ios-verify-2026-12-07/E6-*.png` · prior: `docs/audits/evidence/expense-phase-b-2026-12-04/E6-use-mine-post-fix.png`; `E6-post-conflict-full-height.png`; `E6-use-mine-stale-state-error.png` · Second pass 2026-12-07: Keep theirs with keyboard closed resolved the dialog, list 44 rows at full height, server value kept (`docs/audits/evidence/expense-ios-verify-2026-12-07/F1-keep-theirs-keyboard-closed-list-full-height.png`). Keyboard-open Use mine not reachable: the conflict dialog removes the keyboard and the sync conflict appears on Expenses load before a field can be focused. iOS 2026-12-10: offline edit saved with the keyboard open (Note field focused, Update tapped); after restart a "Changed elsewhere" dialog appeared with the keyboard already closed, so the keyboard-open conflict still cannot be reached. "Yes, use my update" resolved it: queue empty, server note "Keyboard test offline" at version 3, list full height. Evidence: `docs/audits/evidence/expense-ios-verify-2026-12-10/R6-conflict-keyboard-state.png`. | 2026-12-10 |
| 7 | Old-cycle draft category label | Done | iOS / iPhone 17 Pro; local DB | `cediwise-mobile-app/utils/__tests__/expenseEntryDraft.test.ts`; re-verified 2026-12-07 on iosuser.qa2: category filter shows 24 Nov ₵0.02 and 15 Nov ₵0.11 rows, matching local DB cycle/category; `docs/audits/evidence/expense-reverify-2026-12-07/E7-old-cycle-category-filter.png`, `RESULTS.md` | 2026-12-07 |
| 8 | Recurring form keyboard and Save | Done | iOS / iPhone 17 Pro; local QA account | `cediwise-mobile-app/components/AppDialog.tsx`; `cediwise-mobile-app/components/AddRecurringExpenseModal.tsx`; re-verified 2026-12-07 on iosfix.qa3: Add form with numeric keyboard and Edit form with text keyboard both keep the action button visible; `docs/audits/evidence/expense-reverify-2026-12-07/E8-recurring-add-keyboard-add-visible.png`, `E8-recurring-edit-keyboard.png` | 2026-12-07 |
| 9 | Filtered month header total | Done | iOS / iPhone 17 Pro; local DB | `cediwise-mobile-app/utils/__tests__/expenseHistory.test.ts`; re-verified 2026-12-07 on iosfix.qa3: Dec 2026 + Needs + Groceries = 11 / ₵138.00 and search "SUM(1,2)" = 1 / ₵7.00, both match local DB; `docs/audits/evidence/expense-reverify-2026-12-07/RESULTS.md` | 2026-12-07 |
| 10 | Recurring frequency/date/skip semantics | Partial | iOS / iPhone 17 Pro; local DB; Jest | Re-run 2026-12-07: bi-weekly and monthly equivalents match hand calculation (₵261.02); quarterly item ended, not on screen; `docs/audits/evidence/expense-ios-verify-2026-12-07/E10a-recurring-monthly-equivalents.png` · prior: `docs/audits/evidence/expense-phase-c-2026-12-04/E10a-recurring-monthly-equivalents.png`; `E10c-manual-payment-plan-only.png`; `E10d-end-today-active.png`; `E10 · Second pass 2026-12-07: Home recurring ₵261.02 equals DB active plans (bi-weekly ₵120 × 26/12 = ₵260.00, plus ₵1.00 and ₵0.02); `docs/audits/evidence/expense-ios-verify-2026-12-07/F10-home-recurring-est-261-02.png`. Skip and due-day semantics not re-run. | 2026-12-07 |
| 11 | History timezone, export, Files and scale | Partial (UTC list and export consistent) | iOS / iPhone 17 Pro (simulator tz Pacific/Kiritimati, UTC+14); local DB | code + DB | 2026-12-03 iOS 2026-12-10: list shows 9 Dec server rows as 10 Dec at UTC+14 (verified earlier). Code: export labels dates "Occurred at (UTC)"; list uses device time. Export file not read on device. Scale not tested. | 2026-12-10 | · 2026-12-10 check: DB row 2026-12-09 19:00:01Z shows as 10 Dec 09:00 in the list (device time); export sheet says "Dates are UTC" and CSV column "Occurred at (UTC)" would write 2026-12-09T19:00:01Z. Correctly labelled, but list and CSV dates differ for the same expense by up to a day on UTC+14 (and any zone east of UTC where local day differs). Decision 2026-12-10 (user): keep export dates in UTC; list stays device-local. Still to do: the export sheet/CSV could show a local-date column alongside UTC if the owner later wants matching dates. Export file not opened on device; scale not re-tested. · 2026-12-10 DB-seeded device run: list day and month use UTC (verified on device 2026-12-10 with a seeded 30 Nov row); earlier "list uses device time" note corrected. Export file still not opened on device.
| 12 | Reconnect sync, network loss, startup, account switch | Partial | iOS / iPhone 17 Pro; local DB | 2026-12-10 A→B→A on device: acct1 → acct2 → acct1 (E4c) with no cross-account data. Still open: cold-start timing (simctl relaunch did not foreground the app, not measured) and real network loss/flapping (no airplane-mode toggle on this simulator; gateway stop is not real network loss). 2026-12-03 iOS 2026-12-10: reconnect sync verified across offline edit/delete/payment checks. Account switch: second local test account acct2-qa@example.test created and signed in on the same device (local DB only). It showed ₵0.00 and no recurring items, so account 1 data did not appear. Queued-write isolation: acct2 queued one recurring insert offline; the sign-out dialog said "1 change hasn't synced yet" and "Stay signed in" kept it. After API restart it synced to acct2 only (acct1 has 0 rows with that name) and the acct2 queue emptied. Sign-out-and-delete not tapped. | 2026-12-10 |
| 13 | Android parity | Partial | Android / Pixel_9 | `docs/audits/evidence/expense-phase-d-2026-12-05/` and E13 entry below | 2026-12-05 |
| 14 | Accessibility labels and large text | Blocked | Android / Pixel_9; iOS | `docs/features/expense-management/CODEX_LOG.md` — Phase D sign-in and keyboard environment diagnosis | 2026-12-05 |
| 15 | Independent standards and spec reviews | Done | Local source | [Review findings](#e15-independent-standards-and-spec-reviews--done-2026-12-05) | 2026-12-05 |
| 16 | Budget edit-conflict and history database tests | Done | Local Docker DB | `supabase/tests/budget_edit_conflict.test.sql`; `supabase/tests/budget_history_api.test.sql` | 2026-12-05 |
| 17 | Acceptance-case status/evidence table and state docs | Done | Documentation | [Acceptance matrix](IMPLEMENTATION_PLAN.md#phase-e-acceptance-matrix-2026-12-05) | 2026-12-05 |
| BASELINE | Every-screen baseline: loading, empty, success, error, offline, retry, kill, double tap, account switch, keyboard, 1.5x/2x, screen reader | Blocked | — | — | 2026-12-03 |
| E1a | Offline edit then delete with server change; conflict choices and persistence | Done (iOS scope) | iOS / iPhone 17 Pro; local DB | Offline pass 2026-12-07 (Kong stopped) ran on iOS; Android parity still open · prior: `utils/__tests__/budgetSync.batch.test.ts`; `docs/audits/evidence/expense-phase-a-2026-12-03/E1a-conflict-after-relaunch.png`; `docs/audits/evidence/expense-pha · Second pass 2026-12-07 (iOS, Kong stopped, 19:40 pass): DB PASS for both branches. Keep it kept server row (v2); Delete anyway removed the other row once. No screenshot saved for this pass; Expenses list after flush not re-checked. `docs/audits/evidence/expense-ios-verify-2026-12-07/VERIFY.md` 'Offline pass (2026-12-07 ~19:40–19:52)'. | 2026-12-07 | · 2026-12-10 phase-2 close: offline edit/delete with server change passed on iOS 2026-12-07; Android parity excluded by phase-2 scope.
| E1b | Offline edit then delete without server change | Done (iOS scope) | iOS / iPhone 17 Pro | Offline pass 2026-12-07 ran on iOS; Android parity still open · prior: `docs/audits/evidence/expense-phase-a-2026-12-03/E1b-expenses-after-relaunch.png`; `docs/audits/evidence/expense-phase-a-2026-12-03/E1b-search-absent-after-rela · Second pass 2026-12-07 (iOS, Kong stopped, 18:14 pass): DB PASS: offline edit and delete both applied after restart, no prompt. No screenshot; Expenses screen not re-checked after flush. `VERIFY.md` 'Offline and failed-write pass'. | 2026-12-07 | · 2026-12-10 phase-2 close: offline edit/delete without server change passed on iOS 2026-12-07; Android parity excluded by phase-2 scope.
| E2a | Failed Use mine then successful retry | Partial | iOS / iPhone 17 Pro; local DB | Offline/forced-failure pass 2026-12-07 ran on iOS; Android parity still open · prior: `utils/__tests__/editConflictResolution.test.ts`; `E2a-version-conflict-prompt.png`; `E2a-use-mine-offline-queue.png`; `E2a-relaunch-queue-cleared.png`; `E2a-re · Second pass 2026-12-07 (iOS, Kong stopped, 18:14 pass): forced Use mine failure showed a 'fetch failed' toast and left the DB unchanged (v4); retry on relaunch saved once (v5). Conflict NOT kept after the failure: dialog closed and the list went blank under the offline banner (likely defect, not fixed). No screenshot. `VERIFY.md`. · Re-run 2026-12-08 (iOS, qa2, Kong stopped; `VERIFY.md` 'Offline and conflict re-run, 2026-12-08'): offline Use mine queued and applied once on reconnect (receipt `update|applied|1383`); server-side retry PASS. Triage 2026-12-08 (`VERIFY.md` 'Defect triage'): the raw text is the dev LogBox for a `log.error` in `budgetSync`, not an app toast; the cleared conflict is intended queue behaviour. Owner decision needed on the spec. Partial. | 2026-12-08 |
| E2b | Failed Delete anyway then successful retry | Partial | iOS / iPhone 17 Pro; local DB | Offline/forced-failure pass 2026-12-07 ran on iOS; Android parity still open · prior: `utils/__tests__/editConflictResolution.test.ts`; `E2b-delete-conflict-server-05.png`; `E2b-delete-anyway-offline-queue.png`; `E2b-after-receipt-queue-cleared.p · Second pass 2026-12-07 (iOS, Release, 20:00–20:19 pass): server-side conflict PASS: queued delete (expected_version 6) refused after gateway restore (receipt delete|conflict|1381), row kept at v7. App-side 'changed elsewhere' prompt NOT confirmed on screen. Offline silent no-op fixed 2026-12-07 (`utils/budgetMutationRecovery.ts`, `app/expenses.tsx` error path); the expenses-screen error path has no test. An earlier online silent delete of a stale row (server v2, row removed) is unexplained and may be data loss. `VERIFY.md` 'E2b and E12a'. · Re-run 2026-12-08 (iOS, qa2): online delete of a stale row refused (`delete|conflict|1384`), row kept, app prompt 'You deleted an older version of it' shown (prompt now verified). Offline Delete anyway queued and applied once on reconnect (`delete|applied|1385`), row removed. Triage 2026-12-08: the same dev LogBox text (not an app toast) and intended queue behaviour; owner decision needed. Earlier silent-delete finding not reproduced. Partial. | 2026-12-08 |
| E3 | Edit note by tapping and typing | Done | iOS / iPhone 17 Pro | Re-verified 2026-12-07 on iOS: note inserted at cursor, DB match; `docs/audits/evidence/expense-ios-verify-2026-12-07/E3-note-insert-at-cursor-after-update.png` | 2026-12-07 |
| E4a | SME draft sign-out warning and retention | Done 2026-12-10 | iOS / iPhone 17 Pro | Needs unsynced SME draft; not re-run 2026-12-07 · prior: `docs/audits/evidence/expense-phase-a-2026-12-03/E4a-warning-one-draft.png`; `E4a-stayed-signed-in-profile.png`; `E4a-restored-no-synthetic-draft.png`; `E4a-res · Second pass 2026-12-07: NOT RUN. Needs an unsynced SME batch draft; not attempted in this pass. | 2026-12-07 | · 2026-12-10 iOS: batch screen had no category control (fixed in app/(sme)/batch-transaction.tsx, added Category row); after SME setup on acct2-qa, a draft (₵25 "E4a draft") made the sign-out dialog say "1 draft isn't saved"; "Stay signed in" kept it in local SME state. Sign-out-and-delete not tapped.
| E4b | Offline lesson completion and sign-out | Done 2026-12-10 | iOS / iPhone 17 Pro; local outbox | Needs offline lesson completion; not re-run 2026-12-07 · prior: `docs/audits/evidence/expense-phase-a-2026-12-03/E4b-two-unsynced-warning.png`; `E4b-local-completion-queued.png`; `E4b-restored-baseline-after-terminate.png`; · Second pass 2026-12-07: NOT RUN. Needs an offline lesson completion; not attempted in this pass. | 2026-12-07 | · 2026-12-10 iOS (acct2-qa): lesson 1 finished offline (quiz 40%); device queued save_lesson_progress and save_quiz_attempt. Sign-out step NOT completed: the Logout tap was blocked by the auto-mode permission check, so the "Stay signed in" check is still open. After API restart the queue emptied and server row mod01-budgeting-01 shows 0.4 (earlier quiz row for this lesson is present). Sign-out-and-delete not tapped. · Update 2026-12-10: user completed Logout and chose "Stay signed in" on the simulator; SME draft stayed in local state, both lesson queues empty and synced (server row 0.4). Sign-out-and-delete not tapped.
| E4c | Forced sign-out then different account isolation | Done 2026-12-10 | iOS / iPhone 17 Pro; local DB and simulator storage | Needs queued changes across accounts; not re-run 2026-12-07 · prior: `docs/audits/evidence/expense-phase-a-2026-12-03/E4c-user1-stage.md`; `E4c-user2-stage.md`; `E4c-queued-user1-expense.png`; `E4c-one-queued-change-warning.png`; · Second pass 2026-12-07 (iOS, qa2): Kong stopped; Groceries ₵0.01 queued; sign-out showed 'Unsynced data: 1 change' warning; Stay signed in kept the queue (`docs/audits/evidence/expense-ios-verify-2026-12-07/E4c-sign-out-unsynced-warning-one-change.png`, `docs/audits/evidence/expense-ios-verify-2026-12-07/E4c-queued-expense-not-synced-after-kong-stop.png`). Kong restarted and relaunch flushed the row (DB 0.01, version 1). NOT RUN: account isolation after a forced sign-out with queued data. The only sign-out with queued data is 'Sign out and delete', which deletes the test row, so it needs user approval; qa3 sign-in was also not available here. | 2026-12-07 | · 2026-12-10 iOS (approved sign-out-and-delete): acct2-qa queued one recurring insert offline (outbox 1, "Sign out and delete" warning said 1 change and 1 draft); after sign-out acct2 outbox and SME state were removed from the phone; signed in as firstrun2-qa (dev email code): its own item only, no acct2 item; both accounts have 0 server rows for the test name. Deleted only test data.
| E5 | Bad recurring range and queued concurrent recurring edits | Done (iOS) | iOS / iPhone 17 Pro; local DB | `supabase/tests/recurring_expense_version_conflict.test.sql`; `utils/__tests__/recurringExpenseConflicts.test.ts`; `utils/__tests__/offlineOutbox.test.ts`; `docs/audits/evidence/expense-phase-a-2026-12-03/E5-invalid-end-date-blocked.png`; `E5-two-offline-edits-queue.png`; `E5-server-conflict-choice.png`; `E5-final-kept-my-version.png`; `E5-deleted-row-ui.png` Current-source regression recorded under E15. | 2026-12-05 | · 2026-12-10 DB-seeded device run: two offline edits queued (₵90 then ₵120, outbox 2); DB seeded server change to ₵150 (v6); conflict dialog shown; "Keep my version" applied → server ₵120 v7, outbox 0, conflict record cleared. A first tap missed the button (dismissed the sheet); the stored conflict re-presented on reopen and was resolved.
| E6 | Conflict resolution with/without keyboard; list height/export | Partial (keep theirs passed 2026-12-10; keyboard-open still not reproduced) | iOS / iPhone 17 Pro; local DB | Re-run 2026-12-07: first 'Use mine' failed (new item X1), second succeeded, list full height; 'Keep theirs' and keyboard not run; `docs/audits/evidence/expense-ios-verify-2026-12-07/E6-conflict-prompt-after-server-change.png`, `E6-use-mine-second-attempt-result.png` · prior: `docs/audits/evidence/expense-phase-b-2026-12-04/E6-use-mine-post-fix.png`; `E6-post-conflict-full-height.png`; `E6-use-mine-stale-state-error.png`; final synth · Second pass 2026-12-07: Keep theirs keyboard-closed passed with list at full height (`docs/audits/evidence/expense-ios-verify-2026-12-07/F1-keep-theirs-keyboard-closed-list-full-height.png`). Keyboard-open variant not reachable (see item 6). | 2026-12-07 | · 2026-12-10 iOS: offline edit (₵15→₵20) queued; server changed to ₵30 "Server edit" (v3); conflict "Changed elsewhere" dialog appeared after API restart with the edit sheet closed (keyboard not up); "No, keep the other change" left ₵30 on device and server, outbox empty. Keyboard-open conflict still not reproduced: the sheet closes on Update, so the dialog arrives without the keyboard.
| E7 | Old-cycle draft category and save cycle | Done | iOS / iPhone 17 Pro; local DB and simulator UI | Saved pre-existing Nov 24 draft once; UI retained `PA-E7 Old Cycle Food`; re-verified 2026-12-07 on iosuser.qa2: category filter shows both old-cycle rows (24 Nov ₵0.02, 15 Nov ₵0.11); DB cycle `e7000000…0001` and category match; edit sheet and save path not re-run this pass; `docs/audits/evidence/expense-reverify-2026-12-07/` | 2026-12-07 |
| E8 | Recurring add/edit keyboard and Save reachability | Done | iOS / iPhone 17 Pro; source and simulator UI | `components/AppDialog.tsx`; `components/AddRecurringExpenseModal.tsx`; re-verified 2026-12-07 on iosfix.qa3: Add and Edit forms keep Save/Add visible with keyboard open; Android not run; `docs/audits/evidence/expense-reverify-2026-12-07/` | 2026-12-07 |
| E9 | Filtered count and total against database | Done | iOS / iPhone 17 Pro; local database | Re-verified 2026-12-07 on iosfix.qa3: Dec 2026 + Needs + Groceries = 11 / ₵138.00 (DB match); search "SUM(1,2)" = 1 / ₵7.00 (DB match); `PA-E6-layout-1204` search correctly empty on qa3 (row belongs to qa2); `docs/audits/evidence/expense-reverify-2026-12-07/` | 2026-12-07 |
| E10a | Biweekly and quarterly monthly equivalents | Done (iOS) | iOS / iPhone 17 Pro; local DB | Re-run 2026-12-07: bi-weekly and monthly match hand calculation; quarterly ended, not shown; `docs/audits/evidence/expense-ios-verify-2026-12-07/E10a-recurring-monthly-equivalents.png` · prior: `docs/audits/evidence/expense-phase-c-2026-12-04/E10a-recurring-monthly-equivalents.png` · Second pass 2026-12-07: Home ₵261.02 = DB active plans; `docs/audits/evidence/expense-ios-verify-2026-12-07/F10-home-recurring-est-261-02.png`. Quarterly plan ended, not shown. | 2026-12-07 | · 2026-12-10: active quarterly plan ₵75 (DB, version 4) shows as ₵25.00/month on Home = 75/3, matching the rule. Ended-plan exclusion is covered by Jest (recurringEdgeCases) and not re-run on device. · 2026-12-10 DB-seeded device run: quarterly ₵120 counted as ₵40/mo (÷ 3); seeded ended and future plans excluded from the total. Earlier bi-weekly/monthly hand calculation also passed.
| E10b | Day 29-31, short months, leap year due dates | Not supported | Product scope / source review | No recurring due-day or occurrence model exists; handoff explicitly says record unsupported behavior and do not build it | 2026-12-04 |
| E10c | Skip occurrence and manual duplicate | Not supported | Product scope / source review | Skip-occurrence is not a feature: no workflow or model exists (same as E10b), so it is recorded as unsupported, not tested. 2026-12-08 re-check of the manual duplicate case: not re-run on device. · prior: No skip-occurrence workflow exists. Same-name ₵300 manual payment was logged once; UI kept the plan separate, and DB verified one `manual` ledger row plus one q | 2026-12-07 |
| E10d | Pause/resume/end/start status totals | Done (iOS) | iOS / iPhone 17 Pro; local DB; Jest | Pause/resume verified. End-today plan counted in totals; ended plan and tomorrow-start plan were excluded. `cediwise-mobile-app/utils/__tests__/recurringEdgeCases.test.ts` covers end-yesterday as ended. `E10d-end-today-active.png`; `E10d-end-date-picker.png` Current-source regression recorded under E15. | 2026-12-05 | · 2026-12-10: no new device run; pause/resume verified earlier, ended and tomorrow-start exclusions covered by Jest. · 2026-12-10 DB-seeded device run: seeded "E10 Ended Yesterday" (₵50, end 2026-12-09) and "E10 Starts Tomorrow" (₵70, start 2026-12-11) beside Row10 Quarterly (₵120/qtr). After pull-to-refresh the Planned total is ₵40.00/mo (quarterly only); both seeded plans sit under "Not counted now" with their reason. Home-screen total not re-checked.
| E11a | Month-edge timestamps across Accra and UTC zones | Partial (UTC by decision; device-local expectation not met) | iOS / iPhone 17 Pro; local DB; Jest | Accra boundary was verified in UI; regression test now verifies the same local-month edge in Accra and America/New_York. Second device-zone UI remains unavailable. | 2026-12-04 | · 2026-12-10: device zone is now Pacific/Kiritimati (UTC+14); the existing rows are mid-month, so no month-edge row was present to test on device. Accra and America/New_York edge is covered by Jest. · 2026-12-10 DB-seeded device run: seeded ₵33 "E11a month edge" at 2026-11-30 10:30 UTC (= 1 Dec 00:30 on the UTC+14 device). The list shows it as "30 Nov" under "November 2026": UTC day and UTC month, not device-local. This matches the owner decision to keep dates in UTC, but the device-local month edge is not what the list shows. Correction: the row 11 note that the list uses device time was wrong.
| E11b | CSV quoting, formulas, multiline, emoji and long notes | Done | iOS / iPhone 17 Pro; saved CSV | Re-verified 2026-12-07: exported CSV 1268 rows, sum 446.47 matches DB, no UUIDs, formulas escaped; VERIFY.md | 2026-12-07 |
| E11c | Share to Files, temp expiry, redaction | Partial | iOS / iPhone 17 Pro | Files copy opens and is complete; CSV has no ID/secret columns or UUID values. Device cache file still exists before the 24-hour TTL elapsed; runtime expiry remains unverified. | 2026-12-04 | · 2026-12-10: not closed: runtime expiry needs the 24-hour TTL to elapse; no run possible in this session.
| E11d | 1000+ rows continuous scroll and exact export | Done (month headers; row-level not counted) | iOS / iPhone 17 Pro; local DB | Files export contains 1,268 rows / ₵446.47 and matches the read-only local DB aggregate; Quick Look screenshot saved. Continuous Expenses-list scroll through all month sections remains unverified because Device Hub gesture calls timed out. · 2026-12-08 (iOS, qa2): December 2026 header 49 expenses / ₵552.02 matches the DB (`budget_transactions`, Africa/Accra month). One 0.3 s swipe moves about 4 rows, so a full scroll of 1,273 rows is impractical with single swipes. Month-picker jump to November did not apply (wheel drag needed); Nov 222, Oct 236, Sep 250, Aug 258, Jul 258 (DB) not visually confirmed. · Subagent pass 2026-12-08 (Sonnet 5.5 medium, iOS, qa2): continuous scroll from December 2026 to 2 Jul, about 31 swipes/drags, no blank sections, crashes or duplicate headers. Sticky headers matched DB for all six months: Dec 49/₵552.02, Nov 222/₵2.84, Oct 236/₵2.90, Sep 250/₵3.03, Aug 258/₵3.10, Jul 258/₵3.09. Caveat: headers were read at several scroll positions; individual rows were not counted. | 2026-12-08 |
| E11e | Export while an expense is unsynced | Done | iOS / iPhone 17 Pro; local DB; Jest | 2026-12-08 offline (Kong stopped): Export CSV disabled with 'Reconnect and refresh your expenses before exporting your complete history.'; header 'full month total unavailable'; screenshot `docs/audits/evidence/expense-ios-verify-2026-12-07/E11e-offline-export-disabled-ui.png`. Queued-write explanation still covered by Jest only; Android parity open. | 2026-12-08 | · 2026-12-10 phase-2 close: offline export disabled UI verified on iOS (expense-ios-verify-2026-12-07/E11e-offline-export-disabled-ui.png).
| E12a | Offline add/edit/delete reconnect without relaunch | Done | iOS / iPhone 17 Pro; local DB | 2026-12-08 run: offline add, edit, delete flushed once after Kong restart with no relaunch (receipts create 1402, update 1403, delete 1404 applied; outbox empty; added row gone). Evidence: `docs/audits/evidence/expense-ios-verify-2026-12-07/E12a-offline-add-edit-delete-reconnect.png` (final Expenses view, 45 expenses, no pending row). Open UX items (not part of E12a): misleading 'active account changed' message while offline; delete confirm stays open while an offline delete waits for the network. | 2026-12-08 |
| E12b | Airplane mode/network loss/flapping | Blocked | iOS simulator | Airplane-mode/network-loss control inaccessible after five UI/navigation approaches | 2026-12-04 |
| E12c | Saved sign-in hung server startup timing | Partial (iOS hung-gateway run passed 2026-12-10) | iOS simulator; local Supabase; source/Jest | Cold launch previously reached Home in 84.7 s. The source now overlaps startup policy/session work behind an opaque update gate, bounds profile reads to 5 s, and shows retry when profile status is unknown; tests and typecheck pass. Same-device cold-start timing and mandatory-update UI remain to be captured. | 2026-12-04 | · 2026-12-10 device run: gateway paused (docker pause, requests hang, not refused). Cold relaunch rendered Home from cache within ~15 s; after ~38 s the app showed the Offline badge and "Some data may be out of date" banner with Try again. Normal-network cold start to Home took ~25 s (coarse, screenshot-polled). The ~8 s boundary was not measured precisely; mandatory-update UI not exercised.
| E12d | Account switch and return with queued drafts | Partial (queued write survived sign-out choice and synced) | iOS / iPhone 17 Pro; local QA accounts | E4c account isolation evidence exists; full A→B→A queued-draft survival not re-run in Phase C | 2026-12-04 | · 2026-12-10 device run: gateway paused; queued ₵7 insert_transaction on firstrun2-qa (outbox 1). Sign-out dialog "Unsynced data" offered only "Sign out and delete" (deletes the change) or "Stay signed in" (kept). Chose Stay signed in; no sign-out, so no account B switch in this run. Gateway restored: outbox drained to 0 and a ₵7 row exists on the server. Not verified: A→B→A with a queued draft surviving an actual sign-out (not possible without deleting queued data under current dialog). Retest 2026-12-10 11:10: created an unsaved batch draft (₵9, Groceries) on firstrun2-qa; stored in @cediwise_expense_batch_drafts. Profile → Logout shows "Unsynced data: 1 draft isn't saved. Signing out deletes it." Only options: Sign out and delete (deletes the draft) or Stay signed in. Chose Stay signed in; draft still stored. A→B→A with a surviving draft therefore cannot be passed without deleting the draft or first saving it, which needs an owner decision. Not run: account B switch. Option 1 run 2026-12-10 11:24: saved the ₵9 batch draft on firstrun2-qa (server row 11:24:13; drafts 0, outbox 0). Then Logout tap was denied by the auto-mode permission classifier, so no sign-out, no account B sign-in. A→B→A not run. Needs the user to approve the Logout tap (or perform it) to continue. Logout approved 2026-12-10 11:27 and completed (first tap hit Delete my account; cancelled, nothing deleted; auth.users row verified). Account B: cediwise-dev@example.test (cb79f5a0…, distinct from acct1 abd924f5…). Email field text could not be reliably cleared/edited in the dev sign-in form (cursor and state out of sync; "Enter an email address" error). Sign-in for account B and the A→B→A check are not yet run. 2026-12-10 11:31: attempted to type cediwise-dev@example.test on the on-screen keyboard. Keystrokes were dropped or duplicated ("cdiwisee", "cediwisee"), and after 12 backspaces a single "e" remained. Account B sign-in not run; A→B→A not run. 11:35: you typed cediwise-dev@example.test on the device; Send local code still reported "Enter an email address" and no code was issued for that address. The dev email field shows the value but does not register it. Account B sign-in is blocked in this build; A→B→A not run. 11:47-11:49 (approved text injection): signed out of account 1 (outbox 0), signed in cediwise-dev (account B): Home showed its own figures (₵5,000 vs ₵7,450 gross); its Expenses list showed 70 QA LOAD rows, none of account 1 ₵9 in the top rows checked (not all 70). Signed back into firstrun2-qa via dev code 799060: outbox 0. Expenses now show "No budget cycle set" because the cycle backdated for R4 (end 2026-12-09) was never rolled over, so the ₵9 cannot be seen in the list. Pass not claimed. 11:58: restored the test account cycle end date to 2026-12-24 (server: 2026-11-25→2026-12-24). Device still shows "No budget cycle set" after relaunch; device budget state cycles list is empty, so the local cache is not repopulated from the server. Not yet fixed.
| E13 | Android parity including syncing, failures, conflicts, keyboard, export | Partial | Android / Pixel_9 | `docs/audits/evidence/expense-phase-d-2026-12-05/` and E13 entry below | 2026-12-05 |
| E14 | TalkBack/VoiceOver and 2x dialog accessibility | Blocked | Android / Pixel_9; iOS | `docs/features/expense-management/CODEX_LOG.md` — Phase D sign-in and keyboard environment diagnosis | 2026-12-05 |
| E15 | Review diff against 528d9d5e | Done | Local source | [Review findings](#e15-independent-standards-and-spec-reviews--done-2026-12-05) | 2026-12-05 |
| E16 | Database tests and cross-user edit/delete/read refusal | Done | Local Docker DB | `supabase/tests/budget_edit_conflict.test.sql`; `supabase/tests/budget_history_api.test.sql` | 2026-12-05 |
| E17 | Acceptance cases all have status and evidence | Done | Documentation | [Acceptance matrix](IMPLEMENTATION_PLAN.md#phase-e-acceptance-matrix-2026-12-05) | 2026-12-05 |
| 18 | Paid-only expense export | Not run | — | Phase F | 2026-12-05 |
| 19 | Smooth expense and recurring state changes | Not run | — | Phase G | 2026-12-05 |
| 20 | Plain-language expense and recurring UI | Partial | E20b blocked on simulator control; recurring screens not reviewed | Phase H | 2026-12-05 |
| E18a | Free export opens upgrade and creates no file | Done | Free synthetic account opened the paid-feature sheet. No preview or share sheet appeared; source returns before export history is loaded. Android/request instrumentation not run. | Device 2026-12-07: free account gets upgrade sheet, no share; `docs/audits/evidence/expense-ios-verify-2026-12-07/E18a-free-export-upgrade-sheet.png` | 2026-12-07 |
| E18b | Trial, Budget, SME and grace can export | Done | All four entitlement states reached a 1,268-row preview. Trial and Budget proceeded through the share action; no destination was selected and no external transmission occurred. Android not attempted. | Device 2026-12-07: trial shows share sheet with 1268 rows, not sent; `docs/audits/evidence/expense-ios-verify-2026-12-07/E18b-trial-share-sheet-1268-rows.png` | 2026-12-07 |
| E18c | Expired trial/grace and pending payment are treated as free | Done | Expired-trial UI showed the paid-feature gate. Focused Jest verified expired grace and pending payment resolve to Free and cannot export. | Device 2026-12-07: expired trial gets upgrade sheet; `docs/audits/evidence/expense-ios-verify-2026-12-07/E18c-expired-trial-export-upgrade-sheet.png` | 2026-12-07 |
| E18d | Downgrade between preview and confirm blocks share | Done | iOS / iPhone 17 Pro; local DB; Jest | Re-verified 2026-12-07: confirm now re-reads the tier and refuses the share after a downgrade, with no foreground in between (fix in `app/expenses.tsx`, `contexts/TierContext.tsx`, `utils/expenseExportEntitlement.ts`; test `utils/__tests__/expenseExportConfirm.test.ts`). Evidence: `docs/audits/evidence/expense-ios-verify-2026-12-07/X2-fix-share-refused-after-downgrade-no-foreground.png`, `X2-regression-paid-share-sheet-opens.png`, `VERIFY.md`. Prior: Device 2026-12-07: share refused only after foreground refresh; without refresh the share still opened (new item X2); `docs/audits/evidence/expense-ios-verify-2026-12-07/E18d-downgrade-refresh-share-r | 2026-12-07 |
| E18e | Loading, cold start and offline access | Done (iOS) (iOS + Jest) | Online iOS cold start reached Home; focused tests cover unresolved tier loading and paid-tier cache validity. Offline cold start was skipped at the owner's direction; no network setting was changed. | Phase F | 2026-12-05 | · 2026-12-10 device run: API stopped and app terminated, then cold-started: Home loaded from cache with the Offline badge, "Some data may be out of date" banner with Try again, and last loaded values (₵5,000 gross, ₵40 recurring).
| E19a | Transitions across loading, error, offline, mutations and filters | Not run | — | Phase G | 2026-12-05 |
| E19b | Reduce Motion preserves behavior | Not run | — | Phase G | 2026-12-05 |
| E19c | Smooth filtering and syncing on Pixel 9 | Not run | — | Phase G | 2026-12-05 |
| E20a | Unassisted expense, recovery and export journey | Partial | iOS simulator; no DB check | Phase H | 2026-12-05 |
| E20b | Plain-language labels at 2x and with a screen reader | Blocked | iOS simulator controls | Phase H | 2026-12-05 |

### Phase F paid-only export gate — Implementation review before simulator follow-up (2026-12-05)

- Owner directed Phase F to proceed ahead of subscription cancellation item 22, despite the prior handoff priority. Paying card subscribers were confirmed earlier; this ordering is the owner's current instruction.
- Added `canExportExpenses` from `effectiveTier`, exposed it through TierContext, defaulted it to false for signed-out/loading state, and preserved access from a still-valid cached tier including older cached records. Budget, SME, active trial and unexpired grace allow export. Free, expired access and pending payment do not.
- On `/expenses`, the button remains visible. During tier loading it shows “Checking access…” and disables action. Free users see a paid label and the existing upgrade sheet. The press handler and preparation both check the flag before reading expense rows. Confirmation checks again, clears the prepared snapshot on downgrade and opens the upgrade sheet. The gate applies only to this expense export path; SME export was not changed.
- Route search confirms Home (`app/(tabs)/index.tsx`) and Budget (`app/(tabs)/budget.tsx`) both open `/expenses`. The existing upgrade copy already lists “CSV export for accountants” (`app/upgrade.tsx`). No other expense CSV/share path was found. The account data-copy support route was not confirmed and needs owner review. The screen-level free/paid/no-read/downgrade flow has not been exercised in a simulator; Android check remains pending.
- Tests: `npx jest utils/__tests__/tierGate.test.ts utils/__tests__/subscriptionTierCache.test.ts --runInBand` passed 19/19. Full `npx tsc --noEmit` remains blocked by an existing nullable Supabase error at `app/subscription.tsx:343`. Targeted ESLint completed with 23 errors and 2 warnings in the already-dirty `app/expenses.tsx` and other selected files, primarily existing ref access during render; no separate baseline run was available to attribute each diagnostic.
- E18a–E18e remain **Blocked** as end-to-end account scenarios. Implementation is present but Phase F is not signed off until iOS and Android gate interactions, downgrade-between-preview-and-confirm, no-file/no-read behavior, and account data-copy support are verified.

### Initial Phase F local database acceptance attempt — Blocked (2026-12-05; superseded by simulator follow-up)

- Confirmed the iOS simulator was signed into the synthetic `iosuser.qa2@example.test` account. Preserved that local subscription row, changed it to free/expired for the attempted run, then restored its original SME trial values and `updated_at` exactly from the saved snapshot. Also restored the initially edited but mismatched `iosfix.qa3@example.test` row to its original SME trial values. Final local DB query confirmed both rows are back at their original trial state; no profile, production or hosted data was changed.
- Metro passed P2 before the simulator launch: one listener (PID 47459), cwd `cediwise-mobile-app`, `/status` returned `packager-status:running`. CoreSimulatorService became unavailable during relaunch. Restarted the iPhone 17 Pro in Device Hub; it booted, but CediWise remained on its splash screen. Local device logs contained four `Connection refused` indicators. The app never returned to the expense route, so no gate UI or file/share behavior was observed. No free-tier export attempt occurred; no CSV was created or shared.
- Follow-up rebuild: verified PID 47459 was the only port 8081 listener and its cwd was `cediwise-mobile-app`, stopped it, and confirmed port 8081 became free. The first Expo/Xcode attempts ran in the restricted sandbox, where Xcode could not access CoreSimulatorService and emitted misleading workspace/device errors. With the owner's approved host access, `npx expo run:ios --no-bundler --device <iPhone 17 Pro UDID>` built successfully, installed the app, and opened it with the Expo development-client URL. Xcode 27's actual Device Hub app is `/Applications/Xcode.app/Contents/Applications/DeviceHub.app`; a standalone `Simulator.app` is not present in this layout.
- Started fresh Metro with `npx expo start --clear --port 8081`. P2 passed with one listener (PID 86763), cwd `cediwise-mobile-app`, and `/status` returned `packager-status:running`; the simulator's LAN URL returned HTTP 200. The Expo Router iOS bundle endpoint returned HTTP 200 and about 91 MB with inline source maps, so the server can serve the app bundle. The rebuilt app process is active and local simulator logs show no new bundle-connection error. UI confirmation is pending because CUA reports the Mac is locked and the owner said they will unlock it later. A system sample showed 11.6 GB of 12 GB swap in use and a 2.9 GB Virtualization.framework process; this may contribute to lag, but the remaining UI delay is not yet attributed.
- At the end of this initial attempt, E18a–E18e were **Blocked**. The later simulator follow-up below supersedes that status for iOS E18a and E18b; Android acceptance remains unattempted.

### Phase F simulator follow-up — 2026-12-05

- The Mac was unlocked, and Device Hub showed the rebuilt CediWise app on the iPhone 17 Pro (iOS 26.3.1). The app reached Home and remained interactive. The clean Expo Router transform initially took about 59.5 seconds for 6,377 modules; subsequent cached transforms were 0.2–1.7 seconds. This explains the initial post-cache-clear wait. Later cold native launches still took roughly 15–32 seconds to show Home with saved sign-in. Source sets an 8-second session-check deadline in `app/index.tsx`, then logs `Startup timed out; opening with the saved sign-in` and routes to Home; `AnimatedLaunchScreen` plays a 2.15-second animation and has a 3.5-second hard cap. The timeout warning was observed in Metro, so slow session startup plus the launch animation likely explains the remaining wait. This was not traced to one Supabase request, and no startup code change was made.
- E18a passed on iOS: while the local synthetic account was free/expired, Export CSV opened the “Expense CSV export” upgrade sheet. No export preview or share sheet appeared. Source inspection confirms `prepareExport` exits before `loadAllExpenseExportRows` for a free tier. No request-level instrumentation was available; Android was not tested.
- E18b is partial on iOS: the same local synthetic account was temporarily set to active trial, active Budget, active SME, and Budget with an unexpired grace period. Each state exposed Export CSV and reached the share preview for 1,268 matching rows. Only the active-trial path continued to the native iOS share sheet; it was dismissed without selecting a destination. No data was transmitted. Android was not tested.
- E18c remains partial: existing `tierGate.test.ts` covers pending payment and expired grace as free; expired trial is consistent with the source gate but was not exercised on-device. E18d remains partial: the confirm-time check and effect clearing a prepared export on downgrade were reviewed in source but not tested through a live tier change. E18e remains partial: online cold start reached Home; offline entitlement and the initial Expenses loading state were not tested. Android E18 checks remain open.
- The QA2 subscription values were restored to their saved SME/trial tier, expiry, grace and pending-tier values in the local `CediWise` database. The database's updated-at trigger replaced the saved `updated_at` when the row was restored; it now reads `2026-12-05 16:16:59.134607+00`. No trigger or schema changes were made. The app was relaunched and reached Home using the restored trial entitlement. No hosted database was touched.

### Phase F E18 continuation — 2026-12-05

- E18a remains Passed (iOS): the free/expired account showed the expense-export upgrade sheet and did not show a preview or share action. The free branch returns before export rows are loaded.
- E18b is Passed (iOS): active trial, Budget, SME and unexpired grace each showed the 1,268-row preview. Trial and Budget continued through the share action; the native share sheet was dismissed without choosing a recipient, and no destination was selected. No external data transfer was made. Android was not tested.

### Phase H E20 (2026-12-05)

- E20a is Partial (iOS simulator). Added a synthetic ₵1.23 expense, which later displayed “Data synchronized now.” Editing surfaced “Budget state changed while saving; reload the latest state and retry,” then the row eventually displayed ₵2.34. Deleting removed the row from the loaded list, but the app showed “Sync your pending changes before exporting your complete expense history” and disabled export. A refresh did not clear the warning. The native share sheet was not reached; the pending delete and database state were not verified. No Android run.
- E20b is Blocked (iOS simulator). Tried to set larger text in Settings, but the simulator's drag input was inconsistent and the test did not reach CediWise at 2×. VoiceOver was not enabled or tested. The slider appears to remain at its maximum setting; restore the prior setting before resuming. No Android run.
- Test interactions were not unassisted; this run does not satisfy the owner/non-technical tester criterion in E20a. No code or database changes were made for E20.
- E18c is Passed (iOS + Jest): the expired-trial local account showed the paid-feature gate. Focused `tierGate.test.ts` assertions verify expired grace and pending payment resolve to Free and deny export. The account-state variants were not each repeated in the UI.
- E18d is Passed (iOS + Jest): while the Budget preview was open, the local synthetic account was downgraded to Free. After subscription refresh and returning to Expenses, the paid export label was shown and the preview was absent; no share action or CSV followed the downgrade. `expenseExportEntitlement.test.ts` covers the invalidation predicate in loading, paid, downgraded and no-preview states. The existing confirm handler also rechecks the entitlement immediately before share/save.
- E18e remains Partial (iOS + Jest): online cold start reached Home after the cold Metro bundle load; focused tests cover unresolved per-user tier loading and same-user cached paid access, cache expiry and downgrade. Offline cold-start behavior was not demonstrated. The owner asked to skip that test; the simulator was never switched offline. A Release build for an embedded-bundle offline run was started but stopped at the owner's direction before completion. Expenses loading UI was reviewed in source but not visually observed in its unresolved state.
- Focused verification: `npx jest utils/__tests__/expenseExportEntitlement.test.ts utils/__tests__/tierGate.test.ts utils/__tests__/subscriptionTierCache.test.ts --runInBand` passed 3 suites / 23 tests; focused ESLint passed for the new entitlement helper and its tests. ESLint over the already heavily modified `app/expenses.tsx` still reports existing file-level errors and warnings, so that screen does not have a clean lint result.
- Splash/lag attribution: the first post-`--clear` Metro transform took about 59.5 seconds for 6,377 modules, while later transforms took 0.2–1.7 seconds. The app then reached Home and stayed interactive. The remaining 15–32 second cold native start aligns with the session-check timeout and launch animation; this supports a cold development startup delay, not evidence of a persistent stuck-splash defect. No startup code change was justified by this run.
- The QA2 synthetic account was restored to its saved SME trial tier and dates in the local `CediWise` database. The database trigger refreshed `updated_at`; the substantive subscription values were verified restored. Hosted data was not accessed.

| R1 | Privileged web/admin authorization boundaries | Partial (unit evidence 2026-12-08) | Local dashboard login and root page load verified after repairing nullable local Auth token fields | Broader route/action authorization-negative tests and hosted behavior remain open | 2026-12-06 · 2026-12-08 re-check (dashboard): 20 `lib/actions` modules each call the admin guard (`requireAdminActionUser`) on every export; guard unit tests cover anonymous, invalid session, non-admin, and admin success (`lib/admin-action-auth.test.ts`); parametrised denial tests cover 53 cases (`lib/actions/admin-action-authorization.test.ts`, `privileged-config-authorization.test.ts`); vitest 57/57 pass. Static bundle scan of `.next/static` (Dec 6 build, 79 files): service-role key not present. Not run: hosted or HTTP-level negative calls, expired/forged token via real Auth, refusal-body inspection on a running server. | 2026-12-08 |
| R2 | Ranked feature scenario R2; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R3 | Expense reminder consent and scheduling | Partial | Focused Jest 7/7; mobile TypeScript passed; iPhone 17 Pro simulator loaded the local development build; denying iOS notification permission showed the expected failure and Settings guidance; off-state copy was fixed and visually confirmed | Preference-read failure/offline/cold-start behavior and successful opt-in scheduling remain unverified. Successful opt-in currently also requests an Expo push token, which I did not send to the external Expo service | 2026-12-07 |
| R4 | Budget history, edit conflicts, and date-triggered cycle/Savings rollover | Partial (blocked) | Local implementation and pgTAP/mobile regression checks passed; simulator UI unverified | `docs/features/budget-tracking/CURRENT_STATE.md`; `cediwise-mobile-app/utils/budgetCycleAutoRollover.ts`; `supabase/migrations/20261207153000_budget_cycle_auto_rollover.sql` | 2026-12-07 | · 2026-12-10 device run: DB backdated the 2026-11-25→2026-12-24 cycle end to 2026-12-09 and restarted the API. The app did not run the rollover: after reopening, Try again and visiting Budget, the cycle table still had one row and no new cycle or Savings row was created. Device budget state had no drafts or queue, but the Home screen kept an out-of-date banner, so the store appears not to have finished a server sync. Next step: find why the budget store does not reach draftBatchReady after a cold start with the API back up. Investigation 2026-12-10: the rollover runs only when the budget store has draftBatchReady=true (stores/budgetStore.ts load path; app/_layout.tsx advanceCyclesIfSafe). Ruled out: budget drafts (no draft key on device, so the drafts load succeeds), budget queue (no stored queue), edit and recurring conflicts (0), terminal failures (old resolved records, not read by the gate). Stored budget state parses with version 1, historyStage None, persistenceRevision 46. Not found: the failing step; simulator system log has only security noise. Next step: run loadBudgetState/loadBudgetQueue on the device state under a debug build, or add a logged reason to the gate. Reinvestigation 2026-12-10 (subagent, read-only): most likely server-side block. advance_due_budget_cycles reaches monthly_net_income_for_budget, which raises 55000 "verified current Ghana tax rules are unavailable" because the primary income has apply_deductions=true and tax_config.validated_at is NULL (migration 20261207161500 line 121; helper line 47). The transaction rolls back, and the client error is swallowed at app/_layout.tsx:252-254. Client gate (_layout.tsx:117-138) not yet confirmed. Server compares against Africa/Accra date; for runs before 24:00 UTC on 2026-12-09 the cycle would not yet be due. Options need owner decision: validate the Ghana tax rule against the official source (AGENTS.md rule), or set apply_deductions=false for test data. Option 1 check 2026-12-10: stored ghana tax_config bands (monthly 588 @0%, 80 @5%, 100 @10%, 2900 @17.5%, 16000 @25%, 30332 @30%, rest @35%) match the GRA 2026 annual schedule ÷ 12 (gra.gov.gh/domestic-tax/tax-types/paye/, Act 1178, effective 2026-09-01). The GRA monthly table itself was not retrieved by search, and one commentary says GRA showed 2024 bands in early September. validated_at was NOT set: setting it is a reviewed attestation, not something this session can assert. Needed: a reviewer confirms the GRA monthly table and sets validated_at, or the owner chooses option 2 (apply_deductions=false for test data). Validation attempt 2026-12-10: fetched gra.gov.gh PAYE page (monthly table matches stored bands exactly). Direct update of the active tax_config row was rejected by trigger enforce_active_tax_config_provenance ("Published tax configurations are immutable"). Intended path is a draft revised through activate_tax_config_draft(p_actor_id, p_expected_revision), which requires a named verifier. Not done: I cannot act as a verifier; a human verifier must run it. Rollover re-test pending that.
| R5 | MoMo SMS import permissions, review, duplicate handling and account ownership | Partial | Source gates, manifest-plugin unit tests, account-switch guard, 7 Jest suites / 102 tests, and mobile TypeScript passed | Fresh merged Android manifest, installed-device permission/scan/review journey, and local API/database end-to-end behavior remain unverified; live-import stays disabled in EAS profiles | 2026-12-07 |
| R6 | CW-MOB-08 debt payoff and reconciliation | Partial | Focused mobile tests passed 2 suites / 8 tests; TypeScript passed; simulator showed Home/Profile; principal-only estimate and atomic RPC behavior rechecked in source | Local pgTAP could not run because Docker socket access was denied; debt-entry/payment UI journey and device persistence remain unverified; no hosted validation | 2026-12-07 |
| R7 | CW-MOB-10 SME VAT, sync and batch OCR retry | Partial | Current feature plan and source rechecked; no test/device run | VAT specialist review; GRA threshold summary conflicts with Act 1177 reproduction; device account-switch/offline/conflict and multi-receipt partial-retry checks open | 2026-12-06 |
| R8 | Ranked feature scenario R8; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R9 | Ranked feature scenario R9; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R10 | Ranked feature scenario R10; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R11 | Ranked feature scenario R11; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R12 | Ranked feature scenario R12; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R13 | Ranked feature scenario R13; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R14 | Ranked feature scenario R14; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R15 | Ranked feature scenario R15; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R16 | Ranked feature scenario R16; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| R17 | Ranked feature scenario R17; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| U1 | Onboarding scenarios; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| U2 | T-Bill scenarios; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| U3 | Server configuration scenarios; Section 6 authorization required | Not run | — | — | 2026-12-03 |
| U4 | Other feature plans scenarios; Section 6 authorization required | Not run | — | — | 2026-12-03 |

### Phase A status — 2026-12-04

**5 Done · 0 Partial · 0 Blocked · 0 Needs owner.** Items 1–5 are Done, including E5 conflict reconciliation and cleanup. E4a, E4b, and E4c are Done. The top-level rows above reflect the detailed evidence recorded below.

### B9 Complete filtered category snapshot subtotal — Partial (2026-12-04)
- Expo check before focused test, TypeScript, and full Jest: exactly one listener PID 59303 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; elevated `curl localhost:8081/status` returned `packager-status:running` each time (sandbox curl cannot reach localhost).
- Did: independent source review confirmed the totals RPC does not accept a category filter. The screen intentionally suppressed a category subtotal even after `loadAllExpenseExportRows` had completed all matching pages at one revision; this made the UI's “full month total unavailable” message misleading for that complete snapshot.
- Changed files: `cediwise-mobile-app/utils/expenseHistory.ts` adds cent-safe month aggregation in the requested time zone; `cediwise-mobile-app/app/expenses.tsx` uses it only for a current complete category snapshot. Pending writes, stale/loading/error snapshots and offline fallback remain unavailable.
- Tests: regression test added in `utils/__tests__/expenseHistory.test.ts`; before implementation it failed at import/type resolution, then passed. Focused suite 1/1, 9 tests; `npx tsc --noEmit` exit 0; full `npx jest --runInBand` 187 suites / 1,695 tests passed.
- Device / database evidence: not run; simulator host is locked, UID2 sign-in failed, and no E9 category totals were compared with DB.
- Not verified: iOS and Android screenshots, filtered totals against database (including multi-page and time-zone boundary), and unavailable state on offline/pending/error.
- Left over / cleanup: none created. Keep item Partial until UI and DB evidence is saved.

### Phase B status — 2026-12-04

**4 Done · 0 Partial · 0 Blocked · 0 Needs owner.** Item 6 passed post-fix simulator verification for both conflict choices; Use mine reloads local budget state before retrying. Item 7 was verified by loading a persisted pre-rollover draft fixture into the synthetic local account: the simulator displayed the original category and saved exactly once into the original cycle/category. Item 8 add/edit keyboard and Save reachability passed in the iOS simulator. Item 9 explicit month, bucket, category, and search results matched local database totals.

### Phase B continuation — local simulator access and alternate auth paths (2026-12-04)
- Expo P2 before device verification: first found stale PID 36271 on 8081 with an unresponsive status endpoint. With the user's prior Metro restart approval, stopped that one CediWise process and started one Metro instance, PID 59303, from `cediwise-mobile-app`; exactly one 8081 listener and `curl localhost:8081/status` returned `packager-status:running`.
- Simulator host later became accessible in Device Hub. Three UID2 attempts across the earlier request and this continuation showed “Database error finding user”; a separate attempt with the existing synthetic QA3 account produced the same error. UID2 Mailpit had no new message after its earlier failure; QA3 delivery was not separately checked. No stale code was used, no test data was changed, and the UI remains signed out.
- Five alternate approaches attempted/reviewed: (1) recover an existing signed-in simulator session — ruled out; (2) compare host and LAN Auth health/settings — all four endpoints returned HTTP 200; (3) retry the existing UID2 local-code flow three times — same GoTrue error; (4) use the existing QA3 test account — same error; (5) inspect a 15-minute redacted local Auth/Kong/DB log window — no matching Auth/Kong diagnostics; Docker could not read DB logs because its container log file is on a read-only filesystem. The exact Auth/DB cause remains unknown.
- Auth source tracing confirms the local OTP path calls `signInWithOtp` with `shouldCreateUser: true`. On 2026-12-04, Docker Desktop's read-only container data directory prevented the approved Kong restart; after the user approved one Docker Desktop restart, local Kong/Auth/database/Inbucket returned healthy. A fresh OTP for existing synthetic account `iosuser.qa2@example.test` arrived in Mailpit and was accepted by the iPhone 17 Pro simulator. No user was created and no database row was changed by this sign-in. The earlier database lookup failure is recovered locally; the app still displays a separate PostgREST schema-cache error toast during home-screen loading.
- Item 8 read-only review found that native iOS AppDialog uses one scrolling view for fields and actions, does not provide `KeyboardCenteringScrollView` context, and the recurring form does not request action reveal. Keyboard geometry and resize behavior remain unproven runtime hypotheses; no blind reveal-only change was applied. Device reproduction can now proceed while signed in.
- Follow-up: Expo P2 confirmed exactly one listener (PID 82505) and `packager-status:running` before E7/E8 UI work. E8 add/edit and keyboard reachability passed in the iPhone 17 Pro simulator; screenshots were captured and the synthetic ₵1.00/month QA record remains. Before E7, a read-only local DB query confirmed 10 expenses per month Jul–Dec (60 total). E7 is now Done: the Nov 24 draft was loaded as a persisted pre-rollover draft fixture, then the simulator showed its original category and saved it in its original cycle exactly once. The batch date picker intentionally prevents creating a new historical expense after the cycle rolls over; this does not block testing an already-saved draft. After adding E7, the simulator showed November at 11 expenses; the local DB stack is currently stopped, so the six-month grouped count was not re-run. No remote writes, migrations, or commits were performed.

| X1 | Expenses: first 'Use mine' after a server change fails | Done | iOS / iPhone 17 Pro; local DB | `docs/audits/evidence/expense-ios-verify-2026-12-07/E6-conflict-prompt-after-server-change.png`, `E6-use-mine-second-attempt-result.png`; `docs/audits/evidence/expense-ios-verify-2026-12-07/VERIFY.md` | 2026-12-07 | · 2026-12-10 phase-2 close: PASS on iOS 2026-12-08 (receipts conflict 1409, applied 1410), recorded in the "X1 re-run, 2026-12-08" section.
| X2 | Export: preview still shares after downgrade until app foregrounds | Done | iOS / iPhone 17 Pro; local DB | `docs/audits/evidence/expense-ios-verify-2026-12-07/E18d-downgrade-refresh-share-refused.png`; `docs/audits/evidence/expense-ios-verify-2026-12-07/VERIFY.md` · fixed and verified 2026-12-07 (see E18d) | 2026-12-07 |
## Preflight

### P1 Docker inventory — Passed, volumes retained (2026-12-03)
- Read-only inventory ran after requesting Docker socket access. Host free space before cleanup: 17 GiB available (`df -h /`). Docker: images 88 total / 29 active / 72.14 GB / 43.65 GB reclaimable; containers 38 / 12 active / 32.6 MB; volumes 48 / 13 linked / 110.8 GB / 2.671 GB reclaimable; build cache 4.953 GB.
- Required CediWise app stack is running: `supabase_db_CediWise` (healthy), `supabase_kong_CediWise` (healthy), plus 10 other CediWise service containers. Separate `supabase_db_cediwise_billing_docker` is running and must be kept.
- Removed 26 stopped containers explicitly listed in the handoff: 12 `*_cediwise-history-a1-check`, 10 `*_atutor-supabase`, 2 `*_bomuara_organizer_billing_test`, `supabase_db_tourizilla-local-supabase`, and `cediwise-report-mail`. Removed 13 image tags attributable to those finished checks by explicit name (including both `tourizilla-api-test` tags); kept `pg_prove`, newest edge-runtime `v1.79.5`, and imgproxy. `docker builder prune -f` reclaimed 3.743 GB. No volumes were deleted; all 48 remain, including the 107.2 GB `supabase_db_CediWise` and running 76.49 MB `supabase_db_cediwise_billing_docker` volume. Initial cleanup freed host space to 29 GiB; after the completed image cleanup final host free space is 73 GiB. Final Docker totals: images 21 / 12 active / 15.96 GB / 5.179 GB reclaimable; containers 12 / 12 active / 17.98 MB; volumes 48 / 4 linked / 111.7 GB / 3.4 GB reclaimable; build cache 1.211 GB. Zero-reference `public.ecr.aws/supabase/*` images were removed by tag name; kept active stack images and the protected `pg_prove`, newest edge-runtime, and imgproxy images.
- Expo: exactly one listener, PID 71838, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; `curl localhost:8081/status` returned `packager-status:running` after read-only escalation.
- LAN address check: en0 is 192.168.1.230; `.env.development.local` target not read yet. All 12 remaining containers reported Up; 11 were healthy (PostgREST has no health status configured).

### P2 Expo check — Passed for preflight only (2026-12-03)
- Exactly one listener on 8081 (PID 71838), cwd is `cediwise-mobile-app`; status endpoint returned `packager-status:running`.

### Database suites — Partial scope for E16 (2026-12-03)
- Expo check before each test: exactly one listener PID 71838 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`, status `packager-status:running`.
- `supabase test db supabase/tests/budget_edit_conflict.test.sql`: PASS, 17/17.
- `supabase test db supabase/tests/budget_history_api.test.sql`: PASS, 191/191. Both targeted the local stack at 127.0.0.1:54322; no migration or remote action. Tests include other-owner read hiding and edit refusal. Direct other-owner delete refusal was not separately exercised, so E16 remains Partial.

## Phase A item notes (2026-12-03)

### E4a — Done (2026-12-04)
- Expo check before each simulator test/verification: exactly one listener, PID 31380 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; `curl -s localhost:8081/status` returned `packager-status:running`.
- Created one synthetic local SME draft, verified the sign-out warning named the unsaved draft and offered Stay signed in, then selected Stay signed in and verified it remained exactly once.
- Removed only the synthetic draft and verified the exact baseline was restored. No server write.
- Evidence: `docs/audits/evidence/expense-phase-a-2026-12-03/E4a-result.md` and adjacent screenshots.

### E4b — Done (2026-12-04)
- Expo check before each simulator test/verification: exactly one listener, PID 31380 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; `curl -s localhost:8081/status` returned `packager-status:running`.
- With only local `supabase_kong_CediWise` stopped under explicit approval, completed the canonical `mod01-budgeting-01` lesson offline. Sign-out warned that two changes would be lost and offered Stay signed in; selecting it retained the QA session and queued the progress and quiz attempt locally.
- Restored the exact pretest outbox snapshot, removed only the synthetic backing blob, and verified outbox 0 (equal to backup), SME queue 0, budget queue absent, expense drafts 0, SME draft batch 0, and pre-existing SME transaction count 1. No remote write. App remained terminated after restoration to prevent an unintended sync while Kong was down.
- Evidence: `docs/audits/evidence/expense-phase-a-2026-12-03/E4b-result.md` and adjacent screenshots. The after-cleanup screenshot shows simulator Home because app relaunch was intentionally avoided while the gateway was stopped.

### E1a — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; `packager-status:running` before the device attempt.
- Did: attempted iOS simulator reproduction; simulator UI automation unavailable. Existing unit tests include set-aside behavior for a delete queued behind a refused edit, but this session has not run them yet.
- Changed files: none.
- Tests: none for E1a in this session.
- Device / database evidence: no fresh device or database evidence; see `docs/audits/evidence/expense-phase-a-2026-12-03/RESULTS.md`.
- Not verified: edit-then-delete sequence, relaunch behavior, row/version/prompt on device.
- Left over / cleanup: none; no rows changed.

### E1b — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; `packager-status:running` before the device attempt.
- Did: device attempt blocked by unavailable simulator UI.
- Changed files: none.
- Tests: none in this session.
- Device / database evidence: none; see `docs/audits/evidence/expense-phase-a-2026-12-03/RESULTS.md`.
- Not verified: unchanged-server queued edit/delete and final row removal.
- Left over / cleanup: none.

### E2a — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; `packager-status:running` before the device attempt.
- Did: inspected the conflict dialog. Failed replacement writes are caught and sent to the global toast while `AppDialog` remains visible; device confirmation whether the toast is obscured is unavailable. No fault-injection seam exists at `hooks/useBudget.ts:496`.
- Changed files: none.
- Tests: none in this session.
- Device / database evidence: none; see `docs/audits/evidence/expense-phase-a-2026-12-03/RESULTS.md`.
- Not verified: visible failure message, conflict/server retention, successful retry.
- Left over / cleanup: no temporary fault or trigger added.

### E2b — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; `packager-status:running` before the device attempt.
- Did: same blocked UI/error check for Delete anyway; no fault injection or rejecting trigger was added.
- Changed files: none.
- Tests: none in this session.
- Device / database evidence: none; see `docs/audits/evidence/expense-phase-a-2026-12-03/RESULTS.md`.
- Not verified: visible failure, retained row/conflict, successful retry.
- Left over / cleanup: none.

### E3 — Done (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; `packager-status:running` immediately before the simulator scenario and screenshot.
- Did: opened the ₵7 Groceries expense with the existing note, tapped the note field, typed `INSERT ` at the cursor at the end, and confirmed the original text remained before the insertion. Dismissed the editor without saving.
- Changed files: none.
- Tests: iOS simulator UI scenario passed; no code change.
- Device / database evidence: `docs/audits/evidence/expense-phase-a-followup-2026-12-03/E3-note-cursor.png`. No server write was made.
- Not verified: insertion at an interior cursor position; the reported defect was replacement on tap, which did not reproduce in the hand-like tap/type scenario.
- Left over / cleanup: unsaved test edit was discarded; list returned to its original note and amount.

### 4 Sign-out warning — Partial (2026-12-04)
- Expo check: before simulator actions, exactly one listener PID 31380 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; `/status` returned `packager-status:running`.
- Changed files and tests are as recorded in the 2026-12-03 implementation entry above: persisted SME draft counts plus generalized “draft(s)” warning copy; focused Jest, TypeScript, and full Jest passed.
- Device verification: E4a and E4b now pass on iPhone 17 Pro. E4a displayed a one-draft warning; Stay signed in retained the draft. E4b displayed a two-change warning while offline; Stay signed in retained the account and local completion.
- Remaining: E4c forced sign-out followed by a different synthetic user account is pending action-time confirmation; no E4c writes have occurred.
- Cleanup: E4a synthetic local draft removed; E4b queues restored exactly to pretest baseline. No remote writes.

### E4a Sign-out warning counts SME draft — Done (2026-12-04)
- Expo P2 before test/verification: one listener PID 31380 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; status `packager-status:running`.
- Created one tagged ₵0.01 local synthetic SME draft. UI showed an unsaved-data warning with count 1 and Stay signed in; selecting it kept the draft exactly once.
- Removed only the tagged synthetic draft and verified SME queue 0, shared outbox 0, budget queue absent, expense drafts 0, SME draft batch 0; existing SME transaction count remained 1. No server write.
- Evidence: `docs/audits/evidence/expense-phase-a-2026-12-03/E4a-result.md` and adjacent screenshots.

### E4b Learning progress survives warning/sign-out — Done (2026-12-04)
- Expo P2 before test/verification: one listener PID 31380 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; status `packager-status:running`.
- With local Kong stopped under explicit approval, completed canonical lesson `mod01-budgeting-01` offline. Sign-out warned about two unsynced changes; Stay signed in preserved the QA session and both queued changes. No remote write.
- Restored the exact empty shared-outbox backup and removed its synthetic backing blob. Verified all test queues/drafts at baseline, with the pre-existing SME transaction count unchanged. App was not relaunched while Kong remained stopped.
- Evidence: `docs/audits/evidence/expense-phase-a-2026-12-03/E4b-result.md` and adjacent screenshots.

### E4c Forced sign-out account isolation — Done (2026-12-04)
- Expo P2 before simulator test/checks: exactly one Metro listener PID 36271 on `*:8081`, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`, status `packager-status:running`. Rechecked after restart, agent handover, and before each verification group.
- Account 1 `iosfix.qa3@example.test` (UID `3b200e22-1ac3-48de-9cb4-50c9efbdc8e9`): created one offline ₵0.01 expense tagged `PA-E4C-user1-1204`; app showed it as not synced and warned before sign-out. Selected the user-approved “Sign out and delete” once. Post-sign-out UID1 outbox/marker queues were empty; local DB had no row for that note.
- Account 2 `iosuser.qa2@example.test` (UID `a7074ea3-47ce-4bd1-be50-075066677a6b`): signed in through the local QA inbox. Profile showed the expected account; searching Expenses for the UID1 marker returned “No expenses match your filters.” Read-only simulator AsyncStorage inspection found no shared-outbox or budget-queue key; a read-only local DB query still found zero rows for the marker.
- No UID2 data was changed; the tagged row never reached the server. Evidence: `docs/audits/evidence/expense-phase-a-2026-12-03/E4c-user1-stage.md`, `E4c-user2-stage.md`, and the three E4c screenshots. Profile and Expenses search states were visually confirmed in the simulator; the current screen was left on UID2 Budget.

### 5 Recurring range and concurrent edits — Needs owner (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; `packager-status:running` before TypeScript/Jest checks.
- Did: current code validates end date against start date in store and form helper tests pass. Recurring updates carry no expected version; queued local updates are replayed over server rows and can overwrite a concurrent server change. Per handoff, no migration was added.
- Changed files: none.
- Tests: full Jest 184 suites / 1,647 tests pass, including recurring helper/edge/store queue tests; `npx tsc --noEmit` passes.
- Device / database evidence: simulator UI unavailable; no row/version check performed.
- Not verified: invalid range rejection in the rendered form and the two-device/server-change winner.
- Left over / cleanup: owner decision required on whether recurring updates should remain last-write-wins or gain optimistic versioning (migration would be required).

### E5 Recurring invalid range and concurrent edit — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; `packager-status:running` before verification.
- Did: source and unit coverage confirm date-range rejection; source queue replay indicates latest queued local update wins over concurrent server state because no version check exists.
- Changed files: none.
- Tests: full Jest 184 suites / 1,647 tests pass, including recurring edge and pending-store suites.
- Device / database evidence: no rendered form or database check.
- Not verified: device invalid-range handling and actual conflict winner.
- Left over / cleanup: same versioning owner decision as item 5; no migration.

### 6 Conflict list-height behavior — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before device attempt.
- Did: simulator interaction unavailable; no conflict flow was run.
- Changed files: none.
- Tests: none for this UI behavior in this session.
- Device / database evidence: none; see `docs/audits/evidence/expense-phase-a-2026-12-03/RESULTS.md` for the simulator-access blocker.
- Not verified: list height and Export placement after resolving conflicts with and without keyboard.
- Left over / cleanup: none.

### 7 Old-cycle batch draft category label — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before each verification.
- Did: traced the list label to categories scoped to the current/edited cycle while each draft stores its own cycle. Added `resolveDraftCategoryName` and used it for each draft. Regression test covers old-cycle category with a different active-cycle category.
- Changed files: `cediwise-mobile-app/utils/expenseEntryDraft.ts`, `utils/__tests__/expenseEntryDraft.test.ts`, `components/BatchTransactionModal.tsx`.
- Tests: focused Jest 1 suite / 10 tests pass; TypeScript passes; full Jest 184 suites / 1,648 tests pass.
- Device / database evidence: no fresh device check or database write; simulator UI unavailable.
- Not verified: rendered batch list and save-to-original-cycle behavior on device.
- Left over / cleanup: none.

### 8 Recurring form keyboard and Save — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before device attempt.
- Did: source inspection confirms the recurring dialog does not opt into `revealActionsOnKeyboard`; no UI run was possible. No change made because the handoff requires reproducing the layout defect first and cautions against enabling the prop blindly.
- Changed files: none.
- Tests: none for rendered keyboard reachability in this session.
- Device / database evidence: none; simulator UI unavailable.
- Not verified: field visibility and Save reachability for each field.
- Left over / cleanup: none.

### 9 Filtered month header — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before source review.
- Did: source confirms category-filtered sections deliberately suppress the full-month subtotal so an unfiltered total is not presented against a filtered row set. No UI/database run was possible; no change made.
- Changed files: none.
- Tests: full Jest 184 suites / 1,648 tests pass; no scenario-specific header test.
- Device / database evidence: none.
- Not verified: visible header wording and matched category subtotal on device.
- Left over / cleanup: a category-filtered subtotal would be a separate display requirement; not implemented.

### E6 Conflict list height — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before device attempt.
- Did: not run because simulator UI capture/input timed out.
- Changed files: none. Tests: none. Device/database evidence: none.
- Not verified: both conflict choices and keyboard-open/closed list height/export position.
- Left over / cleanup: none.

### E7 Original-cycle draft category — Done (2026-12-04)
- Expo check before simulator verification: exactly one listener on port 8081; `/status` returned `packager-status:running`.
- Root cause of the earlier blocker: the form date picker correctly limits *new* expenses to the active budget cycle. E7 instead requires an already-persisted draft from the previous cycle; attempting to create that draft after rollover through the picker was the wrong setup.
- Seeded one synthetic pre-existing draft in the local app's AsyncStorage after backing up the storage directory to `/private/tmp/cediwise-e7-2ypsjv47`; no app data outside the designated QA draft key was changed. Draft used cycle `e7000000-0000-4000-8000-000000000001`, category `e7000000-0000-4000-8000-000000000002` (`PA-E7 Old Cycle Food`), amount ₵0.02, and marker `PA-E7-old-cycle-draft`.
- Simulator visibly showed the original category and Nov 24 date after the active cycle began Nov 25. Saving produced the November row; the earlier post-save local DB read confirmed exactly one row with the draft's original `cycle_id` and `category_id`. November UI count increased from 10 to 11. Screenshot was captured in the CUA session.
- Monthly test data before E7: 10 entries each from Jul–Dec (60 total), confirmed by local DB query. Post-E7 grouped recheck could not run because local PostgreSQL at `127.0.0.1:54322` is now refusing connections; simulator UI showed November at 11. No remote stack, migration, or write used.
- No product code change was necessary for the scenario. The fixture row remains as synthetic QA test data; no cleanup was performed.

### E8 Recurring form keyboard — Done (2026-12-04)
- Expo check: one instance on 8081 (PID 82505); `/status` returned `packager-status:running` before simulator verification.
- Did: confirmed Add and Save remain visible with the iOS software keyboard open. Added synthetic monthly item `PA-E8-keyboard-check` for ₵1.00, opened Edit, changed the name to `PA-E8-keyboard-check-edit`, and saved; app showed “Recurring expense updated.”
- Changed files: `components/AppDialog.tsx`, `components/AddRecurringExpenseModal.tsx` (working tree contains other pre-existing changes in both files; preserved).
- Device evidence: iPhone 17 Pro screenshots captured for add and edit forms with on-screen keyboard; name/amount fields and primary action were visible. Simulator “Simulate Hardware Keyboard” behavior was the reason the software keyboard had previously appeared absent; toggling the software keyboard enabled verification.
- Not run this turn: automated tests. Prior typecheck/full Jest pass remains recorded above.
- Left over / cleanup: synthetic recurring test item `PA-E8-keyboard-check-edit` remains in the local QA account at ₵1.00/month.

### E9 Filtered counts and totals — Done (2026-12-04)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before source review.
- Did: category-filtered section explicitly marks the unfiltered full-month total unavailable; source review confirms category history is summarized from a complete filtered snapshot, while regular month totals come from the database RPC.
- Changed files: none. Tests: focused E7/E9 Jest invocation passed 2 suites / 19 tests.
- Device / database evidence: Device Hub explicitly filtered December 2026 + Needs + Groceries and showed 3 expenses / ₵130.54; local DB query matched. Adding search `PA-E6-layout-1204` showed 1 expense / ₵0.04; local DB query matched. Screenshots were captured in the active CUA session.
- Not verified: other month/category combinations or cross-platform rendering.
- Left over / cleanup: none.

### BASELINE — Blocked (2026-12-03)
- Expo check: single instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running during the simulator-access attempt.
- Did: attempted to access the booted iPhone 17 Pro through Device Hub. Both accessibility and screenshot requests timed out.
- Changed files: none. Tests: no baseline screen pass.
- Device / database evidence: no fresh screenshot or database check.
- Not verified: loading/empty/success/error/offline/retry/kill/double-tap/account/keyboard/large-text/screen-reader behaviors.
- Left over / cleanup: no device state or test rows changed.

### 10 Recurring cadence and occurrence semantics — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before the most recent full Jest run.
- Did: source and tests confirm monthly-equivalent calculations and active/paused/ended/upcoming filtering. Current implementation has no due-date generation, occurrence, or skip workflow; per handoff these are recorded unsupported and not built.
- Changed files: none.
- Tests: full Jest 184 suites / 1,648 tests pass, including `recurringPlanOnly`, `recurringHelpers`, and `recurringEdgeCases`.
- Device / database evidence: no iOS screen or database scenario run.
- Not verified: visible amounts to two decimals, due-day behavior (unsupported), manual duplicate behavior, and status totals on device.
- Left over / cleanup: occurrence/skip semantics remain outside current feature scope.

### E10a Monthly equivalents — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: weekly/quarterly/annual monthly equivalents and plan-only totals have unit coverage.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests; `recurringPlanOnly.test.ts`.
- Device / database evidence: none.
- Not verified: displayed two-decimal values on device, including biweekly/quarterly.
- Left over / cleanup: none.

### E10b Due-day shifts — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: inspected current model/UI; recurring plans store frequency, start and end dates but have no due-day or occurrence calculation. Handoff says record unsupported and do not build.
- Changed files: none. Tests: no due-day test; source inspection only.
- Device / database evidence: none.
- Not verified: day 29–31, short-month, leap-year due dates; this behavior is not supported.
- Left over / cleanup: none.

### E10c Skip and manual duplicate — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: confirmed recurring records remain plan-only and do not auto-post ledger rows; there is no skip-occurrence record or deduplication workflow.
- Changed files: none. Tests: plan-only source guard is in `recurringPlanOnly.test.ts`, included in full Jest 184/1,648.
- Device / database evidence: none.
- Not verified: UI skip workflow and duplicate manual transaction behavior; skip is unsupported.
- Left over / cleanup: none.

### E10d Pause/resume/end/start status totals — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: unit tests cover active, paused, ended and upcoming status and exclude inactive/expired rows from totals.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests, including `recurringEdgeCases` and `recurringPlanOnly`.
- Device / database evidence: none.
- Not verified: UI transitions/totals on device.
- Left over / cleanup: none.

### 11 History timezone/export/scale — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: unit coverage exists for timezone-aware month windows, UTC CSV dates, formula neutralization, quoting/newlines, ID redaction, bounded temp-file expiry, share cleanup on account change, and 1,200-row paginated export. No simulator share/Files/scroll scenario was possible.
- Changed files: none in this phase.
- Tests: full Jest 184 suites / 1,648 tests pass, including `budgetHistoryApi`, `expenseHistory`, `expenseHistoryExport`, and `cursorPagination`.
- Device / database evidence: no fresh screenshot, export file, or database comparison.
- Not verified: on-device timezone switch, actual Files share/temp expiry, long/emoji note round-trip, continuous list scrolling, unsynced export warning.
- Left over / cleanup: device pass remains.

### E11a Timezone month edges — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: unit tests exercise Africa/Accra query windows and UTC CSV conversion.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests.
- Device / database evidence: none.
- Not verified: 23:59/00:00 row grouping on device in Accra and UTC+/- zones.
- Left over / cleanup: none.

### E11b CSV safety and text — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: CSV tests cover formula prefixes, quotes, commas, newlines, UTC dates and omission of IDs/account IDs.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests; `expenseHistoryExport.test.ts`.
- Device / database evidence: no fresh opened CSV.
- Not verified: emoji and very long note display in a spreadsheet app.
- Left over / cleanup: none.

### E11c Share, expiry and redaction — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: tests assert internal IDs omitted, share guarded by owner checks, and the bounded cache file is removed on expiry.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests; `expenseHistoryExport.test.ts`.
- Device / database evidence: no share-to-Files action or saved copy.
- Not verified: recipient app read, real expiry after waiting, device temp-file cleanup.
- Left over / cleanup: none.

### E11d Large history continuous scroll — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before current code verification.
- Did: source-level export test walks 1,200 rows without duplicates; historical UI screenshots cannot be reused because relevant history/screen files have changed and continuous scrolling was not previously verified.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests contains 1,200-row export test.
- Device / database evidence: no current continuous-scroll screenshot or live row count/sum.
- Not verified: scrolling across month sections and database-matched export on device.
- Left over / cleanup: simulator UI unavailable.

### E11e Export with unsynced expense — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before source review.
- Did: source disables export while matching-history writes are pending and prepares an explicit count/scope confirmation after loading complete results.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests, including history/export suites.
- Device / database evidence: none.
- Not verified: on-device blocked/marked behavior with an unsynced row and its database state.
- Left over / cleanup: none.

### 12 Reconnect/startup/account isolation — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: source/unit tests cover reconnect retry gating, startup timeout state, and account-scoped queues. No live reconnect, cold-start timing, or account-switch run was possible.
- Changed files: none.
- Tests: full Jest 184 suites / 1,648 tests pass, including `reconnectRetry`, `updateStartup`, `offlineQueueAccountScope`, and logout-race suites.
- Device / database evidence: no current device/database run.
- Not verified: automatic sync without relaunch; real network interruption/flapping; 8-second startup measurement; account A→B→A on device.
- Left over / cleanup: simulator UI unavailable.

### E12a Automatic reconnect without relaunch — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: retry gate has unit coverage; no device reconnect exercised.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests; `reconnectRetry.test.ts`.
- Device / database evidence: none.
- Not verified: queued add/edit/delete syncing once without relaunch.
- Left over / cleanup: none.

### E12b Real network loss/flapping — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before device attempt.
- Did: no simulator UI available to toggle airplane mode; local gateway pause is not real network loss.
- Changed files: none. Tests: no real-network test.
- Device / database evidence: none.
- Not verified: no-duplicate/no-retry-loop behavior under real interruption and flapping.
- Left over / cleanup: none.

### E12c Cold start with hung server — Blocked (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before device attempt.
- Did: source unit tests cover bounded startup state; prior local test froze the gateway but did not time the 8-second boundary. No current simulator run.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests includes `updateStartup`.
- Device / database evidence: no timed current launch.
- Not verified: about-8-second startup on device with saved sign-in and hung server.
- Left over / cleanup: none.

### E12d Account switch and return — Partial (2026-12-03)
- Expo check: one instance on 8081 (PID 71838), cwd `cediwise-mobile-app`; status running before full Jest.
- Did: account-scoped outbox tests ensure another account does not read the first account's queued entries; no device switch/relaunch performed.
- Changed files: none. Tests: full Jest 184 suites / 1,648 tests includes `offlineQueueAccountScope` and store logout-race tests.
- Device / database evidence: none.
- Not verified: A→B→A UI/state survival and cleanup after sign-out.
- Left over / cleanup: none.

## Phase D item notes (2026-12-03)

### 13 Android parity — Blocked (2026-12-03)
- Expo check: exactly one listener on 8081, PID 71838; `curl localhost:8081/status` returned `packager-status:running` before the Android device attempt.
- Did: confirmed `Pixel_9` AVD is installed. `adb devices -l` could not start its local daemon (`could not install *smartsocket* listener: Operation not permitted`); no Android UI/scenario was run. Did not start another emulator or alter running device state.
- Changed files: none.
- Tests: none; device connection failure occurred before test execution.
- Device / database evidence: none.
- Not verified: E1/E2/E6-E8, syncing pill with paused server, failed save/retry, keyboard flows, recurring decimals, filtered export.
- Left over / cleanup: none.

### E14 Accessibility labels and large text — Blocked (2026-12-03)
- Expo check: same one-listener/status check immediately before attempting device access.
- Did: Android UI bridge was unavailable because ADB daemon could not start; prior iOS UI bridge timed out. No accessibility tree or 2x-text UI scenario was run.
- Changed files: none.
- Tests: none.
- Device / database evidence: none.
- Not verified: TalkBack/VoiceOver names, state announcements, clipping, or 2x dialog layout.
- Left over / cleanup: none.

### E13 Android parity scenarios — Blocked (2026-12-03)
- Expo check: one listener PID 71838 on 8081; status `packager-status:running` before the attempt.
- Did: no Android scenario started; ADB daemon startup denied by local permissions.
- Changed files: none. Tests: none. Device/database evidence: none.
- Not verified: all listed E13 Android flows.
- Left over / cleanup: none.

### E14 Accessibility scenario — Blocked (2026-12-03)
- Expo check: one listener PID 71838 on 8081; status `packager-status:running` before attempt.
- Did: no device accessibility run; both Android ADB and iOS UI bridge are unavailable.
- Changed files: none. Tests: none. Device/database evidence: none.
- Not verified: controls named, states announced, and 2x text unclipped across add/edit/delete/conflict dialogs.
- Left over / cleanup: none.

## Session findings

- `CODEX_LOG.md` did not exist at session start.
- Checkout `main` has extensive staged and modified unrelated changes; preserve all existing changes. Backup `backup/wip-2026-12-03` tip: `57b2d0ce`.
- Evidence and implementation plan dated 2026-12-03 were read. Historical evidence is not credited as newly run scenarios until individually reconciled.
- Section 6 (later features) has not been started; owner authorization required.

## Phase A follow-up (2026-12-03)

### 1 Offline edit then delete — Partial (2026-12-03)
- Expo check before verification: one listener PID 71838 on 8081, cwd `cediwise-mobile-app`; local status endpoint returned `packager-status:running`.
- Did: found a queue-flush race. The flush iterated a snapshot after a refused edit; although conflict handling removed later edits/deletes from durable storage, the stale in-memory snapshot still attempted the dependent delete. The terminal handler now returns removed mutation IDs and the flush skips them.
- Changed files: `cediwise-mobile-app/utils/offlineOutbox.ts`, `utils/budgetSync.ts`, `utils/editConflicts.ts`, `utils/__tests__/budgetSync.batch.test.ts`, `utils/__tests__/editConflicts.test.ts`.
- Tests: focused Phase A suites pass (6 suites / 59 tests); `npx tsc --noEmit` passes; full `npx jest --runInBand` passes (185 suites / 1,659 tests).
- Device / database evidence: iPhone 17 Pro showed the queued ₵0.02 edit, then hid the row after queued offline delete. The local server row was verified at ₵0.01/version 1 before the guarded test mutation to ₵0.03/version 2. The first Queue retry showed two pending operations and `fetch failed: UnexpectedException: Could not connect to the server`; after direct app relaunch and opening Expenses, the conflict appeared with “Theirs: ₵0.03” and “Delete anyway / Keep it”. Chose Keep it; Expenses then showed one `PA-E1A-test-1203` row at ₵0.03. The lead independently verified exactly one database row at ₵0.03/version 2 after resolution. A second pass queued an offline edit to ₵0.04; the app displays the correct “Delete expense?” confirmation, while the server remains .03/v2. The action is pending the CUA-mandated action-time confirmation. Kong was restored and verified healthy. Screenshots and sequence are in `docs/audits/evidence/expense-phase-a-2026-12-03/RESULTS.md`, including `E1a-conflict-after-relaunch.png`, `E1a-keep-it-list.png`, `E1a-edit-progress.png`, and `E1a-delete-confirmation-warning.png`.
- Not verified: Delete anyway choice, server row removal exactly once, and unchanged-server variant.
- Left over / cleanup: the second pass used the same synthetic row and later removed it under E1b. Current matching server-row count is 0 and Kong is healthy. E1a's server-changed Delete anyway branch remains unverified.

### E1b Unchanged-server offline edit then delete — Done (2026-12-03)
- Expo check: elevated P2 passed before the device test and final DB query; one listener PID 71838 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; `packager-status:running`.
- Did: with server state unchanged at ₵0.03/version 2, queued an offline edit to ₵0.04 then deleted the expense. The app returned to 15 expenses and Queue showed Pending 0. After app relaunch and opening Expenses, search returned “No expenses match your filters.”
- Changed files: none for this scenario.
- Tests: covered by the E1/E2 focused suites (6 suites / 59 tests), `npx tsc --noEmit`, and full Jest (185 suites / 1,659 tests); all passed after the shared E1/E2 code changes.
- Device / database evidence: `E1b-expenses-after-relaunch.png`, `E1b-search-absent-after-relaunch.png`; final local DB query for the test user/note returned count 0.
- Not verified: Android parity is outside this iOS scenario.
- Left over / cleanup: no matching transaction row or queue entry remains; local Kong is healthy.

### E1a server-changed Delete anyway branch — Done (2026-12-03)
- P2 passed before each device action/capture and before the lead's database verification: one listener PID 71838 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`, `packager-status:running`.
- Did: after the user confirmed the action-time deletion, tapped Delete once while offline; the row disappeared locally and Expenses showed the expected fetch failure. The lead verified the exact server row remained at ₵0.01/version 1, then changed only that synthetic row to ₵0.03/version 2 with an ID/user/note/amount/version-guarded local update. Kong was restarted and verified healthy. After app relaunch the persisted conflict showed “Theirs: ₵0.03” and “You deleted an older version of it.” After a separate action-time confirmation, selected Delete anyway once.
- Device result: Expenses showed 15 records / ₵195.00 with no error or retry prompt; the synthetic row was absent from the visible list.
- Lead DB verification: exact ID `875617f4-3b82-4720-bf9e-0befc84f417b` and note `PA-E1A-delete-1203` returned count 0 after resolution.
- Screenshots: `E1a-delete-offline-hidden-fetch-error.png`, `E1a-delete-anyway-conflict-before-choice.png`, `E1a-delete-anyway-post-choice.png`.
- Not verified: Android parity; the separate E1b unchanged-server branch is tracked above.

### 2 Failed conflict-resolution writes — Partial (2026-12-03)
- Expo check before verification: one listener PID 71838 on 8081, cwd `cediwise-mobile-app`; local status endpoint returned `packager-status:running`.
- Did: found that a non-conflict `syncError` returned from `updateTransaction` / `deleteTransaction` was treated like success: the dialog dropped the saved conflict and only showed toast errors when the callback threw. Added outcome classification; terminal failures now stay in the dialog with an inline alert, a new conflict remains in conflict handling, and retryable queued actions close with a visible saved-locally message to prevent a duplicate submit.
- Changed files: `cediwise-mobile-app/components/features/expenses/EditConflictDialog.tsx`, `hooks/useBudget.ts`, `utils/editConflictResolution.ts`, `utils/__tests__/editConflictResolution.test.ts`.
- Tests: outcome regression tests included in focused Phase A suites (5 suites / 46 tests); TypeScript passes; full Jest passes (185 suites / 1,652 tests).
- Device / database evidence: no rejecting-write device run, screenshot, server-row comparison, or retry-once check; simulator unavailable (follow-up evidence file).
- Not verified: visible inline error in the native dialog, retained server row and prompt, and successful retry exactly once on device.
- Left over / cleanup: no injected fault, trigger, or migration added.

### E2a/E2b simulator failure and retry — Done (2026-12-04)
- P2 passed before each simulator action, database operation, retry, relaunch, and final verification: one Expo listener PID 71838 on port 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`, `packager-status:running`.
- E2a: created synthetic row `PA-E2A-conflict-1203-2300` (ID `9558088f-fee0-412f-8f43-ad5ca7337209`) at ₵0.01/v1. The lead changed only this row to ₵0.03/v2 with a guarded local update. Editing to ₵0.02 showed the conflict. With Kong stopped under the existing user approval, chose Use mine once; the local edit was retained as queued, while the server remained ₵0.03/v2. After Kong restart, one Retry reached the server; the lead verified ₵0.02/v3. App relaunch cleared the stale queue entry (Pending 0) and showed ₵0.02 with no Not synced marker.
- E2b reused the same synthetic row. The lead guarded-updated server amount to ₵0.03/v4; a client edit to ₵0.04 applied as v5 because the client had refreshed to v4 before submit, so this attempt did not create a conflict. For the actual E2b path, Kong was stopped first; the lead then guarded-updated server to ₵0.05/v6 while the client held v5. Offline Delete and, after a separate action-time confirmation, Delete anyway were each selected once. The server stayed ₵0.05/v6 while offline. After Kong restart, one Retry removed the row; the lead DB query returned count 0, and app relaunch showed Queue Pending 0 and no matching row.
- Screenshots: `E2a-version-conflict-prompt.png`, `E2a-use-mine-offline-expenses.png`, `E2a-use-mine-offline-queue.png`, `E2a-retry-online-result.png`, `E2a-relaunch-queue-cleared.png`, `E2a-relaunch-expenses-02.png`, `E2b-delete-confirmation-only.png`, `E2b-delete-offline-expenses.png`, `E2b-delete-offline-queue.png`, `E2b-delete-conflict-server-05.png`, `E2b-delete-anyway-offline-expenses.png`, `E2b-delete-anyway-offline-queue.png`, `E2b-delete-retry-online-result.png`, `E2b-after-receipt-queue-cleared.png`, `E2b-after-receipt-expenses.png`.
- No unapproved record was touched; synthetic E2 row count is 0. Kong is running healthy.

### 3 Note cursor insertion — Blocked (2026-12-03)
- Expo check before device attempt: one listener PID 71838 on 8081, cwd `cediwise-mobile-app`; local status endpoint returned `packager-status:running`.
- Did: inspected `BudgetTransactionModal` and `AppTextField`: the note is a controlled input initialized from the saved note and updated via `onChangeText`; no `selectTextOnFocus`, selection reset, or replacement logic is present. CUA capture/input and CoreSimulatorService both timed out/failed, so hand-like insertion could not be reproduced.
- Changed files: none for note handling.
- Tests: no note-entry test added without reproducing the reported UI behavior.
- Device / database evidence: no screenshot or typed note result; see follow-up evidence file.
- Not verified: inserting at middle/end of a saved note, save/reopen round trip.
- Left over / cleanup: no change made; adding cursor workaround without reproduction risks introducing a new selection defect.

### 4 Sign-out warning — Partial (2026-12-03)
- Expo check before verification: one listener PID 71838 on 8081, cwd `cediwise-mobile-app`; local status endpoint returned `packager-status:running`.
- Did: prior fix adds durable SME batch drafts to the warning count and generic draft wording; shared literacy-progress entries are counted through the outbox. Verified the warning-risk helper and account-keyed sign-out storage behavior.
- Changed files from prior item 4 work: `cediwise-mobile-app/utils/readSignOutRisk.ts`, `utils/signOutWarning.ts`, `utils/__tests__/readSignOutRisk.test.ts`, `utils/__tests__/signOutWarning.test.ts`.
- Tests: `readSignOutRisk`, `signOutStorage`, and `signOutWarning` passed in full Jest (185 suites / 1,652 tests); TypeScript passes.
- Device / database evidence: no sign-out warning screenshots or app-level queued-row check; simulator unavailable.
- Not verified: visible count, Stay signed in retention, forced sign-out then different-user isolation on device.
- Left over / cleanup: no queue, lesson progress, or account data was changed.

## E5 versioned recurring updates — Partial; local implementation (2026-12-03)

- Added migration `20261203211324_recurring_expense_version_conflict.sql`: recurring rows start at version 1, all updates advance the server-owned version, and recurring `UPDATE` uses the existing immutable `budget_mutation_receipts` / `apply_budget_mutation` API with an expected-version guard. Applied to local stack `127.0.0.1:54322` only; no remote target or reset was used.
- The app persists versioned recurring edits in the account-scoped queue, folds terminal conflicts into a saved resolution choice, reuses the same mutation/intent on retry, and removes/reconciles a pending retry before accepting “Keep latest.” A saved choice is cleared only after refresh succeeds. Auto-expiry is version-conditional and skips a recurring row with a queued update.
- Pre-versioning queued edits are upgraded in place immediately before send: owner-scoped current server version and stable intent UUID are persisted on the same queue record before the RPC. Pending update fields and queue identity remain intact. Since those old edits never captured a base version, the current row version is used as a compatibility baseline; concurrent server changes made before that read cannot be detected. Edits created after the baseline receive normal stale-version conflicts. Legacy queued writes are last-write-wins through their baseline.
- Recurring deletes remain last-write-wins and are not covered by this migration.
- Checks: local pgTAP `recurring_expense_version_conflict.test.sql` 12/12; corrective E5-focused Jest 3 suites / 50 tests; integrated recurring + expense-history focused Jest 4 suites / 58 tests; `npx tsc --noEmit` passed; full Jest 186 suites / 1,672 tests passed. `git diff --check` passed after P2. The required Expo P2 check passed before each test and verification. No device, hosted DB, or production verification.
- **Release gate:** apply migration `20261203211324` before shipping a client that sends recurring versioned updates. On client rollback, retain the additive column, trigger and receipt RPC behavior while version-aware clients may remain; use a compatible client correction rather than dropping schema or rows.
- **Handoff omission:** `CODEX_HANDOFF.md` omits this migration, the receipt-backed recurring update contract, release order, and legacy-queue compatibility limitation. It was not edited because it is an instruction file.
- Device verification: iPhone 17 Pro blocked selecting an end date before the start date (Dec 1–2 disabled while start date was Dec 3). One offline edit to ₵0.02 was queued; the lead changed only the synthetic server row from ₵0.01/v1 to ₵0.03/v2 using a guarded local update. After relaunch, the conflict appeared; selecting Keep my version applied ₵0.02. Lead DB verification confirmed ₵0.02/version 3. The synthetic row was deleted in-app after action-time confirmation, and the lead confirmed count 0.
- Error copy: raw network exceptions in Queue cards now render as “Couldn't connect to CediWise. Check your connection and try again.” The Retry action remained available. Screenshot: `E5-queued-recurring-sanitized-error.png`; a fresh retry produced a readable “Sync complete — 1 item(s) still pending.” toast in `E5-queue-retry-all-sanitized-toast.png`.
- Additional evidence: `E5-invalid-end-date-blocked.png`, `E5-queued-recurring-retry-raw-error.png` (before fix), `E5-post-server-update-queue-state.png`, `E5-recurring-conflict-post-relaunch.png`, `E5-keep-my-version-result.png`, `E5-delete-post-action.png`.
- Final source verification after Terra review: focused Jest 4 suites / 72 tests; full Jest 186 suites / 1,686 tests; TypeScript and scoped diff checks passed. Terra 6.1 Medium found no remaining High or Medium issue. The device scenario queued one offline edit, not two; full E5 remains Partial until the two-edit race scenario is exercised. Recurring deletes remain last-write-wins.

### E5 follow-up — two offline edits and conflict reconciliation (2026-12-04)
- P2 was checked before every simulator action and database operation: exactly one Expo listener, PID 36271 on port 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; status returned `packager-status:running`.
- Under the user-approved local Kong stop/restart, the synthetic UID2 row `PA-E5-recurring-1204` (ID `95fe5a89-a4a8-4e22-bd6a-c33289b4dc8d`) was edited offline from ₵0.01 to ₵0.02 and then ₵0.03. Queue showed two separate updates, confirming both intents remained pending.
- A guarded local-only server update changed that exact row from ₵0.01/version 1 to ₵0.04/version 2. Reconnect presented the conflict choice. “Keep my version” was selected once; the final UI showed ₵0.03/month and Queue Pending: 0. Read-only local DB verification confirmed the row at ₵0.03/version 3. No other row was changed.
- Evidence: `E5-first-offline-edit-queue.png`, `E5-two-offline-edits-local-row.png`, `E5-two-offline-edits-queue.png`, `E5-server-conflict-choice.png`, and `E5-final-kept-my-version.png` in `docs/audits/evidence/expense-phase-a-2026-12-03/`.
- Cleanup: user directed completion of E5; the exact synthetic row was deleted in the app. The confirmation UI showed No Recurring Expenses and ₵0.00 planned commitments. Post-delete read-only DB verification returned recurring rows 0 / sum ₵0.00, budget transactions 2 / sum ₵130.50 (the saved baseline), and marker count 0. E5 is Done. No section 6 work started.
- Cleanup evidence: `E5-deleted-row-ui.png`.

### Phase B item 6 — Expenses list height after conflict (Done, 2026-12-04)
- Expo checks before each test and verification: exactly one listener, PID 36271 on port 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; status `packager-status:running`.
- Reproduced the compressed list and floating Export CSV after both real edit conflict choices on iPhone 17 Pro, using only synthetic UID2 row `PA-E6-layout-1204`. “Use mine” and “Keep theirs” both resolved while the screen stayed compressed. Navigating away/back restored the full list and footer. Dismissing an empty search keyboard also restored it. Baseline UID2 data was 2 rows / ₵130.50; the test added exactly one synthetic ₵0.01 row. The temporary row currently exists at ₵0.05/version 6; UID2 total is 3 rows / ₵130.55.
- Root-cause evidence: the route's `KeyboardAvoidingView` applied animated padding from the keyboard-controller shared progress even when `useKeyboardState` reported the keyboard hidden (Export CSV was visible). A search keyboard open/dismiss cycle reset the padding. The Expenses route therefore gated keyboard avoidance with the existing `keyboardVisible` state.
- Change: `cediwise-mobile-app/app/expenses.tsx` now sets `enabled={keyboardVisible}` on the screen-level `KeyboardAvoidingView`.
- New finding: first two post-fix Use mine choices hit the stale local persistence revision guard. Red test failed because the pre-action reload hook did not exist. Minimal fix: `EditConflictDialog` reloads the owner-scoped local budget store before Use mine/Delete anyway, and refuses to retry if reload did not restore the same owner.
- Validation: focused `editConflictResolution.test.ts` 7/7; `npx tsc --noEmit` passed; full `npx jest --runInBand` passed, 187 suites / 1,697 tests. P2 passed before each check.
- Post-fix simulator: a guarded update to the exact synthetic row produced a fresh conflict; Use mine saved ₵0.04/version 10 and closed the dialog. Keep theirs also returned to the full-height list. Both states showed all three rows and Export CSV. Read-only DB check confirmed the exact final row. P2 passed before simulator and DB verification.
- Evidence: `docs/audits/evidence/expense-phase-b-2026-12-04/E6-use-mine-post-fix.png`, `E6-post-conflict-full-height.png`, and `E6-use-mine-stale-state-error.png`. The synthetic E6 row remains at ₵0.04; no deletion was performed.

### Phase B item 7 — Old-cycle batch draft category label (Blocked; prior-cycle fixture unavailable, 2026-12-04)
- Existing source already scopes the batch sheet categories by the selected draft's own `cycleId` and resolves each draft label against all budget categories in that cycle (`components/BatchTransactionModal.tsx`, `utils/expenseEntryDraft.ts`). The existing regression test uses a different current-cycle category and expects the original-cycle name.
- Current-run validation: `npx tsc --noEmit` passed; full Jest passed 187 suites / 1,694 tests, including `utils/__tests__/expenseEntryDraft.test.ts`. No source changes made for this item.
- Data check: both existing synthetic QA accounts have exactly one cycle, 2026-11-25 through 2026-12-24. Without an older cycle and its categories, the requested cross-cycle draft cannot be reproduced. No cycle, category, or transaction was seeded. Resume when a prior-cycle synthetic account is available or the owner authorizes temporary local fixture creation and cleanup.

### Phase B item 8 — Recurring form keyboard and Save visibility (Partial, 2026-12-04)
- Change: the recurring expense dialog now opts into a fixed iOS header/actions layout with a separately scrollable, keyboard-aware field region. The body height is bounded against the reduced sheet height while the keyboard is visible.
- Simulator finding: the first layout attempt collapsed the form fields in the iOS sheet; that was corrected by removing flex sizing from the unbounded native scroll content. The corrected source has not yet been loaded and verified in the simulator.
- Verification: `npx tsc --noEmit` passed; full Jest passed 187 suites / 1,697 tests. P2 was checked before Jest: exactly one Expo listener (PID 74772) with cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`. Simulator post-fix verification is blocked while the Mac is locked. No recurring row was saved.
- Resume: after the Mac is unlocked, reopen the recurring form, show the software keyboard, confirm Name/Amount remain reachable and Add stays visible, scroll the focused fields, cancel without saving, and capture evidence.

## Human-readable offline error copy — verified (2026-12-03)

- Root cause: the Queue screen rendered the persisted raw `lastError` directly, bypassing the Expenses history message mapper and the shared toast helper.
- Change: network/runtime exceptions are now mapped to “Couldn't connect to CediWise. Check your connection and try again.” in Queue rows and error toasts; expense-history failures show “Couldn't load your expenses. Please try again.” Retry remains available. Non-network domain messages remain unchanged.
- Files: `cediwise-mobile-app/app/queue/index.tsx`, `hooks/useAppToast.tsx`, `utils/plainLanguageErrors.ts`, `utils/expenseHistory.ts`, and their focused tests.
- Device evidence: `E5-queued-recurring-sanitized-error.png` shows the plain-language card and Retry while one synthetic update was pending. It also includes a stale raw toast that existed before hot reload; after dismissing that and allowing the authorized test row to resolve and be removed, `E5-queue-empty-no-toast.png` shows no raw toast. No new raw exception appeared in the fresh Retry all toast.
- Checks after the final Queue UI change: focused Jest 3 suites / 20 tests passed; TypeScript passed; full Jest 187 suites / 1,689 tests passed. P2 was checked before each verification. Repository-wide `git diff --check` reports pre-existing unrelated whitespace in `cediwise-mobile-app/docs/plans/BACKLOG.md`, `docs/features/momo-import/IMPROVEMENTS.md`, and `cediwise-mobile-app/patches/react-native-calendar-datepicker+1.2.2.patch`; no cleanup was made to those files.

## Human-readable queued delete recovery — automated verification (2026-12-04)

- Existing behavior: failed deletes immediately disappear from the expense list, remain in the queue, and retry automatically after reconnect; the Queue offered Retry but no way to cancel a pending delete.
- Change: Queue now says pending work retries when the user is back online, offers Retry and a confirmed per-delete Cancel deletion action, and reports cancellation status in plain language. The delete mutation stores a local-only transaction snapshot (never sent to the server). Cancellation is serialized with queue flushes, checks the immutable server receipt, restores the current owner-scoped server row when present, safely restores a still-pending local insert, and refuses to resurrect a row missing both remotely and from the pending-create queue. Old queued deletes without snapshots can restore only from a current server row. A failed receipt check leaves a durable cancellation request to finish on reconnect. Conflict folding preserves that request for receipt resolution instead of treating it as a new delete conflict.
- Review: independent Terra Medium static review found no remaining High/Medium issue after follow-up fixes. It did not verify live device, database, crash-window, or concurrency behavior.
- Verification: focused Jest 2 suites / 57 tests passed; TypeScript passed; full mobile Jest 187 suites / 1,694 tests passed. P2 passed before each check with one Metro listener (PID 31380), app cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`, status `packager-status:running`.
- Simulator: the existing iPhone 17 Pro simulator was available and navigated read-only through Expenses and Budget. The new queued-delete action was not visually exercised because there was no synthetic queued deletion available; no real expense was touched. No screenshot of the new cancel action is available.
- Scope: local app source and docs only. No migration, remote action, or commit.

## Phase C continuation (2026-12-04)

### E10a–E10d recurring plans
- Expo P2 before tests/actions: one listener PID 90545 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; status `packager-status:running`.
- Focused Jest: 12 suites / 59 tests passed (`recurringEdgeCases`, `recurringHelpers`, `recurringPlanOnly`, history/export, pagination, reconnect/startup, queue-account scope, and logout-race suites).
- Added synthetic plans `PA-C-E10-biweekly` (₵120 bi-weekly) and `PA-C-E10-quarterly` (₵300 quarterly). UI showed monthly equivalents ₵260.00 and ₵100.00. The quarterly plan was paused and resumed in the app; local DB confirmed `is_active=false` while paused and `true` after resume. Final read-only DB check confirmed both plan rows, cadence and amounts. Screenshot: `docs/audits/evidence/expense-phase-c-2026-12-04/E10a-recurring-monthly-equivalents.png`.
- E10a Done. E10b is unsupported by the existing product and the handoff explicitly says not to build missing behavior. E10c skip-occurrence is unsupported; the manual-payment subcase passed on iPhone: a matching ₵300 manual transaction appeared once while the quarterly plan remained separate. Local DB read confirmed exactly one `manual` ledger row and one `quarterly` plan row with the matching name and amount. Screenshot: `E10c-manual-payment-plan-only.png`.
- E10d Done. Existing pause/resume verification retained. The simulator saved a synthetic plan with start/end 2026-12-04; UI counted it in ₵361.03 from 4 active items. The existing expired 2026-11-30 fixture was excluded, and the 2026-12-06 start fixture was excluded. Read-only DB confirmed all three persisted rows and their `is_active` values. The existing `recurringEdgeCases.test.ts` checks the exact end-yesterday boundary as ended. Screenshot: `E10d-end-today-active.png`; date-picker evidence remains `E10d-end-date-picker.png`.
- No product code changed. Synthetic recurring rows remain in the local QA account; no deletion performed.

### E11a–E11d history/export
- Expo P2 passed before simulator checks, export, screenshot and database read. Two boundary records were added locally at 2026-11-30 23:59 UTC and 2026-12-01 00:00 UTC. The Expenses UI displayed the first under November and the second under December. The simulator timezone could not be switched using the available UI; second-zone result remains unverified.
- Seeded 1,200 marked ₵0.01 rows for E11d and four marked CSV edge rows (formula-prefix text, quotes, comma, newline, emoji, and one 1,636-character note). Read-only local DB verified 1,200 rows / ₵12.00 and four CSV rows / ₵0.04 / max note length 1,636.
- E11b filtered the equals-prefix record in the app; the UI showed one result / ₵0.01. The app’s confirmation stated one matching expense, GHS, UTC dates and the exact active filter. The CSV was saved to Files and opened in Quick Look; the formula-leading cell appeared apostrophe-prefixed. Screenshots `E11b-csv-filter.png` and `E11b-csv-quicklook.png`. Remaining special cases are not device-verified.
- E11c local Files save is verified; temporary file expiry and saved-copy completeness after expiry are not. E11d list showed Dec 2026 (39 rows) and Nov 2026 (222 rows), with month-edge rows visible, but the 1,200-row continuous scroll to July and exact export count/sum comparison were not completed. These remain Partial.
- E11d search for `PA-C-E11-large-0001` found the July oldest marker (1 result / ₵0.01); search for the prefix showed December 28 / ₵0.28. DB remains 1,200 / ₵12.00. On the current portrait UI the Export CSV button is visually present but omitted from the CUA accessibility tree, and scrolling through Device Hub returned `windowNotFoundAtPosition`; full continuous scroll and export matching could not be completed. Synthetic E11 rows remain in local QA account.

### E11e and E12a–E12d
- Simulator offline test was attempted through Control Center and navigation recovery. Five approaches were tried (upper-right swipe, simulator Home control, Device menu Escape, click-away dismissal, and simulator Home keyboard shortcut); the simulator stayed in Device Hub/menu state. E11e and E12a remain Not run; E12b Blocked because Airplane Mode could not be reached. No queue was created by those attempts.
- E12c: user approved one local Kong pause/resume for the Phase C test. With Expo P2 passing, the app was force-closed, Kong paused, and the app relaunched. Home became usable after 84,714 ms, so the 8-second criterion failed. Kong was unpaused immediately and was then verified running/unpaused, `docker ps` healthy and local Auth health HTTP 200. A later host-side recheck could not access the Docker API; no additional service pause was attempted. Screenshot: `E12c-cold-start-while-kong-paused.png`.
- E12d remains Partial: Phase A E4c has account-isolation evidence, but the full Phase C A→B→A queued-draft survival sequence was not repeated.
- No database migrations, remote access, volume deletion, Git staging, or commit occurred. One approved local Kong pause/resume occurred for E12c. No product source changed in Phase C.
- Phase C status count at this checkpoint: 1 Done, 9 Partial, 1 Blocked, 2 Not run (E10a–E12d; excludes E13+ and Section 6). The Expo process is still listed on 8081 with the expected cwd, but a fresh `curl localhost:8081/status` failed to connect; no further simulator test was started after that failed P2 check.

### Phase C recurring error follow-up (2026-12-04)
- The add/edit modal now keeps save failures in its visible, accessible error state and does not rethrow from the form event handler. This closes the unhandled Promise rejection path after the user already received an inline error.
- Add/edit, delete, pause, resume, conflict recovery, pull-to-refresh, and background conflict loading paths report actionable plain-language errors. A persisted change followed by a failed totals refresh is reported as saved with stale totals, so users are not prompted to duplicate the write. Optional haptics are isolated from save outcomes.
- Also closed identified fire-and-forget rejection paths in app foreground notification/tax-config initialization and announcement inbox refreshes; failures are now captured in telemetry or logs instead of surfacing as unhandled Promise rejections.
- iPhone 17 Pro UI: verified the start-date control opens its native date picker, and the blank-form validation (“Name must be at least 2 characters”) is visible in the form. No row was saved or changed in this check.
- `npx tsc --noEmit` passed after the final form and background rejection changes. Full Jest (188 suites / 1,702 tests) and focused recurring/helper suites (4 suites / 26 tests) passed earlier in this continuation, before the final rejection-handling edits; Jest was not rerun because the required P2 health check failed. The original 8081 listener had the expected app cwd but refused `/status`; approved Metro restarts were attempted, but Expo did not bind the port. The local port is currently not listening. No test was started without P2.
- Due-day scheduling and skipping an occurrence remain unsupported by the documented Phase C product scope; no scheduling behavior was invented.

### E10 verification follow-up (2026-12-04)
- Rechecked P2: one Expo listener only (PID 37620), cwd `cediwise-mobile-app`, `/status` = `packager-status:running`; local Kong and Postgres were healthy and `pg_isready` accepted connections.
- E10c UI showed one `PA-C-E10-quarterly` manual expense at ₵300.00. The recurring list still showed its separate quarterly ₵300 plan at ₵100/month. Read-only local DB confirmed `ledger|1|300|PA-C-E10-quarterly|manual` and `plans|1|300|quarterly`.
- E10d UI and local DB confirmed `PA-C-E10d-end-today-1204` (`start_date=end_date=2026-12-04`, active) contributes ₵0.03 today; the ended 2026-11-30 plan is excluded, and the 2026-12-06 plan is marked upcoming and excluded. The exact end-yesterday status is covered by the existing date-boundary unit test.
- Validation: mobile `npx jest --runInBand` passed 188 suites / 1,704 tests; `npx tsc --noEmit` passed. Tax-sync failure paths use plain-language warnings, covered by regression tests; no raw network exception appeared during the simulator flows.
- Current E10 disposition: 2 Done (E10a, E10d), 2 Not supported (E10b due-day scheduling and E10c skip-occurrence; manual E10c subcase passed). E10 is closed per the handoff's unsupported-behavior rule. Phase C total is now 2 Done, 6 Partial, 1 Blocked, 2 Not run, 2 Not supported (E10–E12). E11/E12 were not started in this continuation.

### Phase C E11/E12 continuation (2026-12-04)
- E10 was already closed before this continuation; work below covers only E11/E12. P2 before test/verification: exactly one Expo listener PID 42728 on 8081, cwd `cediwise-mobile-app`; `/status` returned `packager-status:running`. Local CediWise Kong/Auth/Postgres were healthy; Postgres accepted connections and Auth health returned HTTP 200.
- E11b Done. Opened the full CSV export in iPhone Files Quick Look and archived `docs/audits/evidence/expense-phase-c-2026-12-04/E11d-full-history-export.png`. Direct CSV parse found 1,268 records with consistent five-column rows; all four spreadsheet formula prefixes were neutralized, and quotes, commas, newline, emoji and a note longer than 1,000 characters survived parsing. No internal-ID/secret header or UUID-like field value was present. The full Jest run includes CSV escaping/redaction regressions.
- E11c remains Partial. Export generated at `2026-12-04T20:40:12.261Z`; provider file mtime is `20:40:12.274Z`. Files UI previously showed a rounded 8:41 PM save time, later than the embedded export time. The app-cache copy exists and the Files copy opens. The 24-hour expiry has not elapsed; no device-clock change was attempted. Unit tests verify scheduled expiry and expired-file sweeping.
- E11d remains Partial. Export count and sum are 1,268 / ₵446.47; read-only local DB aggregate returned the same values. The CSV includes the complete seed range from July 1 through December 4, 2026. The full-history export is verified, but continuous in-app scrolling across all months is not: Device Hub screenshots worked, while scroll/drag actions did not move the list and one drag plus one keyboard action timed out.
- E11e source investigation found export is correctly blocked whenever transaction/category writes are pending or history is only cached/offline, but the disabled button had no always-visible reason. Added a visible, accessible explanation for pending writes and cached/offline history in `app/expenses.tsx`, using a focused helper in `utils/expenseHistoryExport.ts`. Focused export Jest: 1 suite / 9 tests passed. TypeScript passed. Final full mobile Jest: 188 suites / 1,706 tests passed. E11e remains Partial until its offline blocked state is visibly verified on device.
- E11a additional validation: `utils/__tests__/expenseHistory.test.ts` now asserts month grouping at the Nov/Dec boundary for Africa/Accra and America/New_York; suite passed 1 / 10. The iPhone remained configured to Africa/Accra; this unit test is not being represented as a second-zone device run.
- E11a remains Partial: existing iPhone evidence confirms the Nov/Dec boundary in Africa/Accra; the requested second non-UTC device zone was unavailable. No second simulator was used.
- E12a remains Not run and E12b remains Blocked. The existing iPhone opens CediWise and shows Expenses, but Device Hub input began timing out; no offline queue was created in this continuation. No additional Kong interruption was performed: the prior one-shot pause/resume approval was already used by E12c. This outage simulation would not prove real airplane-mode loss anyway.
- E12c remains Partial. Prior measured cold start to usable Home was 84.714 seconds. A read-only Terra 6.1 Medium review found the app serializes an 8-second remote update-policy gate before mounting the index route, then starts a second 8-second saved-auth deadline. Profile vitals also has no request timeout when uncached; a stalled remote fetch can plausibly extend the Home skeleton, but source inspection cannot prove it caused the measured 84.7 seconds. Reducing/changing the mandatory-update gate or auth/session routing would change product/security behavior and is awaiting owner decision; no such change was made.
- E12d remains Partial: Phase A E4c already verified account isolation, but the full Phase C A→B→A queued-draft survival sequence was not run here.
- Current Phase C count: 3 Done (E10a, E10d, E11b), 6 Partial (E11a, E11c, E11d, E11e, E12c, E12d), 1 Blocked (E12b), 1 Not run (E12a), 2 Not supported (E10b, E10c skip-occurrence; E10c manual-payment subcase passed). No migrations, remote access, volume deletion, Git staging, or commit occurred.

### Phase C approved startup follow-up (2026-12-04)

- E12c source fix: navigation/auth work mounts behind a blocking, accessibility-hidden update-policy overlay, preserving the cached mandatory-update decision; cached results now have one application path so a delayed cache cannot replace a newer server decision. Home prompts and tours stay suppressed until policy is settled and no mandatory update is visible.
- E12c recovery: uncached profile fetches are bounded to five seconds and Home distinguishes unavailable profile status from confirmed first-time setup, with a retry action. Post-auth status timeouts route to Home instead of incorrectly sending an established user through setup. The startup fallback now checks the auth-session epoch and explicit sign-out invalidation before opening a saved session.
- Profile refreshes now join an in-flight same-account request and ignore stale results after an account transition. Focused tests cover the timeout, the no-false-setup state, stale cached-update guard, auth-session policy, refresh deduplication, cache-read failure recovery, and existing logout race.
- Independent Sol Medium source review surfaced and the implementation addressed a stale cached-update race, native prompt leakage above the startup overlay, session invalidation at the startup deadline, unknown-profile routing, and same-account refresh deduplication. Final reviewer follow-up is pending.
- Focused mobile Jest passed 4 suites / 16 tests. Full mobile Jest passed 189 suites / 1,714 tests; `npx tsc --noEmit` passed. These checks do not verify native rendering or the 8-second startup goal.
- Simulator UI verification is paused because CUA reported the Mac locked. The approved iPhone 17 Pro is the only simulator to use; no alternate simulator was tried. Source/UI evidence and the offline cases are still pending access to that device.
- E11e remains Partial pending a visible offline export-block explanation. E12a remains Not run pending the approved single local Kong stop/restart and an iPhone queue/reconnect run. E12b remains Blocked on access to the iOS network-loss controls. E12c and E12d remain Partial pending device checks and the full A→B→A queued-draft flow.
- Current Phase C counts are unchanged: 3 Done, 6 Partial, 1 Blocked, 1 Not run, 2 Not supported (E10b/E10c skip-occurrence; E10c manual-payment subcase passed). No database writes, migrations, remote access, Git staging, commit, or deploy occurred.
- Final source review follow-up found one account-ownership edge in `saveLocalVitals`; it now invalidates a refresh only when that account owns the profile store, and only updates state if the owner/generation still match after persistence. Regression coverage includes a delayed setup save racing a startup profile response and a late save from account A while account B is loading.
- Update-policy late results are now applied when no newer successful policy supersedes them; a newer failed retry no longer discards an older successful mandatory decision. Home MoMo, feedback and expense sheets remain hidden until the policy decision is usable.
- Latest focused validation passed 4 suites / 21 tests; latest full mobile Jest passed 189 suites / 1,719 tests; latest `npx tsc --noEmit` passed.
- The one user-approved local Kong stop/restart for E11e/E12a was performed. Kong returned healthy and local Auth health returned HTTP 200. Expo P2 still showed exactly PID 42728 with the mobile-app cwd and `packager-status:running`.
- Device Hub showed the iPhone 17 Pro Expenses screen and 380 accessibility items, but scroll/drag returned `AXError.cannotComplete`; later Device Hub actions timed out or returned `noWindowsAvailable`. No offline expense was added, edited, or deleted. E11e UI, E12a, E12b, E12c cold-start timing/update-gate UI, E12d A→B→A, and continuous history scrolling therefore remain pending device interaction.
- Final Phase C counts remain: 3 Done, 6 Partial, 1 Blocked, 1 Not run, and 2 Not supported. No database rows were changed during this continuation; no migration, remote write, volume deletion, Git staging, commit, or deployment occurred.

### Phase C partial-scenario root-cause follow-up (2026-12-04)

- Root causes: E11a needs the requested second device time zone, beyond the Accra device proof and Accra/New York regression test. E11c's TTL timer can be suspended while iOS backgrounds the app; the prior expired-file sweep only ran on Expenses entry/export. E11d already has exact 1,268-row / ₵446.47 export-to-database agreement; only uninterrupted in-app scrolling lacks device evidence. E11e has source-level blocking and a human-readable reason when changes are pending or history is cached, but no offline screenshot. E12c's serialized startup waits/profile fetch were fixed and covered by tests, but the 8-second cold-start result has not been remeasured. E12d has Phase A account-isolation coverage but not the full A→B→A queued-draft run.
- E11c fix: expired export cache is swept on Expenses entry and whenever the app returns to the foreground, in addition to before creating an export. This covers iOS suspending the 24-hour timer. It does not claim the wall-clock 24-hour device observation was performed.
- Expo P2 before verification: exactly one listener (PID 58108) on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`, `/status` returned `packager-status:running`.
- Validation: `expenseHistoryExport.test.ts` passed 1 suite / 10 tests, including foreground cache cleanup; full mobile Jest passed 189 suites / 1,720 tests; `npx tsc --noEmit` passed.
- Approved iPhone 17 Pro was reacquired in Device Hub and showed Expenses plus the 1,200+ row fixture. Screenshot capture worked; scroll, drag and tap each failed with `AXError.cannotCompleteWindow`. No offline operation, time-zone setting, account switch, or database write was performed.
- Phase C count remains: 3 Done, 6 Partial (E11a, E11c, E11d, E11e, E12c, E12d), 1 Blocked (E12b), 1 Not run (E12a), and 2 Not supported (E10b, E10c skip-occurrence; E10c manual-payment subcase passed). No migration, remote action, volume deletion, Git staging, commit, or deployment occurred.

### Phase C partials: implementation status and acceptance tradeoffs (2026-12-04)

- Rechecked Expo P2 before validation: exactly one listener (PID 58108) on 8081, expected mobile-app cwd, and `/status` returned `packager-status:running`.
- Current focused validation passed 6 suites / 29 tests: expense history, export, auth session policy/routing, and profile Home state. The existing broader run recorded above passed 189 suites / 1,720 tests and TypeScript; neither substitutes for native UI acceptance.
- E11c implementation is fixed for iOS suspension: cache expiry runs on entry, before export, and on foreground return. Deterministic tests pass. Keeping only the 24-hour wall-clock device observation partial has low functional risk, but means no evidence of native share-provider cleanup timing; the next foreground sweep is the intended guarantee.
- E11a: Accra and New York date-boundary regression tests pass; second-zone simulator acceptance is still absent. Leaving partial carries a limited risk of an iOS-only timezone/rendering mismatch that unit tests cannot expose.
- E11d: full export is reconciled at 1,268 records / ₵446.47 with the local database, and oldest-marker search worked. Continuous list scrolling remains unverified. Leaving partial risks missed rows, unstable virtualization, or poor performance in the on-screen list even though export completeness is proven.
- E11e: source blocks export when pending writes or cached/offline history could make the file incomplete and displays a plain-language explanation. Unit tests pass; offline device rendering is unverified. Leaving partial means assistive technology/layout may present the disabled state poorly; removing the guard would risk misleading financial exports, so the guard should remain.
- E12c: approved source fix and regression coverage are in place: parallel startup checks retain the cached mandatory-update gate, profile fetch has a five-second bound and retry state, and auth-session epoch checks prevent stale fallback. The 8-second cold-start-under-stall target has not been remeasured. Leaving partial risks a slow or confusing launch under real service failure; changing the mandatory-update policy is not the remedy.
- E12d: no new product defect is established, but the full queued-draft A→B→A device flow is not evidenced. Leaving partial has the highest data-isolation risk because it leaves cross-account draft visibility, retention, and duplicate/loss behavior unconfirmed.
- Device Hub displayed the approved iPhone 17 Pro and its December expense rows. Scrolling returned `AXError.cannotCompleteWindow`; direct drag and screenshot capture timed out, and the compact-window keyboard attempt returned `noWindowsAvailable`. These are control-bridge failures, not observed app failures. No alternate simulator or service outage was used, and no expense/account/network setting was changed.
- Recommendation: keep E12d and E12c as release-significant acceptance gaps; close E11a, E11d, and E11e with the approved device once Device Hub input works. E11c can be accepted on deterministic expiry plus foreground cleanup, with the absence of a 24-hour observation recorded as a test limitation rather than a product blocker.
- Owner decision (2026-12-04): accepted this disposition. Keep E12c/E12d release-significant; leave E11a/E11d/E11e open for approved-device evidence; treat E11c's missing 24-hour observation as a documented validation limitation while retaining the foreground-cleanup fix.
- Follow-up device attempt after owner decision: Expo P2 passed again (PID 58108, expected cwd, `/status` running). Device Hub provided a live screenshot of the approved iPhone 17 Pro Expenses screen with December rows and Export CSV visible. App-area drag/click still returned `AXError.cannotComplete`; the toolbar remained responsive. Keyboard capture was toggled on only for diagnosis and restored off. No scenario data, account, timezone, or network setting changed; the screenshot was visually inspected but not archived as a scenario artifact, so these cases remain open under section 8.

### Phase C continued investigation (2026-12-04)

- Updated the handoff blocker protocol to require an explicit app-related vs device/environment-related diagnosis before changing app code. Added an Android `Pixel_9` nonzero-timezone boundary check to Phase D and E11a.
- E11a iOS timezone setup: Date & Time exposed a city selector limited to West African cities. Typing `New York` changed only the pending city text; the system timezone remained Greenwich Mean Time. Restored the city field to `Accra`; automatic date/time remained on and simulator Location remained `None`. No device timezone change was applied. E11a stays Partial; run the nonzero-offset check on Android when Phase D starts, then restore its original zone.
- Expo recovery before testing: exactly one listener on 8081, PID 58108, with cwd `cediwise-mobile-app`; `/status` initially failed from the default sandbox context. After the previously approved Metro restart, PID 67984 became the sole listener and the approved local status check returned `packager-status:running`.
- Approved E12c Kong pause/resume was attempted, but no app launch/timing was performed: Device Hub remained on the iPhone Home screen and the UI route did not provide a reliable app-process termination/relaunch control. Kong was unpaused; an initial `docker ps` health snapshot transiently showed `unhealthy`, while the subsequent container health record reported `healthy` with passing Kong checks. Service is restored. E12c remains Partial and needs a measured cold start while Kong is paused; do not count this as an acceptance run.
- No database writes, migrations, volume deletion, remote operations, or Git staging/commit occurred.

### Phase C same-device follow-up (2026-12-05)

- Expo P2 before simulator checks: exactly one listener, PID 67984, on 8081; cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; the required elevated local status request returned `packager-status:running`. The default sandbox could see the listener but its `curl` to 127.0.0.1 was refused; the authorized local status check succeeded outside that network boundary.
- E11d investigation: the approved iPhone 17 Pro Expenses screen initially exposed 282 history items (first 100 in the accessibility tree). Accessibility scrolling and a coordinate scroll did not move the list. A screenshot-based drag from `[1085,1190]` to `[1085,660]` visibly moved the list from Dec 4 to Dec 1. After that gesture, the embedded app subtree disappeared from Device Hub's accessibility tree; subsequent drags failed with `AXError.cannotComplete`. Rebinding, refreshing the accessibility snapshot, and compact-window mode did not restore the embedded tree. The visible scroll proves the first drag reached the app, but the July-to-December continuous scroll and full row verification remain incomplete. This is a Device Hub accessibility/input boundary; no app defect is established from it.
- Same-device recovery: Device Hub's Controls > Home and App Switcher menus remained accessible. The live CediWise App Switcher card was closed using its exposed `Close CediWise` action, then the existing app was reopened from iPhone Spotlight. This restored Home's accessibility tree; no reinstall or alternate simulator was used.
- E12c diagnostic baseline: without pausing Kong or changing the network, a cold app launch showed the splash at 2,363 ms and then displayed usable Home on the next screenshot (about 4.7–4.8 seconds total across the two capture calls). Home showed the saved user's cached values plus the plain-language profile refresh warning and Retry action. This is not the required server-hung measurement; E12c remains Partial. The previously approved Kong pause/resume was already used and was not repeated.
- No expense was added, edited, deleted, or exported in this follow-up; no account, network, timezone, database, service, or app installation data was changed. No new scenario status is promoted to Done. Current Phase C counts remain 3 Done, 6 Partial, 1 Blocked, 1 Not run, and 2 Not supported.

### Phase C simulator connectivity follow-up (2026-12-05)

- Expo P2 before continuing simulator verification: one listener only (PID 67984), cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; the handoff-required local status request returned `packager-status:running`.
- Investigated alternate network-loss controls on the same approved iPhone 17 Pro. Settings search returned no results for both “Airplane Mode” and “Wi-Fi”. Control Center’s Add Controls gallery returned no Airplane Mode control; its visible status reports no cellular signal and Wi-Fi connected. Tapping the Wi-Fi status item dismissed Control Center without changing connectivity. No network toggle was performed.
- Root-cause classification: the missing controls are a simulator/iOS/Device Hub environment limitation, not an app behavior. The offline scenarios therefore have not been exercised; no queued expense, export attempt, or account change was created.
- E12a remains Not run; E12b remains Blocked. E11e remains Partial pending the visible blocked-export state. The previously approved Airplane Mode action could not be executed through this simulator UI, and the one approved Kong pause/resume has already been used; no service interruption was repeated.
- Phase C counts remain: 3 Done, 6 Partial, 1 Blocked, 1 Not run, 2 Not supported. No product code, account, network setting, database row, service, or installation data changed. No migration, remote action, volume deletion, Git staging, commit, or deployment occurred.

### Phase C partial acceptance root-cause review (2026-12-05)

- Scope reviewed: E11a, E11c, E11d, E11e, E12c and E12d. Expo P2 immediately before review verification: one listener (PID 67984), expected mobile-app cwd, `/status` returned `packager-status:running`. Current source, focused tests, and the approved iPhone state were inspected; tests were not rerun because this review made no code change.
- **E11a — environment acceptance gap, no source defect established.** The Expenses route resolves the device's IANA time zone and uses it for month grouping, history queries, month totals and export filters. The month-summary regression test covers Accra and New York edges. The required nonzero-offset rendered-device check was explicitly deferred to Pixel_9 in Phase D, so iOS remains Partial; do not repeat the iOS timezone-setting attempts.
- **E11c — accepted implementation tradeoff; runtime evidence gap.** Export files use a timestamped, app-owned filename, a 24-hour expiry timer, and a foreground/screen-entry sweep for iOS suspension. Focused tests cover cleanup and foreground return. A force-quit prevents in-app cleanup until the next launch, and this run did not observe the full 24-hour interval or provider cleanup in Files. The owner accepted deterministic expiry plus foreground cleanup as the intended guarantee, but handoff section 8 still prevents Done without the remaining device evidence.
- **E11d — Device Hub verification boundary, no list defect established.** The `SectionList` calls `loadMore` near the end; the hook requests cursor pages at the same revision, checks current ownership, deduplicates IDs and advances the cursor. Prior evidence reconciles the 1,268-row / ₵446.47 export with the local DB. One screenshot-based drag moved the visible list from Dec 4 to Dec 1, then the embedded app accessibility subtree disappeared and subsequent gestures failed. The required uninterrupted scroll through July remains unverified; separate export completeness is not a substitute.
- **E11e — offline setup/UI acceptance gap.** The export path checks pending transaction/category writes and cached fallback both before preparation and during the visible disabled-button state; the helper supplies distinct plain-language reasons, with focused Jest coverage. The iPhone simulator exposes neither Airplane Mode nor a Wi-Fi toggle, and the prior one-shot Kong interruption approval is spent. Thus the offline unsynced-write UI has not been reproduced or screenshot-verified; no app failure is established.
- **E12c — hung-service acceptance gap after source remediation.** Startup update policy and saved-session handling now proceed concurrently behind the update-policy gate. The policy check is bounded at eight seconds; the saved-session fallback is triggered at its eight-second deadline, but its native secure-storage read is not independently bounded. Post-login personalization is bounded at 1.5 seconds, and uncached profile vitals at five seconds with a retryable unavailable state. Existing unit coverage exercises the profile timeout, auth epoch/logout races, and update policy. A normal-network cold start reached usable Home in about 4.7–4.8 seconds; it cannot establish the eight-second hung-server result. The approved Kong pause/resume was used earlier and cannot be repeated without new approval. No evidence shows the secure-storage read caused the original 84.7-second result; no auth change is justified without reproduction and owner approval.
- **E12d — data-isolation acceptance gap, no source defect established.** Queues are keyed and validated by user ID; outbox flush checks the active account before loading and before dispatching each queued mutation. Forced sign-out preserves that user's queue/drafts, explicit discard removes that user's data, and existing tests cover per-account storage and cancellation after account switch. The full iPhone A→B→A flow with a queued expense, relaunch and DB duplicate check was not run; source/unit evidence cannot close it.
- All six statuses remain Partial. No source, account, row, service, network or timezone state changed; no migration, remote action, volume deletion, Git staging, commit or deployment occurred.

### Phase D Android device access attempt (2026-12-05)

- User authorized closing the iPhone simulator and opening the documented `Pixel_9` Android emulator. Device Hub showed iPhone 17 Pro as shut down; it was not restarted.
- `emulator -avd Pixel_9` started the documented Android 16 / API 36 image and reported boot complete in 60.4 seconds. At first, `adb devices -l` listed one connected `emulator-5554` and `getprop sys.boot_completed` returned `1`.
- UI access remains blocked: CUA lists Android Studio as running but `cua.getApp("Android Studio")` fails with `cgWindowNotFound`; there is no Android Emulator app/window in the CUA inventory. No shell-driven taps, screenshots, or alternate emulator were used.
- A subsequent ADB call failed to start the local ADB daemon (`could not install *smartsocket* listener: Operation not permitted`). No app UI test or Phase D scenario ran.
- Expo P2 recheck: one listener, PID 67984, on port 8081 with expected mobile-app cwd. `http://127.0.0.1:8081/status` failed to connect, so Metro health is currently not verified. No restart was attempted.
- Phase D status is unchanged: no scenario status advanced. Required next step is restoring CUA access to the already booted Pixel_9 window and a working local ADB/Metro path, then rerunning P2 immediately before the first scenario. No source, database, simulator data, shared service, or remote state was changed; no migration, Git staging, commit, or deployment occurred.

### Phase D access retry (2026-12-05)

- Reopened Android Studio via the installed app path and used its Virtual Device Manager. The existing `Pixel 9` is visibly running Android 16 / API 36; no other listed AVD is running. The Android Studio build (Otter 2025.2.1 Patch 1) marks this AVD's API extension as unsupported and says an update is required. No update was installed.
- CUA can view Android Studio Device Manager, but no direct Pixel_9 screen window is exposed. UI scenarios were not run.
- Rechecked preflight before any test: exactly one process (PID 67984) listens on 8081 with the expected mobile-app cwd, but `/status` refuses the connection. ADB again failed to start because binding its local server socket is denied (`Operation not permitted`). Thus P2 is not healthy and no test was started.
- Required recovery actions are approval to start the local ADB daemon with elevated access and approval to restart the existing local Metro process. Android Studio update is a separate software upgrade and was not attempted.

### Phase D Pixel 9 UI access follow-up (2026-12-05)

- On the already running Pixel 9, Android Studio's Device Manager continues to show Android 16 / API 36 and a running indicator. The app Run/Install action completed, but the IDE did not expose the emulator display. Opening Running Devices showed an empty pane; its launch menu omitted Pixel 9 because it is already running. No alternate emulator was opened and no IDE/device update was applied.
- Sanitized Expo P2 recheck: exactly one listener (PID 78463) on 8081, with cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; the local `/status` request failed. No test was started, and no credentials, environment values, or logs were inspected.
- Phase D scenarios remain unchanged: E13 and E14 have no new UI evidence; E11a's Android timezone check was not run. Device UI access and healthy Metro status are still required before scenario execution. No source, database, app data, shared service, or remote state changed; no migration, Git staging, commit, or deployment occurred.

### Phase D Pixel 9 launch retry (2026-12-05)

- Fresh P2 check found one Expo listener (PID 78463) in the expected mobile-app directory, but the local `/status` request failed. I did not start a Phase D test.
- From Android Studio, retried Run for the already selected Pixel 9. The IDE reported installation completed successfully in 506 ms. Its Running Devices pane remained empty and did not show the app or emulator display, so installation is not counted as a UI launch or scenario pass.
- No credentials, environment values, or logs were inspected. No alternate emulator, IDE update, service restart, data change, migration, remote action, Git staging, commit, or deployment occurred. E13, E14 and E11a statuses remain unchanged.

### Phase D Pixel 9 recovery and sign-in boundary (2026-12-05)

- **P2 before UI validation:** exactly one Expo listener (PID 78463), cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; local `/status` returned HTTP 200 `packager-status:running`. Repeated this same preflight before continuing the local sign-in flow; it passed again.
- **Failure layer:** the earlier sandboxed loopback/ADB failures were environment restrictions. Read-only checks outside that boundary found healthy Metro and one attached Pixel 9. After relaunching the same AVD and refreshing the Android Studio binding, Running Devices exposed Pixel 9. CediWise opened successfully and rendered its welcome/onboarding screens; no Android app crash or build failure was reproduced.
- Android Studio Run had already installed the debug app successfully. Rebuilding was unnecessary: the installed app launched on the documented Pixel 9. No Android Studio, SDK, emulator image or dependency update was applied.
- Reached the development-only local email-code flow. A read-only boolean query confirmed an existing synthetic QA account in the local CediWise database; its identifier was not recorded. The app submitted a local code request to the local inbox. Stopped at the six-digit code entry screen without reading or entering the code, to keep authentication material out of the UI/tool trace. No logs, environment files, credentials or remote services were inspected.
- **Acceptance status:** E13 and E14 remain Blocked because Phase D requires an authenticated expense session, while owner-controlled one-time-code handling is not available within the privacy constraint. E11a's Android timezone case was not started. The app was observed on-screen through CUA; no screenshot artifact was persisted, so this is not scenario completion evidence.
- No app expense/profile rows, simulator settings, shared services, or remote state were changed; the local inbox did receive the requested OTP email. No migration, Git staging, commit, deployment or IDE/tooling upgrade occurred.

### Phase D sign-in and keyboard environment diagnosis (2026-12-05)

- P2 immediately before the Android UI checks: one Expo listener (PID 78463), expected `cediwise-mobile-app` cwd, and HTTP 200 `packager-status:running`.
- **Device/UI access cause resolved:** sandbox loopback and ADB socket restrictions had made healthy local services appear unavailable. Reopening the same Pixel 9 in Android Studio restored its Running Devices view. The already-installed build launched into CediWise; no app crash or rebuild was needed.
- **Local sign-in cause resolved:** the first inbox message predated the current request and its code was rejected. Resending created a new local message. The Pixel OTP sheet shifted after resend; entering digits and submitting in one fast batch raced React state. Using the current field position and submitting after the entry rendered completed sign-in. No user was created; the local database existence check was read-only.
- **Credential handling incident:** one CUA screenshot during OTP entry displayed the one-time code in tool output. The value is not repeated or written to this log. Treat it as exposed to this session; it is single-use and was consumed during sign-in.
- **Android keyboard diagnosis:** `hw.keyboard=yes` makes Android treat the AVD as having a hardware keyboard. The emulator's secure `show_ime_with_hard_keyboard` preference was `0`, and Gboard was in toolbar-only mode. Setting `hw.keyboard=no` alone did not resolve the missing key surface.
- **Verified keyboard fix:** on the same Pixel 9, set secure `show_ime_with_hard_keyboard=1`, then use Gboard's toolbar menu > **Show on-screen keyboard**. The amount keypad and text keyboard became visible; the Note field accepted one synthetic character, which was cleared. Save remained visible. No expense was saved. `hw.keyboard` remains `yes`; the Android preference is currently `1` for continued emulator testing.
- E13's remaining parity flows and E14's TalkBack/large-text flows were not run. E11a's Android timezone check remains not run. No app source, app expense/profile rows, shared services, remote state, migrations, Git index or deployment state changed.

### Phase D Pixel 9 keyboard fix verification (2026-12-05)

- Owner approved a temporary keyboard setting change and same-AVD restart. The AVD was restarted without wiping; Android Studio's edit dialog itself was unavailable because the hardware profile is missing.
- P2 immediately before the successful app UI check: one Expo listener (PID 78463), expected `cediwise-mobile-app` working directory, and `/status` returned `packager-status:running`.
- Read-only diagnosis found Gboard enabled and `show_ime_with_hard_keyboard=0`. Setting `hw.keyboard=no` did not fix the UI. Restored `hw.keyboard=yes`, set the secure preference to `1`, and selected Gboard's **Show on-screen keyboard** command. CUA visibly confirmed the numeric keypad and QWERTY keyboard. A one-character Note-field input test showed focus and accepted the character; it was cleared before leaving the unsaved form. Save stayed visible.
- Current settings: `hw.keyboard=yes`; `show_ime_with_hard_keyboard=1`. Keep the Android preference enabled for Pixel 9 Phase D UI checks. The app source did not need modification; no expense or database row was created. E13's remaining parity flows and E14 accessibility checks remain to be run; E11a Android timezone check remains not run. No source, database, remote state, migration, Git index, or deployment changes occurred.

### Phase D next-flow access retry (2026-12-05)

- Reconfirmed the same Pixel 9 API 36 emulator and CediWise home screen in Android Studio Running Devices. P2 had passed immediately before this UI attempt: a single Expo listener on 8081 in `cediwise-mobile-app`, `/status` returned `packager-status:running`.
- Tried opening the next E13 form from the visible Add expense control. The UI input was routed back to the Android Studio IDE instead of the emulator. Android Studio Connection Assistant reports a mismatch: ADB sees `emulator-5554` in `device` state while Studio marks it `disconnected`. This is a device-control/IDE routing issue; the app remains rendered on the Pixel home screen, so there is no evidence of an app crash.
- No expense was created or changed, and no source, database, shared service, remote state, migration, or Git index was modified. E13 remains blocked for UI interaction; retry by reconnecting/raising the existing Pixel 9 Running Devices window and rerunning P2 immediately before the next touch.


### E13 Android expense parity — Partial (2026-12-05, 09:00–09:10 Accra)

- Expo P2 passed before the add, search, edit, gateway-pause, export and recurring checks: exactly one listener on 8081 (PID 8100), cwd `cediwise-mobile-app`, and `/status` returned `packager-status:running`. The first sandboxed status check refused loopback (`curl: (7)`); the approved read-only check against the same process succeeded. Metro was not restarted.
- Input routing: rebound Android Studio and raised its main window. The initial Add expense tap appeared to leave Home unchanged, but the freshly detached window showed the open add form. A tap in the detached window moved focus to the IDE. Redocking Running Devices and waiting for fresh renders let taps reach the same Pixel 9 API 36, `emulator-5554`. The prior Connection Assistant label did not represent an app crash or loss of the emulator transport. No restart was needed.
- Add and search: the amount keyboard and Note QWERTY appeared with Save expense visible. Entered and cleared a synthetic `T` in Expenses search; the rendered December count changed from 44 to 14 and returned to 44. The blank Add expense form closed without saving. These captures are in the CUA session.
- Edit and recurring: Update, Save and Add stayed visible with their focused fields. The shared dialog shifted up under the status bar, clipping the Edit Expense title and clipping or overlapping the close control in all three dialog captures. The recurring list showed a ₵120 bi-weekly plan at ₵260.00 a month, another ₵1.00 monthly plan, and ₵261.00 total. No form was submitted. See `E13-edit-keyboard-clipped.png`, `E13-recurring-edit-keyboard.png`, `E13-recurring-add-keyboard.png` and `E13-recurring-totals.png`.
- Filtered export: Groceries displayed 3 expenses / ₵130.54. The confirmation showed three matching expenses, GHS, UTC dates and the Groceries filter. The Android Sharesheet displayed one generated CSV; dismissed without choosing a recipient. CSV contents were not inspected. See `E13-filtered-export.png`.
- Sync pill: owner approved one local `supabase_kong_CediWise` pause/resume. During a 45-second pause, two down-drag attempts from the Budget overview yielded no visible refresh or Syncing pill. Ordinary upward swipes later moved the Budget list, but neither pause attempt established that a refresh ran. The gateway resumed, Docker reported `running healthy`, local Auth health responded, and Expenses loaded again. See `E13-budget-no-pill.png`. The Syncing pill check remains inconclusive.
- Remaining E13 cases: sync-pill activation and clearance, failed single save/retry, offline edit/delete and conflict recovery (E1/E2/E6), old-cycle draft on Android (E7), complete recurring keyboard traversal (E8), and filtered CSV content verification. E14 TalkBack/large text was not run; E11a remains Partial from the earlier Accra check and still needs the New York Android month-boundary/UTC CSV proof.
- Evidence: seven valid PNG files in `docs/audits/evidence/expense-phase-d-2026-12-05/`. The first screenshot Save used the pre-existing ChaleLinkUp destination. No new PNG was found there in a recent-file search and the configured destination file retained its prior October timestamp, so there was no confirmed artifact to move. The owner approved temporarily directing Studio screenshots to CediWise. Restoring the original destination/filename hit a CUA timeout; restoration is pending unless a later entry confirms it. No app source, expense rows, migrations, Git index, or remote state changed in this pass.

### Phase D Android dialog fix continuation (2026-12-05)

- Rechecked the same single Metro process (PID 8100, port 8081, `cediwise-mobile-app` cwd); `/status` returned `packager-status:running`.
- Android Studio control remained unavailable on fresh CUA attempts: full app inventory, direct app bind by bundle ID, and direct bind by app name each timed out. The same Pixel 9 control could not be reached, so no device build or visual recheck was possible.
- The focused AppDialog adjustment is present in the already dirty shared component: Android opted-in dialogs no longer subtract the IME height from the modal window maximum or use an absolute keyboard anchor, since Android's dialog viewport resizes with the keyboard. This targets the recorded top clipping. It is not accepted as fixed until visually verified on Pixel 9.
- Checks on current source: `npx tsc --noEmit` passed, focused ESLint on `components/AppDialog.tsx` passed, and `git diff --check` passed. These source checks do not close the rendered defect.
- Studio's screenshot destination restoration is still unverified. No ADB or emulator alternate route was used, and no shared service, app data, or remote state changed.

### Phase D Android edit-sheet keyboard verification (2026-12-05)

- P2 remained healthy before the device interaction: one Expo listener on port 8081 in `cediwise-mobile-app`, with `/status` returning `packager-status:running`.
- On the existing Pixel 9 API 36, the Android expense edit sheet rendered with its title and close control fully visible. Gboard's numeric keypad opened, and after scrolling the form the Update action remained visible above the keyboard. Closed the sheet without submitting; no expense row changed. Screenshot: `docs/audits/evidence/expense-phase-d-2026-12-05/E13-edit-keyboard-rn-modal29.png`.
- The Expenses screen again showed Export CSV anchored at the bottom. This is a visual recheck; the prior final-row clearance and keyboard interaction remain open.
- Android Studio reported severe frame stalls during UI interaction and screenshot capture (including 1.2–4.8-second frame timings and skipped frames). The corrected sheet is visually verified, but E13 is not considered complete while responsiveness and the remaining scenarios are unverified.
- The app already uses Android `StorageAccessFramework` to ask for a folder, create a UTF-8 CSV, and remove an incomplete file after write failure. The pasted export guidance aligns with this implementation; Android folder-save and CSV-content checks remain open.
- Android Studio screenshot settings were restored to `/Users/mac/Documents/Projects/ChaleLinkUp/mobile-app/screenshots/android` with filename `05-event-detail`. No screenshot was saved to the ChaleLinkUp project.
- Remaining E13: syncing pill activation and clearance, failed save/retry, offline edit/delete conflict recovery, old-cycle draft, complete recurring keyboard traversal, and Android File Manager CSV save/content inspection. E14 TalkBack/large-text remains blocked; E11a still needs Android New York month-boundary/UTC CSV proof.

### Phase D resume point — paused for subscription item 22 (2026-12-05)

- The owner confirmed that CediWise has paying card subscribers. Per `docs/features/subscriptions-billing/CODEX_HANDOFF.md`, item 22 now takes priority over the remaining expense work. Resume Phase D after item 22.
- Completed immediately before the priority switch: Android edit keyboard layout and bottom-pinned Export CSV visual checks on Pixel 9 API 36. Evidence: `E13-edit-keyboard-rn-modal29.png`; the form closed without saving or changing a row.
- Phase D remains open: E13 syncing pill, save failure/retry, offline conflict recovery, old-cycle draft, recurring keyboard traversal, Android CSV folder-save/content; E14 accessibility; E11a Android nonzero-timezone boundary.

### Phase D continuation — subscription priority and Docker snapshot (2026-12-05)

- Item 22 remains ahead of the remaining expense checks because the owner confirmed there are paying card subscribers.
- On the Pixel 9 API 36, the Android Studio toolbar's Home control returned the app from Expenses to Home. The existing test rows remain visible. A possible visual issue is present in the Budget header/card spacing; not changed or counted as a Phase D fix.
- Docker read-only inventory: 13 containers (12 active); all 11 `*_CediWise` containers are running, with the database, Kong, Auth, Realtime, Studio, Storage, Analytics and other health checks reported healthy where configured. One 22-hour-old exited `vigilant_snyder` reclaim-space helper is present; it is not a CediWise service. The billing DB is separately running and healthy; it was not queried or changed.
- `docker system df`: Images 15.96 GB total / 5.179 GB reclaimable; Containers 18.75 MB / 12.29 kB reclaimable; Local Volumes 82.46 GB / 3.4 GB reclaimable; Build Cache 1.211 GB / 40.32 MB reclaimable.
- CediWise log byte counts measured without printing log contents: approximately 56.6 MB combined, below the owner's 1 GB deletion threshold. No log was cleared. `supabase_db_CediWise` volume is 78.81 GB and remains attached; no volumes, images, or containers were removed because the remaining candidates are shared or need owner attribution, and the handoff explicitly requires owner approval before any volume removal.

### CediWise services and Pixel 9 restart (2026-12-05)

- Inspected all 11 `*_CediWise` containers. Measured emitted Docker log bytes without printing log contents. Largest was `supabase_db_CediWise` at 84,621,627 bytes (about 80.7 MiB); next was analytics at 37,565,218 bytes (about 35.8 MiB). Every CediWise container was under 1 GB, so none was cleared.
- Restarted `supabase_db_CediWise`; Docker reports `running healthy`.
- Restarted Expo from `cediwise-mobile-app` on port 8081. P2 passes: exactly one listener (PID 22020), expected cwd, and `/status` returned `packager-status:running`.
- Restarted the existing `Pixel_9` AVD without wiping it. ADB reports `emulator-5554` boot complete, and `com.cediwise.app` remains installed. Restored ADB reverse tunnels for 8081 and 54321.
- Android Studio CUA still times out after the emulator restart. Read-only process checks show the existing computer-use service still running, at roughly 30% CPU in the post-restart sample. Swap remains heavily used (12,770.75 MiB of 13,312 MiB), so system memory pressure remains a likely contributor. CUA recovery was not observed. No further emulator UI testing was started.
- No CediWise volumes, app data, migrations, remote state, or unrelated project containers were modified.

### Phase D Pixel 9 footer and dialog recheck (2026-12-05, 10:12–10:27 Accra)

- P2 passed before each device check: exactly one Expo listener on port 8081 (PID 22020), cwd `cediwise-mobile-app`, `/status` returned `packager-status:running`.
- The Android export footer was moved out of the keyboard-avoidance layout and anchored to the Expenses screen root. After navigating away and back, the footer rendered at the bottom above the navigation bar. Opening Search showed Gboard and hid the footer behind/below the IME; closing Gboard restored the footer to the bottom. The list shows 44 expenses / ₵431.51. The final-row scroll clearance is still unverified.
- Android Studio’s screenshot window still saves to `docs/audits/evidence/expense-phase-d-2026-12-05`. The 10:16 dialog capture is `E13-navigation (101).` (PNG, despite the missing extension); it shows the note field and Update while the title and other fields are clipped.
- The latest `AppDialog` candidate was visually checked on the same Pixel 9. With the numeric keyboard open, the title, close control, bucket/category and amount field were visible, while Note and Update were below the keyboard. Scrolling to the note showed Note and Update but clipped the title; scrolling back did not restore the header. The dialog was closed without saving. No expense was created, edited, or deleted; a Delete confirmation opened during input routing and was canceled.
- The dialog keyboard layout remains under investigation. P2 stayed healthy and Metro was not restarted. Screenshot destination restoration to its original ChaleLinkUp path remains pending.
- Docker logs for all 11 CediWise containers totaled 132,674,988 bytes (126.53 MiB), below the 1 GB threshold. No logs or Docker data were removed.

### Phase E simulator startup (2026-12-05)

- Stopped the Pixel 9 emulator in Device Manager, verified its stopped state, and quit Android Studio. Booted the approved iPhone 17 Pro on iOS 26.3.1 in Device Hub.
- P2 passed before launch: one Metro listener on 8081 (PID 47459), cwd `cediwise-mobile-app`, and `/status` returned `packager-status:running` in the in-app browser. Metro was reused.
- Device Hub home-screen input did not open Spotlight, and a home-screen swipe returned `AXError.cannotComplete`. Launched the existing `com.cediwise.app` build on the same iPhone using Xcode's simulator CLI. Visually verified that the bundle loaded and CediWise reached Home with Add expense visible.
- Phase D acceptance gaps and subscription item 22 remain open. No E15–E17 acceptance case was closed by the simulator startup.

### E15 independent standards and spec reviews — Done (2026-12-05)

Two independent read-only reviews compared the expense changes in the current checkout, including relevant untracked source, against `528d9d5e`. Scope included A1 batch handoff, B1 recurring mutations and totals, C1 history pagination/cache/export, shared dialog and keyboard behavior, and the owning database contracts. Findings below were checked against source and remain open. The review did not reproduce them on a device or verify production exposure.

**Standards findings**

| Priority | Finding and source |
| --- | --- |
| P1 | A recurring load can publish previous-account plans after an account switch. The owner check precedes the awaited auto-deactivation write; publishing is unconditional afterward. This path predates the comparison baseline. Recheck owner and request generation before publishing. [Recurring store](../../../cediwise-mobile-app/stores/recurringExpensesStore.ts#L271) |
| P1 | Editing a recurring plan can overwrite a newer version if the store refreshes while the form is open. Submit omits the version shown in the form and the store falls back to its current version. Keep the form's expected version through submission. [Form](../../../cediwise-mobile-app/app/recurring-expenses.tsx#L319) · [Version fallback](../../../cediwise-mobile-app/stores/recurringExpensesStore.ts#L449) |
| P2 | Recurring refresh persists expiry using UTC while totals treat the end date as local. In a negative UTC offset a plan can deactivate before its local end date finishes. Apply the same calendar rule to both paths. [Expiry write](../../../cediwise-mobile-app/stores/recurringExpensesStore.ts#L281) · [Local status](../../../cediwise-mobile-app/utils/recurringHelpers.ts#L93) |
| P2 | Export completeness is checked during preparation and can become stale by confirmation. Also found by the spec review and recorded once below at its higher priority. |

**Spec findings**

| Priority | Finding and source |
| --- | --- |
| P1 | Save All captures the drafts before the handoff waits for an in-progress edit or removal. A stale or removed draft can still post. Read the drafts after acquiring the handoff. [Submission](../../../cediwise-mobile-app/hooks/useBudget.ts#L2245) · [Handoff](../../../cediwise-mobile-app/stores/budgetStore.ts#L520) |
| P1 | A prepared CSV can silently omit a newly unsynced expense. Confirmation and the final callback recheck owner and filters but omit the pending-write and cache checks. Recheck current completeness before sharing or saving. [Prepare and confirm](../../../cediwise-mobile-app/app/expenses.tsx#L260) |
| P1 | Android can still write the CSV if export authorization or snapshot validity changes during async file creation. Repeat the check immediately before writing inside the cleanup block. [Android export](../../../cediwise-mobile-app/utils/expenseHistoryExport.ts#L157) |
| P2 | A failed initial recurring read can show ₵0.00 and “No Recurring Expenses.” The route does not render the store's read error. Distinguish failed initial fetch from an empty result. [Route state](../../../cediwise-mobile-app/app/recurring-expenses.tsx#L117) · [Empty state](../../../cediwise-mobile-app/app/recurring-expenses.tsx#L569) |
| P2 | Recurring UTC/local-day mismatch. Also found by the standards review and recorded above. |

All seven unique findings are recorded for follow-up. The account-switch and Android export paths block privacy sign-off. Approval is required before changes to the account and export access checks. E15 is complete as a review. A1.4, B1.4 and C1.4 remain open.

### E16 local database suites and owner isolation — Done (2026-12-05)

- P2 passed before each suite. One Metro listener on 8081 (PID 47459), cwd `cediwise-mobile-app`, status `packager-status:running`.
- CLI 3.4.0 rejected the explicit stack flag on the installed backend. Retried using the repository's configured local stack. Both successful runs identified `127.0.0.1:54322` as the target.
- `supabase test db supabase/tests/budget_edit_conflict.test.sql` passed 20/20. Added three rollback-only assertions with existing synthetic identities. User B could neither read nor directly delete user A's row, and the mutation API refused the delete. Existing checks covered edit refusal and confirmed that the owner's row remained until the owner's valid delete.
- `supabase test db supabase/tests/budget_history_api.test.sql` passed 191/191. The suite also verifies that a foreign mutation is refused and the row stays visible to its owner.
- Both suites roll back fixture changes. No migration or hosted database operation ran.

### E17 acceptance matrix and current state — Done (2026-12-05)

- Added one status per in-scope scenario to the [plan matrix](IMPLEMENTATION_PLAN.md#phase-e-acceptance-matrix-2026-12-05) and restored missing Phase F–H rows in this ledger. Follow-on areas remain separately tracked here.
- Updated [current state](CURRENT_STATE.md) with the verified iOS export and local database results. Retained A1.4, B1.4 and C1.4 as open and documented the remaining evidence gaps and source findings.
- Verified 41 expense scenario IDs in the matrix, all 62 handoff IDs in the ledger, and 58 named ledger evidence paths. Items 1–20: 10 Done (one with unsupported behavior recorded), 6 Partial, 1 Blocked and 3 Not run. Open items: 5, 7, 9, 11–14 and 18–20. The completed iOS evidence for E7 and E9 is retained separately from the broader work items.

### Section 6 rank 1 — local dashboard UI retest (2026-12-06)

- **Partial:** the local dashboard session remains authenticated as Admin. Retried the root page from the browser; it still displays “Something went wrong.” Browser console identifies `PrimaryKpisCards` → `getCachedAuthUsers` → Supabase Auth Admin `listUsers`, returning `AuthApiError: Database error finding users`.
- The local GoTrue health endpoint responds with its version JSON. A read-only Docker retry succeeded: Auth logs show `/admin/users` returns HTTP 500 because the Go `Scan` fails on NULL `auth.users.confirmation_token`. Read-only local SQL found 42 Auth users, 25 with NULL `confirmation_token`, and 25 with NULL `recovery_token`; the seeded local admin has non-NULL `confirmation_token`. The column is nullable with no default. Initial Docker inspection was denied by the sandbox; the retry obtained read-only access. No service, auth, schema, or access-control changes were made.
- No Jest or database suite was run. Expo remains stopped. The visible dashboard screenshot confirms the error state; no screenshot file was saved.

### Section 6 rank 1 — local Auth repair and dashboard recovery (2026-12-06)

- User approved a local-only repair after the Auth logs identified NULL string fields causing GoTrue's `/admin/users` scan to fail. Backed up affected row IDs and field values before each transaction to `/private/tmp/cediwise-auth-null-token-backup-20261206-76871.csv` and `/private/tmp/cediwise-auth-email-change-backup-20261206-79566.csv`.
- Updated 25 rows: first `confirmation_token` and `recovery_token`, then `email_change` and `email_change_token_new`, setting only those NULL values to empty strings. Each transaction guarded the affected-row count and verified no NULL remained in the targeted fields.
- Reloaded `http://127.0.0.1:3000/`. The dashboard rendered its KPI cards, subscription overview, charts and recent activity under the local Admin session. This verifies the local UI failure is fixed. It does not complete the broader rank 1 server-action authorization review. No source code, migration or hosted state changed; Expo remains stopped.

### Section 6 rank 7 — SME VAT, sync and OCR source review (2026-12-06)

- **Partial:** Read the SME current state, improvements and implementation plan, then rechecked `vatEngine`, SME store/sync, and batch receipt flow against current source. VAT extraction still uses a cent-rounded 1/6 inclusive fraction. GRA's current public guidance confirms the combined 20% rate, while its public registration-threshold summary still says goods-only; the reproduced Act 1177 text applies the GH₵750,000 threshold to taxable goods and services. The UI uses recorded sales as an estimate and does not classify taxable/exempt/zero-rated supplies or all special registration cases. No tax logic was changed; specialist review remains open.
- Source review found per-user queue keys, active-session/auth-generation guards, per-user mutation serialization, account-scoped hydration and partial batch-save retention. Account-switch, offline/conflict recovery and multi-receipt OCR partial-failure/retry are not validated on device. No automated tests were run because Expo remains stopped; no OCR provider request, database write or remote operation occurred.

### Section 6 ranks 1–2 — local source and test pass (2026-12-06)

- **R1 Partial:** Rechecked all dashboard `use server` modules: each exported privileged action reaches an admin guard before privileged access; no `/api/**/route.ts` handlers exist. Added an invalid-session rejection case and missing tax-config list/create denial cases. Dashboard auth/config tests pass (72); an optimized build compiled, and static client chunks contain neither `SUPABASE_SERVICE_ROLE_KEY` nor `service_role` strings. Live signed-out/ordinary-user/admin requests remain unverified. The build loaded `cediwise-dashboard/.env.local` with a hosted Supabase URL and attempted a read during static generation; DNS blocked it before a response. The local Supabase API was not running at `127.0.0.1:54321`; no hosted response or write occurred. Expo remains stopped.
- **R2 Partial:** Rechecked official GRA/SSNIT rates and fixed cent-rounding order across the mobile shared calculator, literacy calculator, and website calculator. Added band-edge and decimal parity expectations; mobile calculator/taxSync suites pass (68 tests), web tax calculator tests pass (8). Existing taxSync tests cover malformed and stale cache behavior. This does not verify the hosted admin-config runtime, historical payroll calculations (no period selector), or device behavior. The GRA 2024 notice's annual widths sum to GH¢605,000 but its top threshold is GH¢600,000; clarify that published conflict before adding pre-September 2026 rates. Sources: GRA PAYE page (2026 bands, effective 2026-09-01), GRA 2024 amendments notice, and SSNIT 2026 minimum/maximum insurable earnings notice.

### Section 6 ranks 1–2 and approved tax-source draft flow — 2026-12-06

- **Rank 1 live local check:** The in-app browser admin session loaded the local tax configuration page. Local Supabase Studio showed the same seeded `admin.local@example.test` account. Created synthetic `rank1-test-nonadmin@example.test` in the local Auth stack; its login to the local dashboard reached the explicit “You do not have admin access” denial. The synthetic account remains in local Auth for repeat testing. No hosted account or data was touched. Signed-out live denial and other high-risk actions remain represented by server-action tests, not separate browser sessions.
- **Rank 2 source and rounding:** Rechecked GRA 2026 monthly resident PAYE bands and effective date, plus SSNIT's official 2026 insurable-earnings notice. Corrected cent-tie rounding consistently in mobile, literacy, and website calculators and added tie cases. SSNIT contribution figures are GH¢9,315.00 maximum and GH¢79.40 minimum; the minimum earnings and contribution values are preserved for review only and do not add an unapproved calculator floor.
- **Authorized-source scraper:** Added a fixed-source GRA/SSNIT preview action behind the admin guard, PDF text extraction via pinned `pdfjs-dist`, size/time/redirect bounds, strict table and notice checks, SHA-256 and retrieval-time provenance, explicit preview-to-form apply, and ordinary draft-only persistence. Changed imported source-backed values clear the attached evidence. No scraper action activates a rule. Added the additive provenance migration and pgTAP privilege/shape checks; migration is drafted, not applied.
- **Verification:** Dashboard focused tests 39/39, mobile PAYE/taxSync tests 74/74, web tax tests 11/11, dashboard `tsc --noEmit`, and scoped ESLint passed. The local in-app browser and a direct scraper invocation both returned `fetch failed`, so live scraping, PDF extraction, and draft persistence remain unverified. No tax draft was saved and no migration was applied. Local database showed 43 Auth users after the approved synthetic test user was added.
- **Blockers/solutions:** Allow outbound HTTPS to the fixed GRA/SSNIT hosts or run the preview where that access exists; then separately authorize applying the drafted migration to local Docker and repeat fetch → preview → save-draft. Local `ADMIN_EMAILS` and `ADMIN_USER_IDS` are both configured while unconfirmed signup is enabled; prefer the seeded `admin_users` entry or stable user-ID allowlist for local admin verification. These environment settings were not changed. Sol's independent read-only review completed and confirmed the calculator parity, fail-closed source validation, and preview invalidation fixes. It also noted that the SSNIT listing parser relies on category-page ordering and that source evidence is a submitted snapshot, not server-attested proof.

### Tax source parser moved to Supabase Edge Function — 2026-12-06

- Moved official-source fetch, GRA/SSNIT parsers, bounded PDF extraction, hashing, and preview assembly to `supabase/functions/tax-source-preview/`.
- The dashboard Server Action retains its per-request admin guard and invokes the function with the server-only service-role client. The Edge Function separately requires matching service-role bearer and `apikey` values. No service key is sent to the browser, and the function does not write to the database.
- Parser response types are shared from `supabase/functions/_shared/`; the dashboard continues to own preview, edit, and draft UI/persistence. After the caller is first deployed, parser/source changes can ship by deploying only `tax-source-preview`.
- Verification: focused parser, handler-credential, and dashboard-action authorization tests pass (26); dashboard `tsc --noEmit` and scoped ESLint pass. The in-app admin UI reached the local Edge Function, which returned `name resolution failed` for an official source host. The Deno build, PDF extraction, successful preview, and draft save remain unverified. No function was deployed, no migration was applied, and no tax draft was saved.
- Deployment note: this wiring change requires a one-time dashboard deployment along with the function. Later parser/source-only updates do not require dashboard deployment.

### Local event-log cleanup and Section 6 rank 3 — 2026-12-07

- Cleared all rows from the nine local Supabase `_analytics.log_events_*` tables in one transaction after archiving them. Post-commit counts were zero for all nine tables; their combined relation size fell from 221,745,602,560 bytes to 589,824 bytes. This affected only the local Docker database.
- Recovery archive: `/private/tmp/cediwise-log-events-archive-20261207.dump` (15,969,222,216 bytes; SHA-256 `18ea7a5e78e3a5c93c8f80c09111bca6b8416814daeb2a04ceb42224907e549f`). `pg_restore --list` confirmed nine intended table-data entries, and a full `pg_restore --data-only --file=/dev/null` decode completed successfully. Restore table data only while local writers are stopped with `cat /private/tmp/cediwise-log-events-archive-20261207.dump | docker exec -i supabase_db_CediWise pg_restore --data-only --single-transaction --exit-on-error -U postgres -d _supabase`.
- Stopped the local Supabase Analytics and Vector containers to prevent renewed ingestion. No recurring cleanup job was installed. Host free space increased from 31 GiB to 142 GiB; Docker.raw allocated size decreased from about 229 GiB to about 118 GiB.
- The owner confirmed expense reminders must be suppressed when the account preference cannot be read. Added a strict profile-read helper and regression cases for read errors, a missing profile, and explicit consent. Focused `reminderScheduleLogic.test.ts` passed 7/7 and mobile `npx tsc --noEmit` passed.
- The simulator's development client initially could not connect. Starting Metro with only `EXPO_PUBLIC_*` settings from `.env.development.local`, `EXPO_NO_DOTENV=1`, and a temporary private-LAN listener on port 8083 resolved it; the local app loaded and used the local Supabase URL. The listener was stopped after testing, and a follow-up check confirmed port 8083 was closed.
- On iPhone 17 Pro, denying the notification permission prompt produced the expected “Couldn’t enable” result and device Settings guidance. iOS notification permission was briefly enabled to verify the app's off state, then restored to its prior denied state. The synthetic local profile had no `N-REMINDER` value, which the read-only local check confirmed; the source treats missing consent as opted out. The app had incorrectly said reminders were scheduled while off, so the profile copy now clearly says reminders are off; the refreshed simulator screen confirmed the new copy.
- Focused `reminderScheduleLogic.test.ts` passed 7/7 after the UI correction, and mobile `npx tsc --noEmit` passed. Offline/cold-start preference-read failure and successful opt-in scheduling were not completed. The opt-in path also requests an Expo push token, so it was not triggered without authorization to transmit that simulator token to Expo. No hosted database or service was accessed.

### Section 6 rank 3 retry — 2026-12-07

- **Partial:** Followed the handoff P2 check: exactly one Expo listener (PID 20353) on port 8081, cwd `cediwise-mobile-app`; `curl -s localhost:8081/status` returned `packager-status:running`. The iPhone 17 Pro initially retained a stale 8083 dev-server URL; using the Expo development-client launcher and selecting the handoff LAN URL `http://192.168.1.230:8081` restored the local app. The developer menu then showed it connected to that 8081 URL.
- Signed into the existing local `iosfix.qa3@example.test` test account using the local Mailpit code inbox. On the first Home visit, selected **Not now** for optional expense reminders. Profile & Settings displayed “Expense reminders are off” and “System permission: Off”; read-only local SQL returned `notification_preferences = {}` for this profile. No reminder opt-in or Expo push-token request was triggered. The observed UI screenshot was not saved as a repository evidence file.
- Offline/cold-start verification remains blocked. The handoff's route requires stopping `supabase_kong_CediWise`; the approval reviewer rejected that service-affecting mutation because the retry request did not explicitly approve this exact container shutdown. The rejection was not bypassed. Follow-up read-only Docker check confirmed Kong and Postgres remained healthy; Analytics and Vector were already exited, so the Section 8 requirement that CediWise containers be running is also unmet. Neither container state nor network/privacy settings were changed in this retry.
- No source, schema, or hosted changes occurred in this retry. Rank 3 remains Partial pending Section 8 readiness and explicit approval for the local Kong pause needed to reproduce the failed-read/offline cold-start path. Successful opt-in scheduling remains untested because it requests an Expo push token.

### Section 6 rank 3 consent-read fix — 2026-12-07

- **Cause found:** On app startup, `initNotificationSystem` returned as soon as `getNotificationsEnabled` saw an absent/failed account preference read. That skipped `scheduleExpenseReminders`, where the existing fail-closed path cancels already queued OS-level expense reminders. The prior helper-only tests did not cover this startup call order.
- **Fix:** Startup now checks iOS/Android notification permission, then always asks the scheduler to evaluate account consent. Missing consent or a failed profile read therefore reaches the cancellation path; Expo token refresh runs only after scheduling succeeds.
- **Regression checks:** Added service integration coverage for a failed startup profile read with an already queued reminder (it is cancelled and none are scheduled), plus explicit opt-in scheduling twice (exactly two weekly slots are registered once). Focused suites passed: 2 suites / 9 tests, including the existing consent-helper cases. Scoped ESLint passed; mobile `npx tsc --noEmit` completed without diagnostics.
- **Simulator retry:** Rechecked P2 before verification: one Metro listener on 8081 and `/status` returned `packager-status:running`. With local Kong stopped, tapped **Refresh notification setup** in Profile & Settings. The app showed “Couldn't refresh notifications” and changed the next-reminder text to “unavailable,” matching the fail-closed cancellation path. This exercised the offline read failure while the app was foregrounded; it was not a cold launch. Kong was restarted and verified healthy.
- **Opt-in/cleanup:** With authorization, enabled Push alerts through the UI. The card showed Monday/Thursday reminders scheduled and permission Allowed. Read-only local SQL confirmed `N-REMINDER=true` and one active push-device row; the Expo push token was obtained/stored as part of registration, but no push message was sent. Then opted out through the UI and turned iOS **Allow Notifications** back off. Final read-only local SQL showed `N-REMINDER=false`, zero active push-device rows (one inactive row retained); the token value was not read. Analytics and Vector remain stopped as part of the earlier log-ingestion containment.
- **Status:** The startup consent-read bug is fixed and covered by integration tests. Rank 3 remains **Partial** only for a true cold-launch observation: Device Hub left the app process running, `simctl terminate` reported no matching process, and the follow-up `simctl listapps` call could not connect to CoreSimulator. The offline UI refresh path, consent opt-in/opt-out, local token deactivation, and restoration of iOS permission to Off were observed. No hosted DB/service, schema, migration, or deployment was touched.

### Section 6 rank 3 cold-start retry and cleanup correction — 2026-12-07

- **CoreSimulator access recovered:** `simctl listapps` identified the installed app as `com.cediwise.app`; terminating and launching that exact bundle succeeded. This supersedes the prior note that Device Hub prevented process termination.
- **Cold offline launch:** With local Kong stopped, a true terminated-process launch remained on the CediWise splash screen. After Kong was restored, the app reached Home and showed stale profile/Vault data and refresh errors. The splash alone does not show whether notification setup ran: `AuthContext.loadUser` reads the stored user locally, and `AppShell` invokes `initNotificationSystem` when the user ID changes. However, this build has no local diagnostic event for consent-read failure or cancellation, and the simulator UI did not expose the OS pending-reminder list, so I could not directly confirm cold-boot cancellation on-device. The source regression test covers that call path.
- **Test-account cleanup correction:** The iOS permission screen was restored to **Allow Notifications Off**. A local read-only SQL check then caught that the synthetic account still had `N-REMINDER=true` and one active push-device row even though the profile screen said reminders were off (the screen reflected denied iOS permission). Cleared consent and deactivated the test token in one local-only transaction. Follow-up SQL confirmed `N-REMINDER=false`, zero active push-device rows, and one inactive row retained; the token value was not read. No push was sent and no hosted service was touched.
- **Current evidence/status:** Startup cancellation on failed consent reads is covered by the 2-suite / 9-test integration run, and the foreground offline refresh failure was observed. The true cold offline launch was performed, but the resulting OS reminder-cancellation state was not directly observable. Rank 3 remains **Partial** pending direct cold-boot device evidence; the next check should inspect pending OS reminders or add bounded local diagnostic visibility for the consent-read/cancel result, then repeat the cold offline launch. Analytics and Vector remain stopped. Kong was last observed healthy after restoration; a fresh Docker status query was unavailable because the Docker socket denied access in this check.

### Section 6 rank 4 — budget cycle and Savings rollover source review — Partial (2026-12-07)
- Expo preflight: one listener PID 20353 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; `curl -sS --max-time 3 localhost:8081/status` failed with connection refused. No test or simulator run was started.
- Did: rechecked the budget feature state, improvement plan, A3 requirements, app bootstrap, cycle-creation hook, vault initialization/backfill, budget history API, versioned transaction mutation path, existing idempotency tests, and current migrations.
- Findings: Budget history uses revision-bound page reads, and transaction mutation code carries `expected_version` and handles conflict receipts. Those existing paths were not retested in this run. Savings backfill runs during authenticated vault initialization and considers ended, non-latest cycles with revision-bound exact totals; it has a repeated-initialization test. It is not a date-triggered cycle transition. The latest cycle is excluded from backfill, while new cycles are created only after the Budget UI action. Existing cycle creation uses the full monthly disposable income without the confirmed inclusive-day/30.44 proration. Current `budget_cycles` has a unique `(user_id,start_date,end_date)` constraint, but no persisted source-cycle transition key/atomic cycle-plus-category creation path was found.
- Proposed solution: implement sequential catch-up from app-open/reconnect using deterministic next-cycle dates and a server-atomic, owner-checked, idempotent transition that creates the cycle/categories and reconciles the positive prorated surplus to Savings; preserve no-deficit-carry semantics. Add boundary, 14-day/monthly, zero/positive/negative, duplicate delivery, missed-cycle, partial-failure, no-Savings-category, and concurrent-resume tests. This requires an approved schema/API design and local migration/integration verification before device validation.
- Changed files: `docs/features/expense-management/CODEX_LOG.md` and `docs/features/budget-tracking/CURRENT_STATE.md` only. No app source, migration, database, or hosted service changed.
- Tests/device/database: not run because required Expo `/status` preflight failed; no DB writes or remote access.
- Left over: owner approval for the schema/API design and local migration/test workflow; restore a healthy single Metro instance before mobile testing. Existing Rank 4 history/conflict coverage still needs its own current-source and runtime reconciliation before the whole rank can be marked complete.

### Section 6 rank 4 implementation and local verification — Partial (2026-12-07)

- **Implemented:** Added the owner-checked `advance_due_budget_cycles` RPC. It uses the Africa/Accra date boundary, advances missed cycles sequentially, prorates today’s saved income across each cycle’s inclusive days using 30.44 days/month, subtracts exact transaction totals before rounding Savings to cents, clones categories in parent-first order, and records a private idempotency receipt. Existing rollover deposits and Savings snapshots remain unchanged. New cycle inserts are serialized and checked for overlaps; same-ID upserts used by payday edits retain their existing path.
- **Client lifecycle:** Startup, foreground and reconnect attempt rollover after queued mutations, durable batch drafts and unresolved expense conflicts are clear. Readiness is rechecked between server batches; user changes abort follow-up work. A rollover failure is reported separately and does not block normal budget hydration or SME refresh. The app refreshes Budget and Vault after the RPC and selects the cycle covering today in Accra.
- **User decisions:** Catch-up uses current saved income for each missed cycle. Late expenses keep the previously recorded close-time Savings amount.
- **Local migrations:** Verified target `127.0.0.1:54322`. Applied `20261206120000_tax_config_source_evidence.sql` (previously approved and pending), `20261207153000_budget_cycle_auto_rollover.sql`, and two local forward fixes (`20261207161500_budget_cycle_auto_rollover_fix.sql`, `20261207162500_budget_cycle_overlap_trigger_context.sql`). The initial `migration up` stopped without writes because the local history contains the `99999999999999` baseline; rerun used `--include-all` after confirming only the approved pending files were listed. No hosted migration or production access occurred.
- **Database verification:** 233 pgTAP assertions passed across auto-rollover, budget-history API, edit-conflict, and tax-source evidence tests. The new rollover suite covers exact fractional-cent surplus, parent/child category cloning, replay, late expenses, existing legacy Savings preservation, anon/foreign-owner protection, same-ID payday upsert compatibility, and >24-cycle catch-up across a saved future cycle.
- **Mobile verification:** Final focused run passed 8 Jest suites / 136 tests for Vault initialization, budget sync, logout races, expense-conflict storage, proration, Vault rounding, current-cycle selection and rollover-service batching/coalescing. `npx tsc --noEmit --pretty false` passed. Existing budget history and edit-conflict database suites passed, but no two-device runtime path was exercised.
- **Device/runtime:** Device Hub on iPhone 17 Pro iOS 26.3.1 verified Home → Profile → Back → Home → Budget and rendered the current 25 Nov–24 Dec cycle. A UI screenshot was captured in the session. The previous apparent navigation failure came from simulator-control timing/coordinate interaction; retrying after the transition completed worked. The cycle had not reached its end date, so the automatic due-cycle rollover itself remains unverified on-device and Rank 4 stays **Partial**. `xcrun simctl` from the command shell still fails to connect to CoreSimulatorService, although Device Hub input works. Metro was confirmed listening on 8081 before mobile tests. No production or hosted data was changed.

### Section 6 rank 5 implementation and local verification — Partial (2026-12-07)

- **Permission-off behavior:** Removed static SMS permissions from the Expo app declaration. The config plugin now removes any app-level SMS permission entries, emits `tools:node="remove"` markers for dependency-injected `READ_SMS` / `RECEIVE_SMS`, and omits the MoMo broadcast receiver while `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT` is off. Flag-on local builds restore the two permissions and receiver. The checked-in EAS profiles remain off.
- **App behavior:** Runtime Android permission checks and requests fail closed when the build flag is off. The Android tracking toggle and inbox scanning/deep-link action are gated; copy reflects paste-only import. Paste-and-review stays available. Automatic capture remains disabled by the independent `ANDROID_AUTOMATIC_CAPTURE_ENABLED` gate.
- **Account ownership:** The SMS client verifies the refreshed session's user ID against the initiating user before upload. If the account changed while payloads were being prepared, it cancels before sending a request. No schema or hosted data changed.
- **Verification:** Seven focused mobile Jest suites passed (102 tests), including flag-off permission denial, enabled local permission request, manifest-plugin modes, account mismatch cancellation, review/queue and parser coverage. Mobile `npx tsc --noEmit --pretty false` passed.
- **Remaining:** No fresh prebuild/Gradle merged-manifest inspection, installed-device permission/scan/review journey, or local SMS API/database E2E was run. Existing generated Android files may remain stale until native regeneration. Rank 5 is Partial, and EAS live-import remains off. The existing privacy-copy mismatch describing 180-day raw SMS retention remains open for a separate review.

### Section 6 rank 6 debt payment integrity fixes — Partial (2026-12-07)

- Fixed the payment dispatcher to call the atomic record/void RPCs, reject legacy balance snapshots safely, preserve account ownership across async actions, and settle terminal failures in both active state and durable caches before queue removal.
- Added same-debt/outbox prerequisite ordering, exact pesewa validation, duplicate-submit locking, refresh snapshot/queue generation checks, budget aggregate invalidation, and reachable closed-debt payment history. Principal-only payoff estimates remain clearly labelled; interest and fees were not introduced.
- Fixed terminal settlement replay so refusing one payment reapplies later queued same-debt intents from the confirmed balance; a confirmed server-side void remains voided and its linked expense stays at zero. Successful background sync now reloads the authoritative ledger before queue removal, and keeps the intent queued if that snapshot cannot be durably saved. Direct optimistic completion no longer overwrites the refreshed payment snapshot.
- Focused mobile Jest validation passed 5 suites / 89 tests; `npx tsc --noEmit` and scoped `git diff --check` passed. The rollback-wrapped local debt payment pgTAP file passed all 22 assertions and ended with `ROLLBACK`.
- Device payment/retry/void E2E remains unverified: the iPhone 17 Pro simulator is booted, but Metro at 127.0.0.1:8081 is not listening (left closed per the earlier request), so the active bundle's Supabase target could not be confirmed. The dev env file points to local Supabase; runtime evidence is missing. Hosted behavior was not tested; no hosted writes or migrations were made. Rank 6 remains Partial pending a simulator journey launched with a confirmed local backend.

## iOS re-verification — 2026-12-07

Scope: iOS simulator only (iPhone 17 Pro), local Docker DB, qa2 and qa3 synthetic accounts. Evidence and summary: `docs/audits/evidence/expense-ios-verify-2026-12-07/` (`VERIFY.md`). Android is delegated for E1a, E1b, E2a, E2b and the sign-out checks.

### Checks run
- Expo: one Metro listener on 8081 (pid 20353, cwd `cediwise-mobile-app`), `/status` running.
- `npx tsc --noEmit`: no errors. `npx jest`: 201 suites, 1859 tests pass.
- `supabase test db`: `budget_edit_conflict` 20 pass; `budget_history_api` 191 pass.
- Items 1, 2: mutation check in a scratch copy. Breaking the refused-delete check fails 1 test; breaking the conflict branch fails 1 test. Real code passes.
- E3, E6, E10a, E11b, E18a–d: device runs with screenshots and DB checks (see ledger evidence paths).

### Findings
- **X1 — first "Use mine" fails after a server change.** Reproduced: DB row bumped to version 3 while the app held version 2. "Use mine" showed "This expense changed elsewhere … Budget state changed while saving; reload the latest state and retry." and wrote nothing. The second attempt succeeded (version 4). Open: why the first attempt sends a stale expected version; whether the error also occurs with a non-conflict edit. Not fixed in this pass.
- **X2 — export preview shares after downgrade until a foreground refresh.** Reproduced: preview open, DB set to free, Share CSV pressed without backgrounding the app: share sheet opened with 1268 rows. After HOME and relaunch, Share CSV did not share and the preview cleared. Open: tier refresh should run on preview confirm, not only on foreground. Not fixed in this pass.

### Decisions and state
- Ledger statuses updated for E3, E11b, E18a–c (Done); E6, E10a, E18d, items 1, 2, 6, 10 (Partial); E1a, E1b, E2a, E2b, E4a–c, E10c, item 4 (Not run). E1a, E1b, E2a, E2b and item 4 are delegated to Android.
- qa2 subscription restored to SME trial (ends 2027-01-01). The E3 test note was restored to its original text.

### E18d downgrade between preview and confirm — Done (2026-12-07)
- Expo: one Metro listener on 8081 (cwd `cediwise-mobile-app`), status running.
- Did: confirm re-reads the entitlement from the server before sharing; cached tier only as fallback when no fresh tier can be read. Device: preview open on trial, DB downgraded, Share CSV with no foreground → upgrade sheet, no share. Regression: trial restored, share still opens with 1268 rows.
- Changed files: `app/expenses.tsx`, `contexts/TierContext.tsx`, `utils/expenseExportEntitlement.ts`; tests `utils/__tests__/expenseExportConfirm.test.ts`.
- Tests: `expenseExportConfirm` 3 tests (failed before, passes after); full Jest 205 suites / 1869 tests; tsc clean.
- Device / database evidence: `docs/audits/evidence/expense-ios-verify-2026-12-07/` (X2 screenshots, VERIFY.md).
- Not verified: Android export path; the Export button's "Paid" label still lags until a tier refresh (cosmetic, the share is gated).
- Left over / cleanup: qa2 subscription left on SME trial (ends 2027-01-01).

## iOS second pass — conflict, keyboard, E10a, E4 (2026-12-07)

Scope: iOS simulator (iPhone 17 Pro), local Docker DB, qa2. Evidence and details: `docs/audits/evidence/expense-ios-verify-2026-12-07/VERIFY.md` (section "Second pass"). Android delegated for E1a, E1b, E2a, E2b.

- **Item 1 / E6 Keep theirs, keyboard closed — passed** on the sync-time conflict route. Server value kept, list full height (44 · ₵431.51). Test row restored to `PA-C-E10-quarterly` (v46). The offline edit-then-delete path of item 1 was not re-run.
- **Item 2 / keyboard-open conflict — not reachable.** The conflict dialog removes the keyboard and nothing can be focused behind it. Not recorded as passed.
- **E10a / item 10 — re-checked.** ₵261.02 on Home matches DB active plans. Status unchanged (Partial): quarterly ended, skip and due-day not re-run.
- **E4c — Partial.** Sign-out warning with one unsynced expense verified; Stay signed in kept the queue; the row flushed after Kong restart. Forced sign-out and account isolation not run: the only path with queued data is "Sign out and delete", which needs the user's OK.
- **E4a, E4b — Not run** (not attempted this pass).
- **E1a, E1b, E2a, E2b — Not run on iOS.** Kong stop makes writes queue on iOS, so these could be run on iOS if the user wants. Decision left open.
- **Side effect:** qa2 has a new synced test expense (₵0.01, Groceries, 7 Dec). December totals are now 45 / ₵431.52. Needs the user's OK to remove.
- **Environment:** PostgREST pool saturation caused a 504 and a stuck save. `supabase_rest_CediWise` was restarted (local only). `supabase_kong_CediWise` was stopped briefly and restarted.

- **Cleanup 2026-12-07:** with user approval, the synced ₵0.01 test expense was deleted in the app. qa2 December is back to 44 / ₵431.51. E4c isolation is still not run: it needs the qa3 sign-in and a new queued test row for the sign-out-and-delete branch.

## Offline and failed-write pass — E1a/E1b/E2a/E2b (iOS, 2026-12-07)

- **E1b — passed (DB).** Offline edit then delete on PA-E1B-1207 queued and flushed on relaunch; row absent. No prompt seen on Home; the Expenses screen was not re-checked.
- **E2a — partial.** Failed Use mine showed a visible error and left the server unchanged (v4). The retry saved once (v5). Not confirmed: the conflict stayed visible after the failure. The dialog closed and the list went blank under the offline banner.
- **E1a — not run this pass.**
- **E2b — not completed; finding.** An online delete with a stale local row (server v2 vs app v1) applied silently with no conflict prompt. The server's newer edit was deleted. Needs investigation before E2b can run.
- Evidence and details: `docs/audits/evidence/expense-ios-verify-2026-12-07/VERIFY.md` ("Offline and failed-write pass").

## Home totals flicker — fixed (2026-12-07)

- **Symptom:** after relaunch, Flexible left and Spent blanked to "—" for 1–2 s, then returned; TAXES shifted.
- **Cause:** the aggregate sync effect re-marked cycle totals `stale` on each run; Home only displayed `exact`/`empty` totals.
- **Fix:** `isBudgetAggregateDisplayable` keeps same-revision stale totals visible; `useBudget` uses it. Test: `utils/__tests__/budgetAggregateStaleDisplay.test.ts`.
- **Verified:** device recording after fix shows stable values across 4.5 s. Budget aggregate/hooks suites pass.
- **Open:** offline cold start still shows "—" for both figures.
- **E2b:** online delete applied without a conflict; root cause not yet confirmed (see VERIFY.md). E1a not completed this pass.

## Launch splash timing (2026-12-07)

- **Cause:** the animated launch overlay starts only after JS runs; the dev bundle takes ~9–12 s to evaluate, and the app tree mounted in the same pass as the overlay.
- **Change:** `launchMountGate` mounts the app tree only after the overlay paints. Test: `utils/__tests__/launchMountGate.test.ts`.
- **Device:** Home at ~14.5 s (was ~21.9 s). The CediWise → CW morph now shows; the zoom and fade do not yet (the overlay disappears ~0.6 s into the morph; cause not yet identified).
- **Open:** measure a release build for the real load time; find what removes the overlay early.

- **Early overlay removal — cause:** Reduce Motion was ON in the simulator; the reduced branch ran the 2.15 s timeline in 16 ms, so the overlay exited after the morph. With Reduce Motion OFF the full sequence plays (CW → zoom in brand green → fade to Home). Intended behaviour; no code change. Recorded in VERIFY.md.

- **E2b (2026-12-07):** offline delete fixed (seenRow fallback + error surfacing in `handleDeleteConfirm`). Queued delete with `expected_version` is refused by the server when the row changed elsewhere (receipt `conflict`). App-side conflict prompt not yet confirmed on screen; no failing test for the screen error path. Open: Home totals show "—" after relaunch while history refreshes.
- **E12a:** offline add queued; reconnect-without-relaunch not yet verified.

- **Offline data (2026-12-07):** Home Flexible left and Spent now come from the device ledger when its history is complete (verified on device offline, cold start). Connectivity = device network AND backend probe. Offline pill added to Expenses. Offline export from the device ledger added (device check pending). Auto-sync on reconnect not yet verified on device. Gaps: Insights, Vault and Recurring lack the pill.

## Offline export device check (2026-12-07)

- Fixed: offline "Share CSV" failed with "Couldn't connect to CediWise" because the share guard called the network owner check for local-ledger exports. Added `utils/expenseExportOwnerGuard.ts` with a local signed-in-user check for local exports; server exports keep `assertExpenseHistoryOwner`. Test-first: `utils/__tests__/expenseExportOwnerGuard.test.ts`.
- Verified: Jest full suite 212 suites / 1897 tests passing; `tsc --noEmit` clean. On device (Kong stopped), the share error no longer appears.
- Not verified: CSV file delivery and contents on device (no file or share sheet captured). Reconnect auto-sync still unverified.
- Observed: cold start with backend down stays on spinner until backend returns (not investigated).

## Owner decision (2026-12-08): E2a and E2b criteria for queued choices

- Context: an offline Use mine or Delete anyway is saved to the device queue, the saved conflict is cleared, and the write applies once on reconnect. The original E2a/E2b wording ("visible error, conflict kept") describes a failure, not a queued success.
- Decision: the original criteria stay in `CODEX_HANDOFF.md` section 10 unchanged. For the queued path, the criteria become:
  - E2a-queued: the choice is saved on this phone (plain-language message, not a raw error); the saved conflict is cleared; the write applies exactly once on reconnect (one receipt, no duplicate); the server is unchanged until then.
  - E2b-queued: the same, for Delete anyway: the row stays hidden locally until reconnect, then is removed once.
  - E2a/E2b failure before the queue (server refuses the write while online): keep the original criteria (visible error inside the dialog, conflict kept, server unchanged, retry saves or deletes once).
- Status: E2a-queued and E2b-queued are supported by the 2026-12-08 device run (receipts `update|applied|1383`, `delete|applied|1385`). The "Saved on this phone" message was not confirmed on screen; it needs a device check before these count as Done.
- 2026-12-08 check (`VERIFY.md` '"Saved on this phone" check'): two more queued Use mine runs applied once (`update|applied|1388`, `1390`). The message was still not observed on screen, so E2a-queued stays Partial.
- Note: `CODEX_HANDOFF.md` section 8 forbids rewording an item to make it pass. This decision adds sub-criteria and keeps the original wording; it does not narrow the original.

## Unhandled errors, 2026-12-08
- Did: added `utils/plainErrorMessage.ts` and `utils/globalErrorHandlers.ts`; wired both boundaries and the root layout. Tests written first (failing), then passing. Full Jest 215 suites / 1913 tests; `tsc` clean.
- Not verified: no device run of the handlers or boundary text.
- Open: no `Sentry.init` in the app, so error reports are not sent anywhere. Owner decision needed (DSN, environment, privacy review).

## E2a-queued verified, 2026-12-08
- Toast "Saved on this phone" captured with a timed screenshot burst (`VERIFY.md` 'E2a-queued message verified'); one apply after reconnect (`update|applied|1392`).
- E2a stays Partial overall: the failure-before-queue path (server refuses or write fails while online) is not yet run.

## E11e verified, 2026-12-08
- Offline export with a queued change is blocked with a plain message and an offline banner (`VERIFY.md` 'E11e offline export blocked state'). Evidence `E11e-offline-export-blocked-queued.png`. Reconnect applied the queued edit once.

## E5/E6 keyboard-open, 2026-12-08 (open defect)
- Keyboard-open "Use mine" dropped the user's choice silently: no write, no queue, conflict cleared, list stuck at one row. Evidence in `VERIFY.md` 'E5/E6 keyboard-open conflict'. Not fixed; likely `updateTransaction` returning `undefined` when `!userId`, which `EditConflictDialog` treats as resolved.
- E11c cache sweep verified on the same run.

## Keyboard-open conflict fix, 2026-12-08
- Fixed: an empty write result no longer clears the saved conflict (`confirmConflictWriteSaved`); `updateTransaction` returns explicit `saved` or `syncError`. Tests written first; Jest 217 suites / 1919 tests; `tsc` clean. Device: "Yes, use my update" applied once (`update|applied|1399`).
- Open: the "Yours" value and the applied note did not match the typed text in one run (`PA-E5-SRV15` instead of `PA-E5-FIXED2`). Not explained; needs reproduction before it counts as fixed.

## Wrong-note reproduction, 2026-12-08
- Not reproduced. Typed-note queued edit carried the right note; the pool-timeout error is separate. Likely cause: `keepEditConflict` uses `queued[0]` as "newest", but the outbox appends oldest-first. Needs a two-queued-edit reproduction before fixing. See `VERIFY.md`.

## Two queued edits, 2026-12-08
- Two offline edits on one row queued; a server change then produced a conflict showing the latest edit ("Yours: PA-Q-SECOND"). The queued[0] theory did not reproduce for two items. A three-item case is still untested. See `VERIFY.md`.

## Merged out-of-date card, 2026-12-08
- Home shows one "Some data may be out of date" card for profile, Savings Vault, updates and budget. One Try again refreshes all stale sources together. Tests first; Jest 218 / 1924; tsc clean. Device check offline. See `VERIFY.md`.

## E12a reconnect without relaunch, 2026-12-08
- Offline add, edit and delete all flushed once after Kong restart with no relaunch (`create 1402`, `update 1403`, `delete 1404`, all applied; outbox empty). PASS on DB and device.
- Open: offline, the sync message reads "active account changed" (session check treats offline as account change). Message is wrong; not fixed. See `VERIFY.md`.

## E12a findings fixed, 2026-12-08
- Offline "active account changed" false message: fixed test first. An unreadable session now returns a retryable connection message; a different account still reports a change. Tests in `budgetSync.batch.test.ts`.
- Delete confirm stayed open during offline delete: fixed test first. The confirm closes before the request via `utils/expenseDeleteFlow.ts`. A failed delete now also closes the sheet (behavior change).
- Jest 219 / 1931 pass; tsc clean. Device re-run not done. Remaining: the vault/rollover ACCOUNT_CHANGED throws still show the old wording offline. See `VERIFY.md`.

## Offline pull-to-refresh guard, 2026-12-08
- Pull-to-refresh while offline no longer starts a sync: it shows 'You're offline. Sync can only work when internet connectivity is available. Reconnect and pull to refresh again.' and ends the spinner. Unknown connectivity still refreshes. Logic in `utils/pullRefreshGuard.ts` (5 Jest tests); wired in `components/common/PullRefresh.tsx`.
- Device: offline toast seen on Budget (Kong stopped). Online pull after Kong restart showed 'Syncing…'. Spinner end was not captured mid-animation. Jest 220 suites / 1936 tests; tsc clean.

## Android edit sheet hidden by keyboard (fixed 2026-12-08)
- `components/BudgetTransactionModal.tsx` Android branch: removed `KeyboardAvoidingView behavior="height"` (double resize with adjustResize hid the sheet). Device check on Pixel_9: sheet and Update stay visible with keyboard open. Jest 220 / 1937; tsc clean. See `VERIFY.md`.
- Offline edit fix: `updateTransaction` takes `seenRow` from the edit list, so a row not in the local ledger can queue offline. Test added in `budgetMutationRecovery.test.ts`.
- Android E1a/E1b/E2a/E2b/E13 not finished in this pass. See `VERIFY.md`.

## Android E2b conflict and offline retry, 2026-12-08
- Verified on Pixel_9: online delete of an older row shows "Changed elsewhere" with delete-anyway / keep. Offline delete-anyway sends nothing (row still v2 in DB), and retry after reconnect applies exactly once (receipts: conflict rev 34, applied rev 35). Search keyboard keeps the field visible. Details in `VERIFY.md`.
- Open: the earlier older-row delete (rev 32) had no prompt and a null `request_payload`, so the sent version is unknown. E13 add/edit/recurring keyboard, save-failure, Syncing pill and export not yet run on Android.

## Android E13 pass, 2026-12-08
- Verified on Pixel_9: add-expense keyboard keeps the sheet visible; offline save queues as "Not synced yet"; a server-side failure (PostgREST paused) shows "Sync failed" and the draft reaches the DB exactly once after restart; Export CSV confirm lists the visible 4 expenses (save not run). Details in `VERIFY.md`.
- Not run: edit-sheet and recurring keyboard checks, a captured "Syncing…" pill.

## Android E13 follow-up, header overlap, splash measure, 2026-12-08
- Edit and recurring sheets keep their fields and buttons visible with the keyboard up. Syncing pill not captured (flush too fast). Details in `VERIFY.md`.
- Fixed Offline pill overlapping the centred Expenses title: icon-only badge plus `centeredSideWidth` 128 on the Expenses header (`app/expenses.tsx`). Device-checked offline and online; no unit test for header layout.
- Splash: installed arm64 debug APK; native drawable is the wordmark. Launch overlay wordmark measured at 44.1% width, centred. iOS comparison not re-run in this pass.

## iOS launch frame comparison, 2026-12-08
- Rebuilt iOS Release simulator app (needed SENTRY_DISABLE_AUTO_UPLOAD=true for local builds without a Sentry token). Launch wordmark: iOS 45.3% width, centred 49.8%; Android 44.1% (fading-in frame), centred 49.8%. Close; not yet identical. Details in `VERIFY.md`.

## E12c cold start with hung server, 2026-12-08
- iOS Release simulator, saved sign-in, Kong paused: steady Home at about 7.8 s (transition at 7.3 s, ±0.5 s screenshot resolution). Criterion is 8 s: PASS with little margin. Prior measured value 84.7 s. Kong unpaused after capture. Details in `VERIFY.md`.

## E12c Android release cold start, 2026-12-08
- Android arm64 release build (debug keystore, local only), Kong paused: steady Home at about 4.2 s. Criterion 8 s: PASS. Debug build result (dev launcher) is not valid for this test. Details in `VERIFY.md`.

## CORRECTION 2026-12-08: E12c release results invalid
- Release builds (Android and iOS) embed the hosted Supabase URL from `.env.local`, and release builds block cleartext to local Kong. The E12c "PASS" entries (iOS 7.8 s, Android 4.2 s) and the release-build offline and REST-pause runs measured a hosted backend that was unreachable. They are not valid hung-server results. Details in `VERIFY.md`.
- Android device reinstalled with the debug build (local URL). Release valid testing needs a test-only cleartext config; decision pending.

## E12c valid re-run, 2026-12-08
- With local Kong hung and the test-only local-URL release build: Android Home at about 10 s, iOS at about 13.4 s. Both FAIL the 8 s criterion. Likely cause: the 8 s update-policy gate (`POLICY_CHECK_TIMEOUT_MS`) plus other bounded waits. Test-only cleartext/ATS edits reverted. Details in `VERIFY.md`.

## Status pass, 2026-12-08
- E12c still FAILS on both platforms with local hung backend (Android about 10 s, iOS about 13.4 s; criterion 8 s).
- 24 h cache expiry: boundary test added and passing. No in-process timer exists; sweep only on screen entry and foreground.
- iOS six-month scroll and sign-out warning: not completed. Expected per-month counts recorded in `VERIFY.md`.
- Android offline export: disabled unless the local ledger history coverage is `complete`. Android's is partial; root cause of the stall still open.

## Offline export gate fix, 2026-12-08
- Silent truncation bug fixed: an offline all-time export returned only the confirmed window. `filterLocalExpenseExportRows` now refuses all-time offline exports and months that start before the confirmed window. Tests updated and passing; tsc clean.
- Device (Android, Kong stopped): all-time shows "Export unavailable"; December 2026 offline exports 5 matching expenses including queued rows (save cancelled).
- Limit: all-time offline export needs full local history, which the app does not store. Decision pending. Behaviour change also applies to iOS.
- Open: an interrupted history fill leaves `partial` coverage that `budgetHydrationAttemptKey` never resumes automatically. Not fixed.

## Export, sweep, hydration, iOS check, 2026-12-08
- Offline export now exports cached rows as they are, with an offline warning in the dialog. Online all-time stays the full server export. Device-checked on Android (Kong stopped): "5 matching expenses" with the warning.
- 24 h sweep: hourly in-process timer added while foregrounded, cleared on removal. Fake-timer test passes.
- Hydration: orphaned partial fill now gets one retry per revision (`budgetHydrationAttemptKey`), live fills unchanged. Tests pass; device not re-checked.
- iOS six-month check: first attempt was invalid (Kong stopped by me). Re-run started with Kong up.

## iOS six-month count check, 2026-12-08
- With Kong up, iOS month filter headers match the DB expectations for Aug–Dec (and July as reported). July was not independently re-read; the simulator was left on December. Single-list scroll not covered. Details in `VERIFY.md`.

## iOS sign-out "Unsynced data" warning, 2026-12-08
- PASS: with one unsynced expense, Logout shows "Unsynced data" with "Sign out and delete" and "Stay signed in". Stayed signed in; after Kong restart and relaunch the queued row synced once. Sign-out-and-delete path not run. Details in `VERIFY.md`.

## Android Syncing / export / offline delete / hydration check, 2026-12-08 (partial)
- Syncing pill not captured: Log Expense save hangs with PostgREST paused and cannot be dismissed; nothing queued. Finding for the save flow (no timeout).
- Export CSV save not confirmed: Documents selectable, Download and root not; app restarted after the save; no CSV found.
- Offline delete re-run and hydration device check not run. Debug build unstable (startup ANR, restarts). Details in `VERIFY.md`.

## Debug build fixes and retried Android/iOS checks, 2026-12-08
- Save hang root cause: history lock held across a hung revision RPC (`replaceConfirmedWindow`). Fixed (check moved before the lock). Plus bounded sync wait (15 s) and non-blocking audit log on add. Regression tests added.
- Syncing pill captured on Android (Budget, PostgREST paused); queued expenses synced once after restore.
- Export CSV save confirmed: Documents file, 8 records, matches DB.
- Offline delete: queued notice fixed ("Deleted on this device"); reconnect applied once (one apply request; no delete receipt visible).
- Hydration: orphaned partial recovers to complete on relaunch (iOS device, local URL). Start path also clears partial, so this does not isolate the orphan-key change.
- Test-only cleartext/ATS reverted in gitignored native files; built test APK still contains it. Details in `VERIFY.md`.

## X1 re-run, 2026-12-08
- PASS on iOS: first "Use my update" after a server change succeeded on one click (receipts conflict 1409, applied 1410). Earlier failure not reproduced after the history-lock and bounded-sync fixes. Details in `VERIFY.md`.

## Section 6 mobile pass (2026-12-08, owner request: mobile-app items only)

- R3 reminder consent: Jest 9/9 (`services/__tests__/notifications.startup-consent.test.ts`, `reminderScheduleLogic.test.ts`). Covers explicit opt-in, fail-closed profile read, cancel on read failure, one schedule across repeated checks. Earlier simulator run checked denied permission. Not run on device: opt-out then opt-in cycle, offline cold start. Status: Partial.
- R6 debt payoff: Jest 10/10 (`debtPayoff`, `debtPresentation`, `budgetAggregateMutations.debt`). Local pgTAP `debt_payment_ledger` 22/22 (injected ledger failure rolls back; identical replay is a no-op) and `debt_loan_terms` 18/18. Estimate is principal-only and labelled (interest excluded). Not run: debt UI journey on device. Status: Partial (logic verified).
- R9 cash-flow flag off: `SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED = false`. iOS Release deep link `cediwisemobileapp://budget/cash-flow` redirected to the Budget tab; no cash-flow screen or widget shown (`scratchpad/r9-deeplink.png`). Status: Done (iOS).
- U2 T-bill: `calculators/__tests__/tbill-simulator.test.ts` 10/10. Hand calculation (principal × rate × days/365, 2 dp) matches for 91, 182, 364 days and a decimal principal. Stale, future and missing rates are classified and not replaced by a fallback. Not run: calculator UI and rate-date display on device. Status: Partial (logic verified).
- Not started in this pass: R4, R5, R7, R8, R10, R12, R14, R17, U1, U3, U4. Mixed scope, not started: R2, R11, R13, R15.

## Section 6 mobile pass 2 (2026-12-08): R14, R17, U1, U3

- R14 partial and new-user states: Jest 39/39 across 7 suites (`homePromptPriority`, `homeSyncNotice`, `budgetAggregateStaleDisplay`, `profileHomeState`, `onboardingState`, `onboardingStatePersistence`, `homeVisitSummary`). Covers a timed-out profile kept separate from first-time setup, and stale totals marked as stale. Not run on device: offline partial-failure journey. Status: Partial (logic verified).
- U1 onboarding: Jest 42/42 across `budgetPreferenceBootstrapCore`, `personalizationSetupSync`, `budgetFromPreferences`. Covers invalid payday (parametrised), budget created once (skips when cycles exist), in-flight guard, error release, offline checkpoint kept without completion, account-scoped restart. Not run on device: kill mid-way and offline finish. Status: Partial (logic verified).
- U3 server config: new `utils/__tests__/remoteFlagFallback.test.ts` 8/8. Missing config → off; unreachable with no cache → build default; last good value used offline within the 5-minute window; expired cache not trusted; disabled server row overrides an enabled build default (rollback); malformed rollout → off; minimum app version enforced; unknown fields ignored. Note: a rollback reaches devices only after the cache window (up to 5 minutes). Status: Done (logic); device not run.
- R17 stored data, logs, sign-out: sign-out and reset suites 36/36 (`signOutStorage`, `signOutWarning`, `readSignOutRisk`, `authRouting.reset`). Auth tokens are in SecureStore. Telemetry redacts token-shaped values. Open finding: Android `android:allowBackup="true"` with no `dataExtractionRules` or `fullBackupContent` file, so budget data stored in AsyncStorage may be included in Android backups. No iOS backup-exclusion setting was found for the same data. Not changed: this is a release-configuration decision for the owner. Status: Partial (finding open).
- `tsc --noEmit` passes.

## Section 6 device checks (2026-12-08, iOS simulator, Kong paused for offline runs)

- R3 reminder consent, offline cold start: after relaunch with the gateway paused, Profile shows "Expense reminders are off" for this account (`scratchpad/r3-offline-profile.png`). Opt-in and the schedule-once check need the OS notification permission to be approved, which was not done. Status: Partial.
- R14 offline partial state, cold start: Home shows the Offline pill and "Some data may be out of date / Last loaded values stay visible for profile" with a Try again action. Cached totals are labelled with that notice (`scratchpad/r14-offline-home.png`). Other partial-failure states not run. Status: Partial.
- U2 T-bill on iOS: principal 1000, 20 percent manual rate, 91 days gives interest 49.86 (matches hand calculation). "No published rate" state shown and manual rate labelled unverified (screen check, same session).
- R9 cash-flow deep link: redirects to Budget (earlier iOS check).

## Section 6 device checks, pass 3 (2026-12-08)

- R5 MoMo import, Android Pixel_9 release build (new APK, flag not set): with the flag off the Import MoMo screen states "SMS inbox access is off ... cannot scan your inbox", and paste-one-SMS is offered (`scratchpad/r5-flagoff.png`). Pasting "Payment made for GHS 25.00 to MELCOM. Fee: GHS 0.50" and tapping Add this payment showed "Import failed: MoMo SMS import is not configured for this build." No expense row was written (DB count 0). Jest 222/222 across 9 MoMo and SMS suites, including the adversarial set. Not run: the configured build (flag and import URL), duplicate and reversal checks on device, SMS inbox scan (needs SMS permission approved by you). Status: Partial (fail-closed verified).
- R17 backup: release APK manifest references `backup_rules` and `data_extraction_rules`; both compiled resources exclude `RKStorage`, `-journal`, `-wal`, `-shm` in cloud-backup and device-transfer (decoded with aapt2). On-device backup run not done (adb backup needs an on-device confirmation). Status: Done for configuration; device restore not verified.
- U1 onboarding: not run. A fresh account needs an email verification code, which I did not read from the local mailbox. Status: Blocked on decision.

## Section 6 mobile R pass 4 (2026-12-08)

- R2 salary and PAYE: bands in the mobile fallback (`calculators/paye-ssnit.ts`), web (`cediwise-web-official/src/lib/ghanaTax.ts`) and the local tax config match: 588 at 0%, 80 at 5%, 100 at 10%, 2,900 at 17.5%, 16,000 at 25%, 30,332 at 30%, above 50,000 at 35%. A web search of GRA material gave the same annual bands for 2026, effective 1 September 2026 (monthly equivalents as above). Device: gross 5,000 shows net 3,939.25 on Home, matching hand calculation (SSNIT 275, PAYE 785.75). Jest: 74 PAYE and tax tests pass. Not run: admin composer on device; remote invalid-config states are covered by `taxSync` tests only. Status: Done for band agreement; Partial for device and admin.
- R8 lesson progress, offline cold start (iOS): Learn first shows "Loading learning progress / Checking for your saved progress", then modules show 0/5 and 0/4 with no stale or unavailable notice. Kofi has no `user_lesson_progress` rows, so zero is the server value, but the screen cannot show whether zero is cached or a failed read. Jest: 16/16 (`progressStore.load-status`, `progressStore.offline`, `literacyProgressOutbox`). Finding: offline read failures do not show a notice on Learn. Two-device case not run. Status: Partial (finding open).

## Section 6 mobile R pass 5 (2026-12-08): R6 debt, R11 pricing

- R6 debt, iOS with local test data (test loan "R6 Test Loan", ₵1,000, ₵100 monthly): add debt shows total ₵1,000, installments ₵100, longest estimate 10 months (matches 1,000 ÷ 100, principal only, labelled). Record ₵100 online: balance ₵900, 10% paid, estimate 9 months, one payment row and one linked budget row of ₵100 (`debt_payments`, `budget_transactions`). Offline ₵50 payment (gateway paused): the Save button spinner stayed for about 90 seconds with no message. After the gateway was restored: balance ₵850, two payment rows, two linked budget rows (exactly one ₵50 write), estimate 9 months. Finding: offline payment has no "saved, will sync" state; the expense flow shows a toast, this one does not. Status: Done for the journey; Partial for the offline notice.
- R11 pricing (read-only, no charges): monthly and quarterly amounts agree across the server plan constants (`supabase/functions/_shared/plans.ts`: 1500/3900/2500/6500 pesewas), web bundled fallback (`cediwise-web-official/src/lib/planCatalog.ts`) and dashboard display (`cediwise-dashboard/lib/constants/pricing.ts`: 15/39/25/65 GHS). Mobile upgrade and subscription screens show the server quote where loaded, but hardcode "GHS 15" and "GHS 25" for monthly plan cards (`app/upgrade.tsx:111,127`; `app/subscription.tsx:94,109`), so they would drift if server prices change. Charge, webhook and entitlement lifecycle not run: needs Paystack test-mode keys and your approval; only the webhook signature test exists. Status: Partial (prices agree; lifecycle not run).

## Fixes: hardcoded mobile prices and offline debt payments (2026-12-08)

- Prices: monthly fallbacks in `app/upgrade.tsx`, `app/subscription.tsx`, `app/(tabs)/sme.tsx` and `components/FeatureLockSheet.tsx` now come from `bundledPlanPrice()` (`utils/planCatalog.ts`), which is the single bundled copy of the server amounts. Server quotes still win when loaded. Drift guard: `utils/__tests__/planCatalogBundled.test.ts` (5/5). Terms wording in `app/terms.tsx` was not changed; it is legal text and needs owner review.
- Offline debt payments: `stores/debtStore.ts` `recordPayment` waited on an unbounded sync (the cause of the ~90 s spinner). It now uses `trySyncMutationWithin` with a 15 s bound, like expense saves. A timeout returns the payment as pending with the "will sync" copy; `app/debt-dashboard.tsx` shows that copy for the timeout. `SYNC_WAIT_TIMEOUT_ERROR` is now exported from `utils/budgetSync.ts`. Test added: "returns as saved on this device after a bounded wait" (`stores/__tests__/debtStore.payment.test.ts`).
- Verification: tsc passes; full Jest 222 suites / 1,964 tests pass. iOS release rebuilt; upgrade screen shows GHS 25 from the live catalog. Offline ₵20 payment: the save returned after the bounded wait and the sheet closed; after reconnect the database shows balance ₵830, three payment rows (100, 50, 20) and three linked budget rows, so the ₵20 applied once.
- Not verified on device: the "will sync" toast text (it disappeared before a screenshot) and the offline fallback prices (only the unit test covers them).

## R8/R14 Learn offline progress (2026-12-08)

- Defect: an offline progress read could hang with no answer, leaving "Loading learning progress" and then zeros with no notice.
- Fix: `stores/progressStore.ts` bounds the progress read at 10 s (`withReadTimeout`), so a hung read becomes the existing error state.
- Tests: `stores/__tests__/progressStore.load-status.test.ts` adds a timeout test (13/13 progress store tests pass).
- iOS UI (gateway paused, release build with the fix): Learn shows "Learning progress unavailable — Couldn't load your learning progress. Check your connection and retry." with Try again (`scratchpad/fix-learn-20s.png`). The module list still shows "Loading..." offline (separate module load, not changed here).
- Not verified: two-device progress behaviour; the module-list loading state offline.

## U1 onboarding, partial device check (2026-12-08, iOS, Kofi test account)

- Setup: `profiles.setup_completed` set to false in the local DB, then restored to true after the run (snapshot in scratchpad `u1-profile-before.json`).
- Result: "Personalize your budget" card shown; "Set up profile" opened step 1 of 3 prefilled (monthly, ₵5,000, day 25, SSNIT+PAYE on, take-home ₵3,939). Continue moved to step 2 of 3. Force-quit and relaunch: budget cycles stayed at 6 (no duplicate budget created).
- Not verified: resume to step 2 after relaunch. After relaunch the Home screen showed the full budget card rather than the setup card, although the DB still had setup_completed false, so Home appears to read cached vitals. Not resolved.
- Fresh-account onboarding not run: needs an email verification code.
- Status: Partial.

## U1 onboarding to the final step (2026-12-08, iOS, Kofi test account)

- Steps 1 and 2 ran; step 1 prefilled ₵5,000 monthly, day 25, SSNIT and PAYE on, take-home ₵3,939. Step 3 computed Needs ₵1,576, Wants ₵788, Savings ₵1,576 (40/20/40 of take-home).
- Save changes was refused each time: "Budget state changed while saving; reload the latest state and retry." Relaunch did not clear it. The pricing and trial screen after save was not reached, so the pricing and trial part of U1 is not verified.
- Cause (code): `app/vitals/index.tsx` issues `budget.setupBudget` and `budget.recalculateBudget` without `retryOnStateRevisionChange` (`utils/budgetMutationBase.ts`), which expense saves use. The guard in `utils/budgetStorage.ts` throws when the persisted revision moved after the page read it. Fix needs a per-write retry design, because a whole-save retry could duplicate earlier writes. Not changed.
- Budget cycles unchanged at 6 throughout. `profiles.setup_completed` restored to true.
- Status: Blocked on the revision-retry fix; pricing screens not verified.

## U1 onboarding completed with pricing (2026-12-08, iOS, Kofi test account)

- Fix: `app/vitals/index.tsx` budget writes now go through `retryBudgetWrite` (`retryOnStateRevisionChange` with a store reload before each retry). Tests: `utils/__tests__/vitalsBudgetWritesRetry.test.ts`, `utils/__tests__/budgetRevisionRetry.test.ts` (12/12). tsc passes.
- Run: step 1 (₵5,000 monthly, day 25, SSNIT+PAYE on, take-home ₵3,939) → step 2 (Continue manually) → step 3 (Needs ₵1,576 / Wants ₵788 / Savings ₵1,576) → Save changes succeeded ("All set"). Budget cycles stayed at 6.
- Pricing and trial, after onboarding: Subscription shows SME Ledger GHS 25 (trial), trial ends 1 Jan 2027, 25 days left, full SME access, no payment records. Upgrade Plan shows the trial banner, Monthly/Quarterly toggle (-13%), Mobile Money and Card, Free GHS 0, Smart Budget (available when trial ≤5 days), SME Ledger GHS 65/quarter with Quarterly selected.
- Profile after onboarding: "Personalization — setup complete". `profiles.setup_completed` restored to true.
- Not run: payment itself (Paystack test mode, needs approval).

## U3 server flag and R4 rollover (2026-12-08)

- U3 device: `sme_mts_estimate_v1` set enabled and 100% in the local DB, then the iOS app was relaunched after the 5-minute flag cache window. VAT Threshold screen with the flag off: "Below Threshold, GHS 0 / GHS 750,000" (`scratchpad/u3-mts-off.png`). With the flag on, the top of the screen is unchanged; the "Modified Taxation estimate" card is below and was not captured because the screen navigated away during the scroll. Flag restored to off, 0%. Status: Partial (flag on/off not compared on the card).
- U3 logic: `utils/__tests__/featureFlags.test.ts` and `utils/__tests__/remoteFlagFallback.test.ts` (8/8) cover missing config, offline last-good value, expired cache, rollback, malformed rollout, minimum app version and unknown fields.
- R4 rollover, DB: `supabase/tests/budget_cycle_auto_rollover.test.sql` runs 19 assertions with none failing. Client: `utils/__tests__/budgetCycleAutoRollover.test.ts` covers bounded batches, readiness rechecks, no-progress failure, invalid responses and concurrency.
- R4 device and two-device: not run.

## U3 retry and onboarding step 4 (2026-12-08, iOS)

- U3 retry: with `sme_mts_estimate_v1` enabled at 100%, the VAT Threshold screen shows the "Modified Taxation estimate" card below the registration rules (`scratchpad/u3-mts-on-retry.png`). Flag restored to off.
- Onboarding step 4 "Plans and trial" added (`components/features/vitals/StepPlans.tsx`, `totalSteps` 4 in `app/vitals/index.tsx`). Step 3 now continues to step 4, and Save moved to step 4. Device: trial 25 days left, ends 1 Jan 2027; Free GHS 0 forever; Smart Budget GHS 15/month or GHS 39/quarter; SME Ledger GHS 25/month or GHS 65/quarter; paid plans open when the trial has 5 days or fewer left. Save succeeded; budget cycles stayed at 6; `setup_completed` true.
- Step counter: the heading read "Step N of 3" on steps 1 to 3. The code now uses `ONBOARDING_TOTAL_STEPS = 4`, and step 4 is labelled "Step 4 of 4". This label change was not rebuilt or captured on device; typecheck and tests pass.
- Tests: `utils/__tests__/trialDays.test.ts` (4/4), `utils/__tests__/vitalsBudgetWritesRetry.test.ts`, `utils/__tests__/budgetRevisionRetry.test.ts`.

> Phase 2 scope (approved 2026-12-10): iOS only. Android parity rows (13, E13, and Android-delegated notes on 4, E1a, E1b, E2a, E2b, E11e) move to a separate Android follow-up and are not counted in Phase 2.

- 2026-12-10 (E12d follow-up): ran Profile → Developer "Clear budget local storage" on account 1 after confirming the shared outbox was empty and no budget queue or batch-draft keys existed. Budget tab then synced successfully and shows the cycle 25 Nov – 24 Dec. Expenses still shows "No budget cycle set" after Budget visit and an app relaunch, and the device budget_state cycles array remains empty, so the Expenses store is not receiving the cycle. E12d remains Partial; the ₵9 Groceries row is not yet confirmed on account 1 Expenses.

- 2026-12-10 (row 10 device re-check, iOS): on the recurring screen, pausing Row10 Quarterly (₵120/quarter) moved it to "Not counted now" and the Planned Monthly Commitments total went ₵40.00 → ₵0.00; resuming restored ₵40.00/mo. Due-day semantics not re-run. Row 10 remains Partial until due-day is checked.
