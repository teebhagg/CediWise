# Codex handoff: finish expense management, then the next features

Written 2026-12-03. Scope: `cediwise-mobile-app/` and `supabase/`. Read `AGENTS.md`, then this file, then `IMPLEMENTATION_PLAN.md` beside it (the dated sections hold the evidence). Current source overrides both.

## 0. Hard rules

- **Work in this checkout.** The work is uncommitted on `main` among unrelated staged and modified files. A fresh worktree or clone of `main` will not contain it. Never reset, clean, stash, checkout files, switch branch, stage, commit or push.
- Local-only branch `backup/wip-2026-12-03` (tip `57b2d0ce`) is a safety copy of the work so far. This handoff file and anything done after it are not backed up. Committing needs the owner's explicit yes (propose intent, files, message; no attribution lines). Use a temporary `GIT_INDEX_FILE` with `commit-tree` so the real index is untouched.
- Local Docker Supabase only. No remote pushes, deploys, store submissions or production queries. `.env.local` holds server secrets and a remote URL: never print it.
- Change only what a failing test or reproduced defect requires. No refactors, new dependencies or redesigns. A product decision or new migration goes to the owner first. Exception: items 18-21 are owner-requested features; make only the changes they describe.

## Blocker and failure protocol (owner instruction, 2026-12-04)

Do not stop at the first failed action or label a scenario blocked before locating the failing boundary. Work each issue in this order, then move to the next scenario:

1. **Record the failure precisely.** Capture the action, expected result, actual result, full error, timestamp, app/simulator/window, and the required P2 state. Preserve the original error; do not replace it with a guess.
2. **Reproduce and locate the failing layer.** Explicitly decide whether the problem is app-related or device/environment-related before changing app code. Retry with fresh UI state and compare evidence across the app, OS/device controls, Device Hub/automation, Metro, and local backend; use an equivalent supported route or platform when needed to isolate the layer. Check current source, logs and existing evidence. Never infer an app defect from a control-bridge error, or a device defect from app behavior alone.
3. **Try different authorized routes to the same outcome.** Change one variable at a time: refresh the app/window binding; reselect the already-approved device; use the exposed accessibility control; use a screenshot-based control; use an equivalent path in the same app/device. Log each attempt and its result. Do not switch simulators, use shell/UI automation outside the approved tool, stop shared services, change network/privacy settings, or widen the task without the relevant approval.
4. **Fix only after root cause is supported.** Add the smallest focused regression check, apply the smallest reversible fix, and run the relevant checks with P2 immediately beforehand. If a fix fails, return to investigation with that evidence; do not stack speculative changes.
5. **Verify the acceptance result.** Repeat the original scenario on its required platform, capture the screenshot/evidence, and check the local database for every write. For offline scenarios, relaunch and check for duplicates. Record remaining limitations and cleanup before moving on.
6. **Escalate critical or scope-changing remedies before implementation.** Give the owner the diagnosis, exact proposed change, risk, alternatives and rollback. Continue independent, authorized work while awaiting approval. Preserve existing safeguards and section 8 status definitions; a source fix or an attempted action alone does not make a scenario Done.

Persist through retries and alternate authorized approaches until the root cause is fixed and the acceptance check passes. When the only remaining routes require a prohibited action, critical decision, shared-environment change, or unavailable owner approval, stop only that dependent action, record the evidence and approval needed, and continue other independent work.

## Preflight (do this first)

### P1. Free Docker space
List before removing: `docker ps -a`, `docker images`, `docker volume ls`, `docker system df -v`. Record the output and the free space before and after in the log.

Inventory on 2026-12-03: images 72 GB (about 44 GB reclaimable), volumes 110 GB, one active stack for this work (`*_CediWise`, 11 containers).

**Remove** (owner approved: unrelated to these tasks):
- Containers of other projects or finished checks: `*_cediwise-history-a1-check`, `*_atutor-supabase`, `*_bomuara_organizer_billing_test`, `supabase_db_tourizilla-local-supabase`, `cediwise-report-mail`.
- Then images no remaining container uses, removed **by name**, plus `docker builder prune`.

