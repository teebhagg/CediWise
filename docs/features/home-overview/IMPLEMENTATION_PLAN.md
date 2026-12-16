# Home overview: implementation plan

**Feature ID:** CW-MOB-03
**Last reviewed:** 2026-12-02
**Status:** A1, B1 and C1 source work is implemented. Focused Home/A1 tests, ESLint on changed files, and TypeScript pass; the iOS and Android development builds succeeded. Local Supabase is running and its REST API responds HTTP 200 on loopback and the configured LAN address. The Android local QA journey verified large-text Add expense layout, profile and Vault retry recovery, and the returning-visit summary link with a synthetic expense that was removed after verification. The iOS simulator is currently on Home but shows first-run budget setup and a profile-stale notice; tapping profile retry did not clear that notice in this run. The full mobile suite last ran 1,486/1,488 passing, with two unrelated failures. C1.2a is complete from Android device evidence. A1.4, B1.4, and C1.4 still need the remaining checks listed in their rows; do not treat the earlier build or source tests as completion of those device/integration gates.
**Completion boundary:** A1/B1/C1 local source implementation is complete. The three unchecked `.4` items are remaining integration/device/E2E/review gates, not missing implementation claims; the iOS profile retry issue remains unresolved validation evidence.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Home composes budget, profile, notification, connectivity and navigation state; upstream freshness is a dependency. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. A1 source work is implemented; B1 has a prompt-suppression slice; C1 has a local transaction summary source slice. Scenario, device and integration verification remain open as recorded below.

## Verification update — 2026-12-16

iPhone 17 Pro / iOS 26.3 simulator against local Supabase. No Android or physical-device check. Commits `c6703381` to `b33fa066` on `dev`, unpushed at the time of writing. `c6703381` alone fails `heroNativeControlCoverage.test.ts`; `86a39484` fixes it.

- **Fixed:** the Home retry buttons ignored taps (`c6703381`, `86a39484`). The stale-data retry cleared its card on device. The budget retry registered taps; recovery was checked only with a temporary write through the app, on the earlier button version.
- **Fixed:** the batch What's New card's actions did nothing when the newest entry was snoozed (`efda3037`). "See how" verified; "Dismiss" not tapped.
- **Fixed:** the feedback prompt covered sync and recovery warnings (`0d8f2b2e`) and could open during a tour (`f7f490ff`). Both verified on device. The same tour rule covers store review, which is disabled in development builds.
- **Fixed, unit test only:** the reminder opt-in could appear before What's New history loaded (`b33fa066`). Notification permission is already granted on this simulator, so it was not reproduced.
- **Checked:** What's New "See how" (batch card, Savings Vault entry, single MoMo card) and feedback-then-What's-New ordering.
- **Drift recorded:** the blocking MoMo intro is retired (`showMoMoImportIntro = false`, `a446fb1b`); MoMo is announced through What's New. Its unused code remains.
- **Android (Pixel_9 emulator), later the same day:** with Kong stopped, a Budget pull-to-refresh kept the totals and showed "Offline"; after restart the chip cleared, budget requests returned 200 and the health score returned after a short delay (A1.4 budget-history recovery). The Home stale-profile card also cleared on "Try again".
- **Also changed:** the other `self-start py-2` buttons have a 44px minimum touch size; these were not tapped on device.
- **Import MoMo (iOS):** a Shortcut-style link reached review and saved to the local database through a locally run import API. The screen now says "MoMo import available" and offers 2, 7 and 30 days through a user-created Shortcut named "CediWise MoMo". The Shortcut itself and the deployed API are unverified.
- **Agreed and built:** the account recovery reminder shows alone with a 7-day "Later"; Home offers a new cycle when the cycle has ended; the three sync cards are one. Unit and Home render tests pass (254 suites, 2128 tests); none of these three states was seen on device.
- **B1.4 remains open:** device checks of those three states, and a review of the new changes.

## Verification update — 2026-12-01

### Home prompt order — 2026-12-02

