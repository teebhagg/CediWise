# Luna implementation instructions: CediWise mobile quality plan

**Purpose:** Implement and verify the CediWise mobile improvement plan from the existing audit findings. This is an execution runbook for Luna, not evidence that the work is already complete.

**Required order:** iOS simulator first, then Android emulator. On each platform, complete two independent Computer Use passes for every changed feature or fix. A source change, unit test, accessibility tree, screenshot without interaction, or run on the other platform does not substitute for a Computer Use pass.

**Evidence record:** Update [the mobile verification checklist](MOBILE_IMPLEMENTATION_VERIFICATION.md) while work happens. Preserve each failed run and attach new evidence after a correction. Mark a row **Double checked** only after all four UI cells pass on the same candidate build.

## Operating rules

1. Read `AGENTS.md`, `docs/architecture/SYSTEM_OVERVIEW.md`, `docs/architecture/MODULE_MAP.md`, and the relevant feature's `CURRENT_STATE.md`, `IMPROVEMENTS.md`, `IMPLEMENTATION_PLAN.md`, and matching audit before editing.
2. Record Git revision and dirty state, installed app/native versions, device and OS, feature flags, Supabase target, fixture aliases, and test-account state. Preserve all existing staged, unstaged, and untracked work. Do not reset, clean, stage, commit, push, deploy, submit to a store, or change hosted policies.
3. Use only the Docker-local Supabase project for fixture writes. Before each write, verify the API target is the local loopback endpoint or Docker service. Refuse hosted targets in all seed scripts. Keep secrets out of logs, screenshots, source, and client variables.
4. Make fixtures additive and idempotent. Use fictional people, businesses, descriptions, and accounts; GHS values; `Africa/Accra` dates; and stable fixture identifiers. Keep the existing dataset intact. Compare app rows and totals with independently computed SQL results and verify two owners are isolated by RLS.
5. Financial rules are high impact. Recheck current official Ghana Revenue Authority and SSNIT publications at implementation time; record publisher, exact URL, review date, effective period, units, population, and caveats in `FINANCIAL_RULE_SOURCE_LEDGER.md`. Add independent expected values at each band edge, threshold, rounding boundary, and effective-date transition. Do not sign off unsupported tax or business scenarios.
6. Work one coherent slice at a time: reproduce, implement at the owning layer, run focused checks, install the candidate, verify from normal app entry, record evidence, then move on. Tests are required for financial boundaries, sync order, paging, guide transitions, notification routing, and version comparison where regressions could escape.

## Ordered implementation and verification

### 1. Baseline, local data, and reproductions

- Reconcile the existing verification checklist with the current checkout and source. Do not rely on old audit counts without querying Docker-local Postgres.
- Reproduce: Android New Transaction date crash; iOS header title/inset return bug and Expenses collapse behavior; Home rendering before complete cards; Android long-list jank; startup waiting on onboarding video; Budget/Business 500-row truncation.
- Capture development measurements only as diagnostics. Build comparable release/profile candidates before making release-performance claims.
- Verify local auth, local mail, migrations, RLS, grants, and reachable iOS/Android endpoints. Use a local OTP account. Prove a fixture write survives app restart.
- Seed fresh, partial-setup, returning, guide-complete, and feature-guide-eligible accounts; empty/typical/heavy personal and Business history; 499/500/501 boundaries; 1,050 Budget and 720 Business stress histories; duplicate dates at page boundaries; month/year transitions; large values and long names; recurring, debt, vault, and reversal records where supported; two owners; announcement audiences/read states; OS notification states; and per-platform update-policy cases.

### 2. Crash, navigation, and native controls

- Fix the Android transaction date crash first. Exercise create/edit, open/select/cancel/reopen, system Back, keyboard open, one save, and relaunch. Compare the stored calendar date with the visible date; inspect every shared picker route.
- On iOS, keep Expo Router Native Stack as the owner of its navigation bar, title, collapse, Back gesture, and safe-area insets. Use `@expo/ui/swift-ui` native controls for app-owned controls: SwiftUI `Button`, `DatePicker`, `Picker`, `Menu`, native sheets, toggles, and alerts where they fit. Keep SwiftUI imports in iOS-only adapters and keep domain rules/callbacks shared. Verify installed SDK 57 types and runtime behavior.
- Remove duplicate custom title/inset layers from migrated routes. Check short and long lists, slow/fast/interrupted collapse, tab switch mid-scroll, child return, edge Back, first and last content clearance, and correct route title. Preserve Android visual language.
- Define and exercise the gesture contract: single tap and immediate feedback; scroll drag cancels button activation; menu uses its advertised gesture; picker supports selection/cancel/reopen; sheets dismiss only where safe; drafts survive protected dismissals; keyboard and platform Back recover; every gesture-only action has an accessible alternative.

### 3. Layout, clarity, and primary tasks

- Extend existing design tokens/components for spacing, typography, radii, status colors, button hierarchy, and motion. Inspect top/mid/bottom at compact and large sizes, light/dark modes, large text, long titles/amounts, banners, safe-area/tab clearance, keyboard, loading, empty, error, and offline states.
- Keep Add Expense directly reachable from Home and Budget. Keep one primary action and the highest-priority prompt visible on Budget; move secondary tools behind a clear label. Reduce steps with plain labels, sensible defaults, inline validation, reachable Save, and draft preservation.
- Use sync wording only after the corresponding event: “Saved on this device,” “Waiting to sync,” and “Synced.” Give failed saves/refreshes a clear retry. Motion is short, interruptible, and respects Reduce Motion.
- Walk every reachable screen, modal, sheet, menu, form, and enabled control. Record actual task confusion separately from assumptions; do not claim user research was conducted unless it was.