**Keep**:
- Every `*_CediWise` container, image and volume.
- Images the CediWise stack and tests need even with no container: `pg_prove`, `edge-runtime` (newest), `imgproxy`. So do **not** run `docker image prune -a` or `docker system prune -a` blindly.

**Ask the owner first, never assume:**
- **Any volume.** Volumes hold databases and cannot be recovered. Never `docker volume prune` or `docker system prune --volumes`. Present each candidate with its size and project.
- `supabase_db_cediwise_billing_docker` (running; CediWise billing data, possibly another session's work).
- Anything you cannot attribute to a project.

Afterwards confirm the CediWise containers are healthy and both database tests pass. Never use `supabase stop --no-backup` or `supabase db reset`.

### P2. Exactly one Expo/Metro instance
Before **every** test, before each verification, and again after any restart or agent handover:

```bash
lsof -nP -iTCP -sTCP:LISTEN | awk '$9 ~ /:808[0-9]$/ {print $1, $2, $9}'
```

- Exactly one line, on port 8081, whose working directory is `cediwise-mobile-app` (`lsof -a -p <pid> -d cwd`).
- More than one: identify each by PID and directory, stop the extras with `kill <pid>`, then recheck. If an extra belongs to another project, tell the owner before stopping it.
- None: start one (below). Never accept Expo's offer of another port.
- Only the lead starts or stops Metro. Subagents report, they do not start their own.
- Also `curl -s localhost:8081/status` must print `packager-status:running`. Record the check in the log entry of each test.

## 1. Environment

- Supabase containers: `supabase_db_CediWise`, `supabase_kong_CediWise`. App points at the LAN address in `.env.development.local` (check it still matches `ipconfig getifaddr en0`).
- Metro: `npx expo start --dev-client --host lan --port 8081` from `cediwise-mobile-app/`.
- iOS simulator: iPhone 17 Pro `9532A70C-5687-4631-8F18-98EEA26171E8`, bundle `com.cediwise.app`, deep link `cediwisemobileapp:///expenses` or `///recurring-expenses`.
- Test account `iosfix.qa3@example.test`. Sign-in: "local email code", codes at `http://127.0.0.1:54324`.
- Android: AVD `Pixel_9`; APK `android/app/build/outputs/apk/debug/app-debug.apk`; `adb reverse tcp:8081 tcp:8081` and `tcp:54321 tcp:54321`.
- Server state: `docker exec supabase_db_CediWise psql -U postgres -d postgres -Atc "<sql>"`.
- Offline: `docker stop supabase_kong_CediWise` (start again after). Hung server: `docker pause` / `unpause`. This is not real network loss.
- The Mac is memory-starved. Run one simulator **or** emulator, never both; expect minutes per relaunch; use `sleep`, never busy-wait loops; check `sysctl vm.swapusage` and screenshot freshness before judging a result. Do not stop other projects' containers without asking.

## 2. Agents

The simulator, database and checkout are shared, so parallelise reading, not driving.

| Agent | May write | Job |
| --- | --- | --- |
| Lead | plan docs | Order work, check each result against evidence, report |
| Fixer (one at a time) | source and tests | One defect per task |
| Device tester (one at a time) | evidence folders, local test data | Drive the app, screenshot, check the database |
| Reviewers (parallel, read-only) | nothing | Standards review and spec review, separately |

A fixer and a device tester must not overlap: a hot reload invalidates a device run. Give each agent its files, the acceptance check and these rules.

## 3. Skills (use when available)

`systematic-debugging` / `diagnosing-bugs` before any fix; `tdd` for each fix; `supabase` and `supabase-postgres-best-practices` before touching SQL; `react-native-best-practices`, `vercel-react-native-skills`, `expo-native-ui`, `expo-router` for app code; `expo-design-system` for visual consistency; `mobile-testing`, `exploratory-testing`, `accessibility-testing` for device passes; `code-review` and `requesting-code-review` before sign-off. Do not load skills unrelated to the task.

## 4. UI rules

- Reuse `AppDialog`, `CustomBottomSheet`, `AppTextField`, `PrimaryButton`, `SecondaryButton`, `NativeDateSelection`; match existing spacing, colours and Figtree fonts.
- iOS uses native SwiftUI sheets and menus; Android keeps its existing dialog and dropdown. Check both platforms after a shared-component change.
- Destructive actions are red with a confirmation. Money always shows two decimals (`utils/formatCurrency.ts`).
- Keyboard: the focused field stays visible and the primary action reachable.

### State transitions (owner requirement, 2026-12-05; applies to all UI work)
- No visible state change may snap in or out: loading → content/empty/error, list add/edit/delete/filter, banners and pills, expand/collapse, tab and toggle selection, sheets, dialogs, tier or price changes.
- Use the Reanimated and motion patterns already in the app; no new dependency. Define shared durations and easing once: about 150-300 ms, ease-out in, ease-in out.
- Motion never delays input or a save, never blocks a retry and never causes layout jumps. Keep the last known content visible while refreshing; show a loader only when there is nothing to show, without flicker on fast responses.
- Respect the system Reduce Motion setting: replace movement with a short fade.
- Check lists stay smooth on a low-end Android device.

### Plain language and clarity (owner requirement, 2026-12-05; applies to all UI work)
- A first-time user with no finance or technical background understands each screen without help.
- Short everyday words. No jargon or internal terms ("sync conflict", "entitlement", "tier", "proration", "grace period") without a plain replacement. Explain necessary money terms where they appear.
- One clear main action per screen. Buttons say what happens ("Pay GHS 15", not "Continue"). Icons that matter have a text label.
- Errors say what happened, whether the data is safe and what to do next. Empty states say how to start.
- Meaning never depends on colour alone. Text stays readable and unclipped at 2x.

## 5. Work order

**Priority check (owner instruction, 2026-12-05): card cancellation may come first.** It is item 22 in `docs/features/subscriptions-billing/CODEX_HANDOFF.md` and is probably broken, so subscribers could keep being charged. Before continuing, ask the owner whether CediWise has paying card subscribers. If yes or unknown, record your place in the ledger, finish only the step in progress, and do item 22 before the rest of this work. If no, continue here.

Each fix: reproduce, write a failing test, smallest change, `npx tsc --noEmit`, full `npx jest`, device check, record.

### Phase A: protect user data
1. **Edit then delete offline, edit refused** (unit-tested only). Expect: nothing sent for the delete; prompt "Delete anyway / Keep it"; server row intact. Then the variant with no server change: both apply.
2. **Failed "Use mine" shows no message.** Check whether the toast renders behind the sheet; if so show the error inside the dialog (`components/features/expenses/EditConflictDialog.tsx`). Check failed "Delete anyway" too. The earlier fault injection was a temporary throw in `commitAndTry` (`hooks/useBudget.ts`); remove any injection and verify the diff.
3. **Note replaced on tap** in the edit sheet (seen once, maybe the simulator typing tool). Verify by hand-like input first; fix only if real.
4. **Sign-out warning skips SME drafts and the learning-progress queue** (from code, not run). Reproduce first.
5. **Recurring row queued with a bad date range stays failed** (from code). Recurring edits also have no version check: report, do not add a migration without approval.

### Phase B: fix what testing found
6. Expenses list stayed shrunk with empty space after an edit conflict (`app/expenses.tsx`, `KeyboardAvoidingView`). Not reproduced by keyboard alone; reproduce first.
7. Old-cycle draft labelled "Uncategorised" in the batch list (`components/BatchTransactionModal.tsx` looks up `sheetCategories`; resolve the name from the draft's own cycle).
8. Recurring form: keyboard hides Save until "Done". Do **not** just enable `revealActionsOnKeyboard`; it can scroll the focused field away.
9. Filtered month header says "full month total unavailable" though all matches are loaded. Confirm whether intentional before changing.

### Phase C: remaining planned scenarios (iOS)
10. B1: bi-weekly, quarterly, due-day shifts, skipped occurrence, manual duplicate. If a behaviour does not exist, record it as not supported; do not build it.
11. C1: time-zone boundary rows (month edges, `Africa/Accra` and a non-UTC zone), export redaction/temp-file expiry, completed share to Files, continuous scroll over a large history.
12. A1/other: automatic sync on reconnect without relaunch; real network loss if possible; 8-second startup limit timing; account switch and return.

### Phase D: Android parity
13. Rerun on `Pixel_9`: final "Syncing..." pill with the server paused; save failures; offline edit and delete conflicts; keyboard on add, edit, recurring and search (the `revealActionsOnKeyboard` fix is iOS only; Android earlier hid Save); recurring decimals; filtered export. Also run E11a's month-boundary fixture with the Android emulator set to a nonzero-offset zone (America/New_York) and verify the displayed month and CSV UTC dates. The iOS Date & Time picker exposed only West African cities in this environment; do not spend more iOS time on this timezone setup unless the picker behavior changes.
14. Accessibility: TalkBack/VoiceOver labels on the new dialog buttons, 1.5x and 2x text.

### Phase E: close out
15. Independent standards and spec reviews of the whole diff against `528d9d5e`, especially B1, C1, history/export/cache and shared dialog components, which the earlier review skipped.
16. `supabase test db supabase/tests/budget_edit_conflict.test.sql` and `budget_history_api.test.sql`.
17. Update `IMPLEMENTATION_PLAN.md`: a table of each acceptance case (passed / failed / not run, platform, evidence). Tick `A1.4`, `B1.4`, `C1.4` only if every case supports it. Fix the stale status line; update `CURRENT_STATE.md` and its `Last reviewed` date for verified behaviour only.

### Phase F: paid-only expense export (owner requirement, 2026-12-05)
18. Only paid users may export expenses. Today `app/expenses.tsx` has no tier check on "Export CSV" (source read, not run).
    - **Who is paid:** `effectiveTier` of `budget` or `sme` (`utils/tierGate.ts`). That includes an active trial and an unexpired grace period. `free`, expired and pending-payment accounts are not paid.
    - **Add** one flag, `canExportExpenses`, to `TierInfo` and `TierContext` (default `false`, signed out `false`). Do not compare tier strings in the screen.
    - **Free users:** keep the button visible, marked as paid, and open the existing upgrade screen. Prepare and read no export rows.
    - **Check three points:** the button press, `prepareExport` and `confirmExport`. A tier lost between prepare and share must stop the share and clear the prepared export.
    - **Tier still loading:** show a pending button, never a paywall flash. Offline: use the last verified cached tier and its existing expiry rules.
    - **Do not touch:** CSV content, redaction, cache cleanup, or SME export (`utils/smeExport.ts`).
    - **Limit:** this is a product gate in the app. Users can still read their own rows through RLS, so no server change or migration.
    - **Check and report:** whether free users can reach `/expenses` (opened from Home and Budget); any other expense export entry point; paywall or pricing copy that should list export. A user's legal request for a copy of their data must still be served through support (confirm with owner).
    - Tests first: flag per tier state in `tierGate` tests; free, paid, loading and downgrade-between-prepare-and-share in the screen. Then device check on iOS and Android (E18).

### Phase G: smooth state changes (owner requirement, 2026-12-05)
19. Audit every state change on the expense and recurring screens against section 4 "State transitions". Record each instant change (screen, trigger, platform), then fix it. This pass also applies to every other feature: see section 6 "UI passes for every feature".

### Phase H: plain-language pass (owner requirement, 2026-12-05)
20. Review all labels, buttons, helper text, errors, empty states and dialogs on the same screens against section 4 "Plain language and clarity". Record before → after text in the log. Do not change what a message promises, legal wording (`app/terms.tsx`, privacy) or financial calculations; report those. Update affected tests. Owner reviews the wording list before sign-off. This pass also applies to every other feature: see section 6.

Moved (owner request, 2026-12-05): items 21-22 (pricing page, cancel anytime) are in `docs/features/subscriptions-billing/CODEX_HANDOFF.md`, with the pricing and subscription screen parts of items 19-20. The onboarding plans step is in `docs/features/onboarding-personalization/CODEX_HANDOFF.md`. They are not part of expense management completion.

D1 and D2 are unapproved: leave them. SME has its own plan (`docs/features/sme-ledger/`) and is a separate task.

## 6. After expense management

Start only when section 8 is met for expense management and the owner says to continue. Order comes from the ranked table in `docs/features/FEATURE_INVENTORY.md` ("Prioritized comparison"). It predates recent work: recheck each finding against current source first and record "already fixed", "confirmed" or "not reproducible".

| Rank | Area | First action |
| --- | --- | --- |
| 1 | Web and admin dashboard authorization (CW-WEB-02, CW-ADM-01..03) | Trace server-action exposure; add authorization-negative tests. Not proven exploitable. Local only. |
| 2 | Salary and PAYE parity (CW-MOB-07) | Find every client/server implementation; verify rates with the official Ghana source before any change. |
| 3 | Notification preference fallback (CW-MOB-14) | Confirm consent requirement with owner; test the failed-read path. |
| 4 | Budget history, edit conflicts, cycle rollover (CW-MOB-04/05) | Much of history and conflicts is done; check date-triggered Savings rollover. |
| 5 | MoMo import release readiness (CW-MOB-13) | Policy, migration, secret and device gates. Keep flags off. |
| 6 | Debt payoff accuracy and payment reconciliation (CW-MOB-08) | Confirm interest model; test partial failure and idempotency. |
| 7 | SME VAT and sync (CW-MOB-10) | Own plan in `docs/features/sme-ledger/`; account switch, offline, conflicts, batch OCR retry. VAT needs specialist confirmation. |
| 8 | Lesson progress recovery (CW-MOB-11) | Distinguish empty from failed; offline completion. |
| 9 | Cash-flow forecast (CW-MOB-06) | Feature is disabled; ask launch intent before work. |
| 10 | Savings vault has no outflow (CW-MOB-09) | Owner decides tracker or ledger. |
| 11 | Pricing and billing state (CW-MOB-15) | Compare shown prices; test charge, webhook, entitlement in a controlled setup. |
| 12 | Recurring expense semantics (CW-MOB-05) | Owner decides whether due transactions are created. |
| 13 | Account deletion and phone auth (CW-MOB-01) | Identify function owner; verify cascade and cleanup. |
| 14 | Home partial data and prompt priority (CW-MOB-03) | First-run, offline, partial-failure states. |
| 15 | AI context, history, advice limits (CW-MOB-12) | Authorization, retention, quotas, output checks per function. |
| 16 | Admin campaign consent and retry (CW-ADM-03) | After rank 1. |
| 17 | Local financial-data handling (CW-MOB-16) | Data at rest, backup, queue cleanup. |

Not ranked there, so cover afterwards: onboarding (CW-MOB-02), T-Bill education (CW-MOB-17), server-managed configuration (CW-MOB-18), and anything else in the inventory with its own `IMPLEMENTATION_PLAN.md`. Before each area read its `CURRENT_STATE.md`, `IMPROVEMENTS.md` and plan. One area at a time; finish and report it before the next.

### UI passes for every feature (owner requirement, 2026-12-05)
Phases G (item 19, smooth state changes) and H (item 20, plain language) apply to **every feature with screens in the mobile app**, not only expenses. Same rules (section 4), same limits and same tests (E19a-c, E20a-b, using that feature's own actions).

- Areas: account settings and support, AI assistance, authentication, budget tracking, debt, financial literacy, home, T-Bill, MoMo import, notifications, onboarding, salary and tax, savings vault, SME ledger, spending insights and cash flow, subscriptions and billing, and any other screen found under `cediwise-mobile-app/app/`.
- Track two ledger rows per area, `G-<area folder>` and `H-<area folder>`, each with its own status under section 8.
- When an area is worked on from the table above, its two passes are part of finishing it. Areas not in the table, or with no other work, still get both passes.
- Shared components (dialogs, sheets, buttons, loaders, toasts): fix once, then check the screens that use them.
- Features behind a disabled flag: do not enable them. Check locally only if safe, otherwise record Not run.
- Subscriptions and onboarding follow their own handoffs; do not do the pass twice.
- These passes do not change expense management completion. Web and dashboard are not included unless the owner asks.

## 7. What to look out for

- A trigger or server rejection does **not** make a save fail in the UI; the write is queued by design.
- Check the database as well as the screen: count rows, sum amounts, read `version`. Look for duplicates after any retry.
- Queued writes for one record depend on each other's `expected_version`; test sequences, not only single actions.
- Release gate: apply `20261128180000`, `20261203120000` and `20261203130000` to the target **before** shipping this build. A server with only `...120000` rejects versioned deletes. Production has not been checked or touched.
- Dev-only "fetch failed" banners appear while offline and can cover buttons.
- The cash-flow screen is disabled by `SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED`; do not enable it.
- Source presence, test pass, simulator behaviour and production are separate evidence. Say which one you have.

## 8. Completion rules

An item is **Done** only when all of these exist:
1. Defect reproduced (or scenario run) with steps recorded.
2. For a code change: a test that failed before and passes after, `tsc` clean, full Jest passing.
3. Run on the device or browser it concerns, with a screenshot, plus a database check where data is written.
4. Evidence saved and the log entry written.

Otherwise use exactly one of: **Partial** (say what remains), **Blocked** (say what blocks and what you tried), **Not run** (say why), **Needs owner** (state the question).

- Never write Done for: code read but not run, unit tests standing in for a device check, one platform when both apply, or a subagent's claim you did not verify.
- Never delete, merge, reword or narrow an item to make it pass. New findings are added as new items.
- Do not stop because one item is blocked: record it and continue with the next.
- Do not end a phase or the run with any item lacking a status. Before reporting, recount the ledger against sections 5, 6 and 10 (one row per scenario ID) and open each evidence path to confirm it exists.
- Report counts (Done / Partial / Blocked / Not run / Needs owner) and list every item that is not Done. No "all complete" unless the counts show it.

Expense management is complete when items 1-20 all have a status, TypeScript is clean, full Jest passes (last full run 183 suites / 1645 tests), database tests pass (17 and 191), temporary triggers, injected faults and test cycles are removed, and CediWise containers are running.

## 9. Completion notes and checking prior work

Keep `docs/features/expense-management/CODEX_LOG.md` (and one `CODEX_LOG.md` per later feature folder).

**Before starting anything**, and at the start of every session or agent handover: read that log, the dated sections of `IMPLEMENTATION_PLAN.md`, the evidence folders, `git status` and `git log backup/wip-2026-12-03`. Do not redo a Done item unless code it depends on has changed; if it has, mark it **Recheck**.

At the top, a ledger with one row per item: `ID | item | status | platform | evidence path | date`. Create it with every item and every section 10 scenario ID as **Not run** before any work.

Below, one entry per item, written **as soon as it finishes**, not at the end:

```markdown
### <ID> <title> — <status> (<date>)
- Expo check: one instance on 8081 (pid)
- Did:
- Changed files:
- Tests: <command and counts>
- Device / database evidence:
- Not verified:
- Left over / cleanup:
```

Also record decisions the owner made, with the date.

## 10. Test scenarios

Format: **setup → action → expected**. `E` = expense items in section 5 (same numbers); `R` = ranked areas in section 6; `U` = unranked. R and U scenarios are starting points written from the inventory, not from a fresh code read: confirm the behaviour exists, add missing cases, and mark a wrong assumption rather than forcing a pass. Run each on every platform it applies to. For every write, also check the database; for every offline case, also check after relaunch for duplicates.

### Baseline for every screen
Loading, empty, success, error, offline, retry, app killed mid-action, double tap, account switch (no data crosses accounts), keyboard open and closed, 1.5x and 2x text, screen-reader labels. A failed read must never show as zero or empty.

### Expense management

| ID | Setup → action → expected |
| --- | --- |
| E1a | Offline, edit then delete one expense; change it on the server; reconnect → nothing deleted, "Delete anyway / Keep it"; Keep keeps the server row, Delete anyway removes it once |
| E1b | Same without the server change → edit and delete apply, no prompt, row gone |
| E2a | Conflict, force the local write to fail on "Use mine" → visible error, conflict kept, server unchanged; retry saves once |
| E2b | Same for "Delete anyway" → visible error, row kept; retry deletes |
| E3 | Expense with a note, open edit, tap the note, type → text is added at the cursor, not replaced |
| E4a | Unsynced SME draft only, sign out → warned with a count; "Stay signed in" keeps it |
| E4b | Offline lesson completion, sign out → warned or preserved |
| E4c | Forced sign-out, then a different user signs in → first user's queue not sent and not visible |
| E5 | Offline, set recurring end date before start; and queue two edits, change server meanwhile → invalid range rejected in the form; report which edit wins |
| E6 | Edit conflict, resolve both ways, with and without keyboard → list returns to full height, Export at the bottom |
| E7 | Draft written, new cycle starts → list shows the original category name; saves to the original cycle once |
| E8 | Recurring add/edit, focus each field → field visible, Save reachable without losing the field |
| E9 | Filter by bucket, category, month, search → header count and total match the database, or the stated reason is true |
| E10a | Bi-weekly and quarterly items → monthly equivalents match a hand calculation, two decimals |
| E10b | Start dates 29-31, short months, leap year → due dates follow documented behaviour |
| E10c | Skip an occurrence; log the same payment manually → no automatic ledger row, no double count |
| E10d | Pause, resume, end today, end yesterday, start tomorrow → totals include only active items |
| E11a | Expenses at 23:59 and 00:00 across a month edge, device zone Accra then UTC+/- → month grouping consistent, CSV dates UTC. Run the nonzero-offset device check on Android/`Pixel_9` during Phase D if the iOS picker cannot apply the zone. |
| E11b | Notes with `= + - @`, quotes, commas, newlines, emoji, very long → CSV opens intact, formulas neutralised |
| E11c | Export, save to Files, wait past expiry → saved copy complete; app temp file removed; no IDs or secrets in it |
| E11d | 1,000+ rows, scroll to oldest while filtering → no gaps or duplicates; export count and sum match |
| E11e | Export with an unsynced expense → blocked or clearly marked, never silently incomplete |
| E12a | Queue add, edit, delete offline, restore network without relaunch → each syncs once, markers clear |
| E12b | Airplane mode / real network loss and a flapping connection → no duplicates, no retry loop |
| E12c | Saved sign-in, server hung, cold start → app opens in about 8 s (time it) |
| E12d | Account A drafts and queue, switch to B, back to A → isolation holds; record what survives sign-out |
| E13 | Android reruns: E1, E2, E6-E8, server-paused "Syncing..." pill (one, no overlap, gone after reconnect), failed single save (sheet stays, one row after retry), keyboard on add/edit/recurring/search, filtered export |
| E14 | TalkBack and VoiceOver through add, edit, delete, conflict dialogs at 2x → every control named, state announced, nothing clipped |
| E15 | Review diff vs `528d9d5e` → each finding verified, fixed or recorded |
| E16 | Run both database tests; as user B, edit/delete/read user A's rows → all refused |
| E17 | Every acceptance case in the plan → one status with evidence |
| E18a | Free account → Export CSV → upgrade screen opens; no file created, nothing shared |
| E18b | Active trial, `budget`, `sme`, unexpired grace → export works as before |
| E18c | Expired trial, expired grace, pending payment → treated as free |
| E18d | Prepare while paid, tier becomes free, confirm → share refused, prepared export cleared |
| E18e | Cold start and offline → no paywall flash for a paid user; a free user cannot export while the tier loads |
| E19a | Slow, fast, failed and offline loads; add, edit, delete, filter → every change animates, no flicker, jump or blocked tap |
| E19b | Reduce Motion on → fades only; everything still works |
| E19c | Long list on `Pixel_9` while filtering and syncing → no visible stutter |
| E20a | Owner or a non-technical tester adds an expense, fixes a save error and exports without help → records where they hesitate |
| E20b | 2x text and screen reader → text complete, buttons name their action, no colour-only meaning |

Regression after Phase A and B: add one, add batch of three, edit, delete, interrupted batch retry (no duplicates), failed save, draft survives kill, search, export, budget totals match the list.

### Ranked areas

| ID | Scenarios |
| --- | --- |
| R1 | Call each privileged server action and route signed out, as a normal user, as admin → only admin succeeds; forged or expired session refused; no private data in the refusal; service-role key absent from client bundle |
| R2 | Salary at 0, each band edge -1/0/+1, very high, decimals, with and without SSNIT, before and after an effective date → mobile, web, literacy calculator and admin config agree with independently worked official figures; remote config missing, stale or invalid → last validated schedule or clear unavailability |
| R3 | Opt out, then make the preference read fail, offline, and cold start → behaviour matches the confirmed consent rule; no reminder scheduled for an opted-out user; opt back in schedules once; permission denied handled |
| R4 | More than 500 transactions → all reachable; two devices edit the same record → both versions kept for a choice; cycle end while app closed or offline → Savings rollover happens once on next open; reopen does not repeat it |
| R5 | Flags off → no entry point or SMS permission; with flags on locally: duplicate message, unknown format, reversal, fee, wrong account, permission denied → review before posting, no duplicate, no raw message or sender stored |
| R6 | Zero and non-zero interest, payment below, equal to and above balance → payoff date matches hand calculation or is labelled an estimate; payment saved but ledger write fails (and reverse), retry → applied once |
| R7 | Offline add/edit/delete then reconnect; two devices; account switch; batch OCR with one failing row; VAT threshold edges, refunds, inclusive prices; delete account → no duplicates or leaks, VAT shown as estimate |
| R8 | Failed progress read → not shown as zero; complete offline, kill app, reconnect → recorded once; two devices |
| R9 | Flag off → no widget or route reachable, including deep link; if enabling is approved: no income, negative balance, recurring items, history unavailable |
| R10 | Deposits, rollover twice, cycle change → balance matches deposits; wording does not imply money can be withdrawn unless it can |
| R11 | Every displayed price matches one source; test-mode charge → webhook → entitlement; duplicate and out-of-order webhooks, failed payment, expiry, cancel, offline entitlement. Never use live keys |
| R12 | Item due today, app closed for several cycles → matches the owner's decision; UI never implies a plan was paid |
| R13 | Delete a test account with data in every feature → server rows and local cache gone or documented retention; partial failure can be retried; phone auth: wrong, expired, reused code, rate limit |
| R14 | New user, partial setup, offline, one data source failing → one clear next action, no stale total presented as current |
| R15 | Signed out, another user's context, over quota, provider timeout, prompt injection in a note → refused or bounded; history cap honoured; advice labelled |
| R16 | Opted-out and suppressed recipients, double submit, retry after partial send (test provider only, no real sends) → nobody messaged twice or without consent |
| R17 | Inspect stored data and backups on a test device; sign out, delete account, switch user → financial data and queues handled as documented; nothing sensitive in logs |

### Unranked

| ID | Scenarios |
| --- | --- |
| U1 Onboarding | Fresh install, back and resume mid-way, kill, offline finish, invalid payday or income → budget created once, nothing lost |
| U2 T-Bill | Zero, large, decimal principal; each tenor; missing or stale rate → matches hand calculation, rate date shown, no made-up fallback |
| U3 Server config | Missing, malformed, newer-schema, rolled-back config; offline cold start; admin publish → last good value or safe default |
| U4 Other plans | One scenario per acceptance criterion in that feature's `IMPLEMENTATION_PLAN.md`, plus the baseline |

## Kickoff prompt

> Read `AGENTS.md` and `docs/features/expense-management/CODEX_HANDOFF.md`. You are the lead. First read CODEX_LOG.md if it exists, run Preflight P1 and P2, and create or update the ledger. Do the priority check at the top of section 5. Then work through phases A to H in order in this checkout, delegating as section 2 describes. Obey section 0 and the completion rules in section 8. Check for a single Expo instance before every test. Report after each phase with status counts, and stop for any decision, migration, commit, volume deletion or remote action. Start section 6 only when I say so.