- “What’s new” is now first in the Home prompt stack. The reminder opt-in is withheld while that card is visible, then appears after its snooze/dismiss action; reminder display also waits for feedback, MoMo intro, pending sync and recovery blockers.
- iPhone 17 Pro / iOS 26.3.1 confirmed the “What’s new” card first and the reminder card after selecting “Remind me later.” Focused prompt-priority tests pass (9/9); ESLint, TypeScript and `git diff --check` pass.
- This closes the reported What's New/reminder ordering issue. B1.4 remains open for broader device-level prompt combinations and the full standards/spec review.

### Final device and local-integration check — 2026-12-01

- Local Supabase remained healthy: REST returned HTTP 200 on loopback and `192.168.1.230:54321`; Docker published the gateway on all interfaces. Android emulator connectivity is restored and both its LAN and emulator-host routes to port 54321 accept connections.
- Android Pixel 9 Pro API 36.0: the normal-text Add expense sheet opened at the large detent with both footer actions visible. The prior large-text run at font scale 1.3 verified full-width stacked Add another/Save expense actions without clipping; system font scale is now restored to 1.0. The offline/reconnect run verified Profile and Vault warning cards and their retry controls; after restoring connectivity, each retry removed its warning. A synthetic ₵0.01 expense was saved to the local QA account, shown in “Since your last visit,” opened the Expenses route from the summary action, and was deleted; its exact local row count returned to zero.
- Android's final screen is back on Budget with the tour dismissed. It retains an unavailable-totals message from the interrupted refresh; the host and emulator can reach the local gateway, but a successful budget-history retry was not confirmed in the final session.
- iOS iPhone 17 Pro / iOS 26.3.1: the app relaunched and Home rendered, but this simulator account is at first-run budget setup. Profile retry was tapped; the stale-profile notice remained visible. The app logs show refused connections to the prior development-bundle port 8082 while Metro currently listens on 8081. Local Supabase itself is healthy; iOS post-reconnect recovery is therefore not counted as verified.
- Automated checks from this implementation pass remain: focused Jest 4 suites / 30 tests, focused ESLint, `tsc --noEmit --pretty false`, and `git diff --check` passed. Hook-wide ESLint still reports pre-existing React Compiler/setState-in-effect findings; the full mobile suite has two unrelated failures, last recorded as 1,486/1,488 passing. The shared local aggregate reader is covered for concurrent deduplication, bounded caching, retry after transport failure, revision/account isolation and stale-recovery limits; independent review found no blocking issue.
- Evidence updates: **C1.2a completed** on Android. **A1.4 remains partial** pending a confirmed budget-history recovery and iOS retry recheck. **B1.4 remains open** pending device-level simultaneous-prompt coverage and a fresh full-route standards review. **C1.4 remains partial**: the local Android auth/persistence/summary/deep-link flow passed, but the remaining cross-feature E2E and standards/spec review have not been completed.

- **Source:** Routine Home prompts now wait for feedback, MoMo intro, pending budget sync, recovery/offline state, and the visible What's New card. MoMo intro eligibility also requires first-time setup, an available import route, a ready budget, no recovery/pending sync, and a completed/dismissed tour (or a one-day wait after an unfinished tour). C1 visit summaries are account-scoped, deduplicate transaction IDs, validate amounts/timestamps, and suppress first-visit/empty/unavailable cases. No schema or API change.
- **Automated:** Focused ESLint and `npx tsc --noEmit --pretty false` pass. Focused Home/A1 regressions pass: 9 suites, 76 tests. New summary and prompt policy utilities pass 30 tests at 100% statement/branch/function/line coverage. Full suite: 152 suites, 1,488 tests; 150 suites / 1,486 tests pass. The remaining failures are `heroNativeControlCoverage.test.ts` (eight raw controls in non-Home files after routing `VitalHeroCard` through the shared adapter) and `subscriptionTierCache.test.ts` (offline-tier expectation).
- **Local backend:** Supabase REST returned HTTP 200 at `127.0.0.1:54321` and the configured LAN host `192.168.1.230:54321`; the local Docker services were healthy. This verifies local service availability, not production state.
- **iOS simulator:** iPhone 17 Pro / iOS 26.3.1 rebuilt app displayed the authenticated local account, budget values, and recent QA LOAD transactions. The Add expense button plus and label appeared centered at normal text size. A prior interaction opened the Add expense sheet and closed it without saving. The summary card appeared with 5 new expenses (₵110.80) in the earlier returning-visit session; the current session no longer shows it after the visit boundary advanced, so its direct link remains unverified. Large-text layout and per-domain retry/reconnect actions remain open.
- **Android emulator:** Pixel 9 Pro API 36.0 rebuilt app launched into first-run budget setup with a stored QA account. It has no configured budget, so budget-dependent Home actions and their retry states could not be exercised without changing account setup data. The local stack is available on the configured LAN host; no Android transaction screen was observed in this first-run state.
- **Remaining exit gates:** A1.4 large-text action and per-domain retry/reconnect checks; B1.4 prompt collision integration/E2E and manual review; C1.2a direct summary-card navigation on a returning account; C1.4 persistence/auth integration, full cross-feature E2E, and standards review. No expense was saved during this verification.

