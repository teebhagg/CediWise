# Phase A follow-up — E1a / E1b — 2026-12-03

## Outcome: Partial; persisted conflict prompt surfaced after relaunch

The booted iPhone 17 Pro displayed synthetic expense `PA-E1A-test-1203` with a queued edit at ₵0.02. While offline, I deleted it through the app and confirmed it disappeared from Expenses. The server still held the original row at ₵0.01/version 1 after the local delete, confirming it had not synced. The lead then updated only this guarded local test row to ₵0.03/version 2.

After reconnecting, the app initially showed two pending operations (`delete_transaction`, `update_transaction`); Retry all failed with `fetch failed: UnexpectedException: Could not connect to the server. (at ExpoModulesCore/Promise.swift:56)`. A read-only simulator Safari check of `http://192.168.1.230:54321/auth/v1/health` succeeded and returned GoTrue v2.197.0. Directly relaunching CediWise later showed Home with one new expense at ₵0.03 and Queue with zero pending items. Opening Expenses then surfaced the persisted conflict prompt: “This expense changed elsewhere”; “Theirs: ₵0.03 · Groceries · PA-E1A-test-1203”; “You deleted an older version of it.” Accessible controls were “Delete anyway” and “Keep it.” I selected “Keep it” once; the dialog dismissed and Expenses showed the synthetic row at ₵0.03. The lead ran a fresh P2 and database query after the choice: exactly one row remains, `7b47b66b-e5e8-4f7a-87ae-7d396e6203fa`, note `PA-E1A-test-1203`, amount ₵0.03, version 2.

### Approaches tried

1. CUA app inventory did not list Simulator, and the standalone `/Applications/Simulator.app` path was absent. `cua.getApp("com.apple.iphonesimulator")` returned `Invalid app`.
2. `cua.getApp("com.apple.dt.Devices")` attached to the running iPhone 17 Pro and exposed the accessibility tree. I deleted the synthetic row offline; after confirmation, it disappeared from the 15 loaded expenses.
3. `simctl openurl ... cediwisemobileapp:///expenses` restored Expenses. `simctl openurl ... cediwisemobileapp:///queue` exposed the pending operations and concrete fetch failure. Retry all left both operations pending.
4. `simctl openurl ... http://192.168.1.230:54321/auth/v1/health` opened Safari in the simulator and returned the GoTrue JSON health response, showing simulator-to-Kong/Auth connectivity.
5. After relaunch, Queue showed Pending 0. Opening Expenses surfaced the conflict dialog. I selected “Keep it”; the dialog dismissed and the row appeared in Expenses. The lead independently verified exactly one database row at .03/v2.
6. For the second pass, only local `supabase_kong_CediWise` was stopped after owner approval. The app accepted an offline edit to ₵0.04 and showed “Not synced yet”; I then deleted that isolated synthetic row after fresh P2. Expenses showed 15 records / ₵195.00, and Queue showed Pending 0. The lead's subsequent local DB query found zero rows for the exact synthetic note; Kong was healthy. The lead classifies this as E1b (offline delete with unchanged server state), not E1a Delete anyway.

### Expo check

P2 was run before each device test/action group and before DB verification: exactly one listener on 8081, PID 71838, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`; `curl localhost:8081/status` returned `packager-status:running`.

### Evidence

- `E1a-prestate.png`: initial screenshot with queued synthetic row.
- `E1a-deleted-offline.png`: Expenses after local delete; test row hidden.
- `E1a-after-openurl.png`: Expenses after the Expenses deep link; no conflict prompt.
- `E1a-queue-retry-error.png`: Queue screen after Retry all; sync error and both pending operations.
- `E1a-network-health-response.png`: Safari response from local Kong/Auth health endpoint.
- `E1a-queue-cleared-after-relaunch.png`: Queue after relaunch, showing Pending 0.
- `E1a-conflict-after-relaunch.png`: conflict prompt after opening Expenses, before choosing.
- `E1a-keep-it-list.png`: list after selecting Keep it, with `PA-E1A-test-1203` visible at ₵0.03.

The E1a Keep it branch is verified by screenshot and a fresh database row/count check. The second pass was reclassified as E1b based on the unchanged-server check.

## E1b — relaunch verification

After the offline delete and queue-empty state, the lead verified Kong healthy and zero database rows for `PA-E1A-test-1203`. I ran elevated P2 immediately before relaunch/deep-link verification: exactly one Expo listener on 8081 (PID 71838), cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`, and `packager-status:running`. I terminated and relaunched `com.cediwise.app` via `simctl` (launch PID 9933), opened Expenses, and confirmed the list showed 15 expenses / ₵195.00. Searching the exact synthetic note returned “No expenses match your filters.” No further data writes occurred.

Screenshots: `E1a-wifi-settings-no-result.png`, `E1a-after-kong-stop.png`, `E1a-edit-progress.png`, `E1a-delete-confirmation-warning.png`, `E1a-deleted-offline-second-pass.png`, `E1a-delete-queue-empty.png`, `E1b-expenses-after-relaunch.png`, `E1b-search-absent-after-relaunch.png`.

Earlier attempts before owner approved the container stop: Control Center opened via top-right swipe but showed three Wi-Fi bars; its accessible Wi-Fi status control did not expose an off toggle and a long-press entered Add Controls edit mode. Settings main had no Wi-Fi/airplane rows. `App-Prefs:root=WIFI` opened Settings → Apps; `prefs:root=WIFI` failed with LSApplicationWorkspaceErrorDomain code 115; Settings Search for Wi-Fi returned no results. No host firewall or other container was changed.

## E1a — server-changed Delete anyway branch

The user approved the action-time Delete tap for synthetic row `PA-E1A-delete-1203`. With local Kong stopped, the offline edit to ₵0.02 was queued, and Delete hid the row locally. Expenses showed a fetch failure while offline. The lead verified the server row was still ₵0.01/version 1, then applied a guarded update to this synthetic local row only, producing ₵0.03/version 2. The approved local `supabase_kong_CediWise` container was restarted and verified healthy.

After relaunch, the conflict dialog showed “Theirs: ₵0.03” and “You deleted an older version of it.” The user separately confirmed choosing Delete anyway. The app returned to Expenses showing 15 records / ₵195.00 with the test row absent and no retry/error prompt. The lead's independent local DB verification returned count 0 for exact ID `875617f4-3b82-4720-bf9e-0befc84f417b` and note `PA-E1A-delete-1203`.

P2 passed before each device action/capture and DB verification: one Expo listener PID 71838 on 8081, cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`, `curl localhost:8081/status` returned `packager-status:running`. Kong is running healthy.

Screenshots:

- `E1a-delete-offline-hidden-fetch-error.png`
- `E1a-delete-anyway-conflict-before-choice.png`
- `E1a-delete-anyway-post-choice.png`