### 4. Guides, announcements, notifications, and upgrades

- Keep first-run setup short, resumable, skippable, account-scoped, and persistent across restart/reconnect/update. Anchor guide steps to visible ready controls. Keep optional help replayable. Show eligible returning users a dismissible “What’s new” guide keyed by stable feature revision without resetting completed first-run tours.
- Keep onboarding clips out of global app readiness. Load the active clip on guide entry, preload only the next, show a poster and text immediately, allow Next/Skip on playback failure, and release players on exit. Compare returning-user launch and first-guide readiness separately.
- Label the durable official-update inbox **Announcements**; it must work without push permission and unread counts include announcements only. Label delivery/consent controls **Notifications**. State the actual reminder cadence and OS permission state. Reminder links open their task; release pushes open the matching announcement and share read state. Handle warm/cold push responses once. Test excluded-audience access through both deep link and authenticated data access.
- Schedule local and remote reminders only after verified opt-in; test denied, granted, revoked, unavailable, and signed-out cases. Distinguish local scheduling from provider delivery and use test recipients.
- Use active per-platform Supabase `app_versions` policy, validate it, compare native versions numerically, and keep subscription Upgrade separate from Update CediWise. A confirmed mandatory gate blocks protected navigation/actions, preserves drafts/cache/pending writes, survives transient fetch failure, and clears after an eligible version or successful policy refresh. Test older/equal/newer binaries, malformed/missing policy, offline launch, competing foreground checks, failed store open, successful install, and rollback. Prove with an older binary that already contains gate code. Live activation and store distribution are separate operations and are not part of this local implementation run.

### 5. Data correctness, history, and performance

- Show an actionable screen as soon as fonts/session/shell are ready; prioritize active account and route data. Use cached data with freshness/sync status, stable placeholders without cache, bounded concurrency, and route-based media/data loading. Preserve queued-write and reconciliation order. Test cold signed-out, warm/cache, no-cache, slow/offline, reconnect, and fast account switching.
- Use virtualized history with stable date-plus-unique-ID cursors. Fetch bounded pages; query server for full-history search and period totals. Merge by ID, preserve local pending edits, and never delete older cache during bounded hydration. Verify 499/500/501 and records beyond row 500, equal-date boundaries, refresh during paging, create/edit/delete, Back, and retry at end of list.
- Use the same fixture, device, OS, network, refresh rate, scroll script, and build configuration for baseline and candidate. Capture at least ten cold starts and ten warm transitions per platform; report median/p90 first actionable screen and correct content, frame timing during list/sheet gestures, hydration requests/bytes, and memory after five navigation/scroll loops with idle samples.
- iOS: Instruments launch, Time Profiler, Allocations, and Animation Hitches on supported hardware. Android: Macrobenchmark or Perfetto launch/frame timing plus process memory snapshots. Investigate >10% median/p90 regressions and memory that does not level off. Release performance sign-off requires physical release/profile builds; state simulator/emulator limitations.

## Required Computer Use protocol

For each row and candidate, run these four independent visible UI passes in this order:

1. **iOS pass 1:** Reproduce the original trigger, then complete the normal journey and verify saved/displayed result.
2. **iOS pass 2:** Restore the documented starting state or relaunch, repeat the trigger, and exercise a distinct recovery, accessibility, account, layout, or data variant.
3. **Android pass 1:** Repeat the normal journey, including platform Back/gesture behavior.
4. **Android pass 2:** Repeat from a reset/relaunched start state and exercise a distinct recovery, accessibility, account, layout, or data variant.

Use Computer Use for visible taps, swipes, scrolling, typing, Back, and dismissals. Shell commands may prepare fixtures/builds and collect logs/traces, but shell input does not count as a UI pass. If Computer Use cannot exercise a gesture, record **Blocked** with the exact tool/device limitation. For an iOS-only native control change, verify equivalent Android behavior in both Android passes.

Each evidence entry must include feature/fix ID, candidate version/build, device/OS, fixture and account alias, timestamp, start state, action path, expected and actual result, and a screenshot/recording/log/query link. Keep the failure record and add fresh evidence after fixing it. Mark **Double checked** only when all four cells pass on the current candidate.

## Sign-off and rollback

- Finish with the populated checklist, route coverage appendix, fixture manifest and SQL expected totals, source ledger, matched performance report, and concise defect/blocker list.
- Sign off only with zero unresolved crashes, blocked primary actions, financial discrepancies, or cross-account data leaks. List every unexercised route and physical-provider dependency.
- Rehearse rollback for update-policy activation and new guides without deleting financial records. Verify local migrations against a disposable local Supabase project and prior-client compatibility. Do not apply migrations, update policies, send campaigns, publish builds, or perform hosted operations without the separately required authorization.
- Do not stage, commit, or push. Repository instructions require a separate explicit approval proposal before any commit.

## Current handoff state

At handoff, do not assume the plan is complete. The working checklist records actual source/test/device evidence and remaining blockers. Source presence is not device, provider, hosted, store, or release evidence. The current local source includes partial changes for native iOS controls/headers, update policy, lazy onboarding media, and history pagination; these require the four platform passes described above.