## Source recheck — 2026-11-28

This is a static review of the current working tree, not a device or production verification.

**Implementation update:** Home no longer shows unavailable budget totals or an unavailable Vault balance as zero. Local budget read failure retains prior in-memory state and queue; account switches clear prior-account state; malformed saved budget/queue data is rejected. Budget remote hydration, profile refresh and Vault refresh expose errors while retaining known values, with targeted Home retry actions. The focused A1 checks pass: 27 tests across 6 suites (budget/storage failure and account-switch, Vault idempotency, inbox audience/error contracts). Android Pixel 9 Pro API 36.0 showed the Offline indicator and inbox error while retaining budget values; after reconnecting, “Try again” cleared the inbox error card. After the latest native build, the updated Android Home was visually checked at standard text and font scale 1.3: all three budget metrics, health labels, calculator action, Add expense label and Vault heading remained readable. The emulator font scale was restored to 1.0. On iPhone 17 Pro / iOS 26.3.1, the large-text retest now confirms stacked summary metrics and health labels, plus Vault description/badge and Monthly activities text wrapping within their cards. The Add expense control remains in the accessibility tree with its full label, but its caption was not isolated for a fresh visual check after the final button adjustment. The simulator text-size setting was restored to standard. Domain-specific budget/profile/Vault retry checks and iOS failure injection remain open. The focused lint passes when the pre-existing Vault `Date.now()` purity warning is excluded; the standard focused run reports that existing warning. A focused typecheck remains blocked by the unrelated `smeSync.serialization.test.ts` type error. A prior full mobile Jest run had one failure in an unrelated literacy control-coverage test.

| Item | Assessment | Evidence and revised direction |
| --- | --- | --- |
| A1: unavailable, stale and empty data | **Source implementation complete; partial Android offline evidence.** | Missing budget totals/Vault balance render as unavailable. Home gates on the active account's budget load; local budget read failures preserve known values/queue and show retry. Remote errors for budget, profile and Vault remain visible with targeted retry; inbox failure is user-scoped. On Pixel 9 Pro API 36.0 with airplane mode enabled, Home retained visible budget totals during a failed refresh. Per-domain failures and iOS failure injection remain open. No freshness timestamp is shown, since current sync timestamps do not prove remote success. |
| A1: inbox | **Source implementation complete; Android error and retry recovery verified.** | Home shows inbox refresh error and inbox-only retry, scoped to the authenticated user. On Android, airplane mode produced “Updates couldn't refresh”; after connectivity was restored, tapping “Try again” removed the error card and the unread badge remained. Normal iOS Home interaction was observed, but iOS inbox failure injection remains open. Pull-to-refresh does not explicitly refresh the inbox. |
| A1: freshness timestamps | **Still open.** | `lastSyncRunEndedAt` is queue-run completion, not proof of successful remote state; do not use it as a Home freshness time. Source now surfaces remote errors for budget/profile/Vault, but a shared success timestamp/contract is not implemented. |
| B1: primary action | **Partly outdated.** | Setup uses `DiscoveryHeroCard`; after setup Home already promotes Add expense when a cycle and categories exist. Investigate the missing-action cases and validate its priority before replacing it. |
| B1: prompt stacking | **One source-level collision addressed; broader hierarchy still unvalidated.** | MoMo intro already excludes active tours and a visible feedback prompt; store review previously checked feedback only. Store review is now deferred while the MoMo sheet is open, and the optional What's New card is hidden while either blocking prompt is visible. These changes prevent the identified overlaps without changing dismissal state. The primary action is already setup guidance or Add expense when eligible. Simultaneous prompt eligibility still needs deterministic scenario validation and user input before broader hierarchy changes. |
| C1: change summary | **First source slice implemented; broader events and validation remain open.** | The existing What's New card promotes feature guides, not personal changes since a visit. Home now summarizes locally available, account-scoped budget transactions created between visits and links to Expenses. This does not report sync completion, cycle rollover or unread product changes. Scenario/device checks and the full integration pass remain open; do not interpret a sync-run timestamp as successful sync. |

**Revised order:** (1) finish A1 failure UI/retry verification; (2) validate B1 prompt combinations and resolve any hierarchy decision; (3) validate C1 visit-summary scenarios; (4) complete the cross-feature integration, E2E and standards/spec review once all A, B and C source work is in place. Additional C1 event types remain deferred until their event semantics are established. Do not assume these product questions block independent correctness fixes.

**B1 progress:** The route now suppresses the optional What's New card while the feedback modal or MoMo intro sheet is visible. The native store-review request also checks both blockers before scheduling and immediately before requesting review. Focused ESLint and diff whitespace checks pass. TypeScript currently stops at a pre-existing error in the already-modified `utils/taxSync.ts:175` (`void | null` returned where `void` is required); no type error from the B1 files was reported. This is a narrow source-level fix; no device prompt collision was reproduced or manually forced. The remaining B1 work is deterministic overlap coverage and a user-validated hierarchy for secondary notices.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream status contracts: CW-MOB-04 budget, CW-MOB-14 notifications, CW-MOB-02 onboarding and CW-MOB-13 import.

**Open decisions for the affected design work:**
- What is the single primary action for a user whose budget is already set up?
- Which alerts outrank routine setup and product prompts?
- How fresh must the totals be, and should Home show a last-updated time?
- Which summary cards are core versus contextual?

## Data, compatibility, synchronization and offline

Prefer presentation-only changes. A new change summary needs stable event IDs/timestamps and must not infer freshness from incomplete ledger pages.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

The original work packages below retain their proposed acceptance criteria and test scenarios for reference. Where they conflict with the source recheck above, the recheck and revised order take precedence; they are not evidence that each proposal has been approved or implemented.

### A1 — Preserve loading/error/stale distinctions for each summary domain

- **Priority / effort:** P2 / M.
- **Original behavior at review:** Home composed budget, profile/vitals, notification, connectivity and other state domains without exposing all partial fetch outcomes. Implemented behavior and remaining verification are recorded in the source recheck above.
- **Intended behavior:** Track freshness/error per summary, keep last-known data visibly stale, and make retry target the failed domain instead of resetting the whole dashboard.
- **Expected user outcome:** Prevents a failed fetch from looking like zero income, no activity or a complete current balance.
- **Dependencies:** Budget/profile/notification store contracts and offline banner.
- **Risks:** More status UI can increase clutter; group errors and avoid false alarm states.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/(tabs)/index.tsx
  - File: cediwise-mobile-app/components/features/home/useHomeScreenState.ts
  - Data/API contract: Budget/profile/notification store contracts and offline banner.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** A partial failure never renders failed data as zero; valid empty and stale are distinct; retry targets only failed domain.
- **Architecture decision:**
  - Preferred approach: Track freshness/error per summary, keep last-known data visibly stale, and make retry target the failed domain instead of resetting the whole dashboard.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Prefer presentation-only changes. A new change summary needs stable event IDs/timestamps and must not infer freshness from incomplete ledger pages.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write failing behavior tests.** Storage/store tests cover corrupt local reads, queue preservation, retry recovery and account-switch isolation.
  - [x] **A1.2 Implement the source behavior.** Budget, profile, Vault and inbox outcomes are surfaced; targeted retry controls exist; missing budget/Vault totals are not shown as zero.
  - [x] **A1.3 Preserve data and recovery semantics.** No schema change. Last-known data and pending budget queue are retained on read/remote errors, account switches clear old-account data, and existing Vault rollover idempotency tests pass.
  - [ ] **A1.4 Complete UI failure integration and manual review.** Partial: Android large-text Add expense actions are stacked and visible at font scale 1.3; at normal text the sheet opens at the large detent. Android Profile and Vault retry controls cleared their warning cards after connectivity was restored. Android budget-history recovery remains unconfirmed after the final interrupted refresh. On iOS, Home rendered with a profile-stale notice; tapping retry did not clear it, and the development bundle is attempting the old port 8082 while Metro listens on 8081. Recheck the iOS dev-client connection and retry before closing this item. Android 2026-12-09 (Pixel_9 emulator, RAM raised 2048 to 3072 MB; config backup kept): Home renders at font scale 1.3, and the Add expense sheet shows 'Add another' and 'Save expense' stacked and fully visible. Budget-history recovery after an interrupted refresh is still not confirmed, so the box stays open. Budget-history check 2026-12-09 (Android Pixel_9, 3 GB): Budget loaded online; with Kong stopped, pull-to-refresh showed the Offline chip and kept the last totals (Needs C58.12/C1,575.70, Savings C0.00/C1,575.70); after Kong restarted, a second pull-to-refresh cleared the Offline chip, showed the 100/100 On-track score and kept the totals. The earlier 'unavailable totals' message from the interrupted refresh did not reappear, so that exact state was not reproduced. Evidence: docs/audits/evidence/2026-12-09-budget-history-recovery-android/. Box stays open until the original unavailable-totals state is reproduced and recovers. Budget unavailable-totals state (2026-12-09, Android): not reproduced. Signed in with the local dev account; clearing the cached budget state needs write access to the debug app database, which was denied. Record stays open until this state is reproduced and recovers after reconnect. Evidence 2026-12-09 (iOS simulator, iPhone 17 Pro): offline Home showed the stale-data notice and Offline chip; Try again offline kept the notice; after Kong restarted, Try again cleared the notice and chip. The earlier port 8082/8081 mismatch no longer applies (Metro on 8081). Android large-text and budget-history recovery not completed: on 2026-12-09 the Android dev build returned to the launcher after the splash, so the Android run is blocked; evidence in `docs/audits/evidence/2026-12-09-home-overview-retry/`. Box stays open. Reproduced 2026-12-10 (Android Pixel_9, local Supabase, no database write): with Kong stopped, saving a ₵5 Groceries expense offline showed 'Spending totals unavailable while history refreshes' on Budget, with Needs/Wants/Savings shown as dashes. After Kong restarted and a pull-to-refresh, 'Sync successful' appeared and totals returned (Needs ₵607.51 / ₵1,575.70). A cold start offline without a saved change did not reproduce it. Evidence: docs/audits/evidence/2026-12-10-budget-unavailable-totals-cold-offline/. The unavailable-totals record is closed; the item stays open for the separate standards/spec review.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Component/integration cases for cold load, no budget, partial API failure, stale cache, offline recovery and refresh rejection.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not hide security or sync failures. Stage new summary UI internally if a flag exists; do not invent a broad flag.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Establish one primary next action and reduce prompt stacking

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** Home already promotes setup guidance or Add expense when eligible. The What's New card can overlap visually with the feedback modal or MoMo intro sheet; store review previously deferred only to feedback. Home does not render sync banners. Source path: `cediwise-mobile-app/app/(tabs)/index.tsx`.
- **Intended behavior:** Prioritize a single primary action by setup/sync/budget status; group secondary notices into a compact inbox/section and define dismissal persistence.
- **Expected user outcome:** Helps users find the task that improves their finances instead of navigating competing calls to action.
- **Dependencies:** Onboarding, budget, MoMo, notification and feedback eligibility state.
- **Risks:** An incorrect priority rule can hide urgent sync or security issues.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/(tabs)/index.tsx
  - Data/API contract: Onboarding, budget, MoMo, notification and feedback eligibility state.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Prioritize a single primary action by setup/sync/budget status; group secondary notices into a compact inbox/section and define dismissal persistence.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Prefer presentation-only changes. A new change summary needs stable event IDs/timestamps and must not infer freshness from incomplete ledger pages.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define the seam and verify prompt eligibility with deterministic fixtures.** Tests cover incomplete/complete setup, tour timing, disabled import, pending sync, recovery, feedback, MoMo, What's New visibility and store-review blockers. Device-level simultaneous prompt timing remains part of B1.4.
  - [x] **B1.2 Implement a focused prompt-suppression slice.** What's New now waits while feedback or MoMo is visible; store review checks those same blockers before scheduling and requesting review.
  - [x] **B1.3 Preserve existing persistence and recovery behavior.** No schema, API or dismissal changes; suppressed What's New remains eligible to reappear after the blocking prompt closes.
  - [ ] **B1.4 Complete integration, E2E and review.** Source and deterministic eligibility tests pass. The iOS simulator verified What's New → reminder after snoozing What's New, reminder dismissal, and the personalized Home → Budget tour. The Android Pixel 9 Pro API 36.0 emulator also completed the Home → Budget tour across snapshot, recent activity, budget overview, categories, and spending; Back/Next/Finish behavior and final overlay dismissal were visually checked. Focused tests cover concurrent display/snooze metadata writes. The What's New “See how” route was not tapped on-device; device-level combinations with feedback/MoMo and a fresh full-route standards/spec review remain open.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Build deterministic state fixtures for first run, complete budget, overdue cycle, pending sync, import disabled and multiple simultaneous alerts; validate with users.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not hide security or sync failures. Stage new summary UI internally if a flag exists; do not invent a broad flag.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add a concise “what changed since last visit” summary

- **Priority / effort:** P3 / M.
- **Current behavior (evidence):** Home already derives recent expenses and unread announcement state; no unified change summary is documented. Relevant source: `cediwise-mobile-app/app/(tabs)/index.tsx`.
- **Intended behavior:** Add a concise, account-scoped summary of meaningful changes with a clear destination. Start with locally available budget transactions created between Home visits. Add sync outcomes, cycle rollover and unread product updates only when their event contracts and deep links are verified.
- **Expected user outcome:** Makes return visits more useful and reduces time spent reopening multiple tabs.
- **Dependencies:** Stable transaction creation timestamps for the first slice. Budget queue outcome events, cycle events and notification state are additional inputs for later slices.
- **Risks:** Duplicate/noisy summaries or stale events can reduce trust.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/(tabs)/index.tsx
  - Data/API contract: Existing budget transaction `id`, `userId`, `createdAt`, and amount fields; deduplicate by transaction ID and key the AsyncStorage visit timestamp by account ID. No API or schema change.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Summarize only meaningful changes such as budget sync completion, new entries, cycle rollover and unread product updates, with clear deep links.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Prefer presentation-only changes. A new change summary needs stable event IDs/timestamps and must not infer freshness from incomplete ledger pages.
- **Dependency-ordered task checklist:**
  - [x] **C1.1 Define the behavior seam and add public utility tests.** The seam is local, account-keyed visit storage plus unique transaction ID/user/timestamp/amount filtering; tests distinguish independent expected summaries and storage failures.
  - [x] **C1.2 Implement the first source vertical slice.** Output: Home summarizes unique, locally available budget transactions created after the previous visit and links to Expenses. Acceptance: account-scoped source behavior is implemented and changed files pass ESLint; `git diff --check` is clean. **Completed 2026-11-28.**
  - [x] **C1.2a Verify summary scenarios.** Automated tests cover first visit, empty interval, storage failure, account switch, duplicate IDs, amount/date filters, time boundaries and account-keyed persistence. Currency formatting is covered by the shared formatter tests. On Android, a returning account showed the summary for a synthetic local expense; tapping it opened Expenses and showed the matching row. The test row was removed and verified absent afterward.
  - [x] **C1.3 Preserve data and recovery semantics.** No schema/API change. Only an account-keyed local visit timestamp is persisted; storage failures suppress the optional summary without blocking Home. Account isolation and read/write failures pass deterministic tests.
  - [ ] **C1.4 Complete integration, E2E and review.** The local Android QA account completed an authenticated expense-save → returning-visit summary → summary deep-link → row verification → cleanup flow against local Supabase. This closes that narrow integration/E2E path. Broader cross-feature E2E and separate standards/spec review remain open.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Event-to-summary unit tests and navigation tests for cold/warm starts, read state and dismissed summaries.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not hide security or sync failures. Stage new summary UI internally if a flag exists; do not invent a broad flag.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Verification commands and evidence

Verification update above supersedes the 2026-11-28 checks. The full-suite failures and unreachable simulator backend are current blockers; do not claim full integration or E2E completion from source tests or build success.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
