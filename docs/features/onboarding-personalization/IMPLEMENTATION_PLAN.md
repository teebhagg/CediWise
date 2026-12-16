# Onboarding and personalization: implementation plan

**Feature ID:** CW-MOB-02
**Last reviewed:** 2026-12-01
**Status:** Visual onboarding walkthrough and app appearance accepted by the user on 2026-12-01 after the Budget header spacing was aligned with the other tabs. Source-level A1/A2/B1/C1 milestones and focused checks are present; the approved additive onboarding migration is applied and verified in local Supabase only. The iPhone 17 Pro interaction reached the synthetic allocation preview and completed the Home/Budget tour. A What's New card was briefly visible in the Home accessibility tree with See how, Remind me later, and Dismiss controls, but a stable render/action/persistence pass is not evidenced. Skip sync and profile refresh showed pending/stale states. Local persistence lifecycle, Android interaction, and compact/large-text checks remain technically unverified. Remote migrations remain prohibited.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Auth routing, profile-vitals, onboarding state, budget bootstrap, notification permission and tour completion. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 4 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream: CW-MOB-01 auth/profile persistence; CW-MOB-04 budget bootstrap and CW-MOB-07 tax contract.

**Open decisions that block the affected work package:**
- Which vitals are required versus optional, and can a user skip all personalization?
- Does dismissing the tour count as completion, and how can it be restarted?
- Should preference changes reallocate an existing budget automatically or only on user approval?
- Which step must be persisted before a user can safely reach Home?

## Data, compatibility, synchronization and offline

Keep existing local preference keys readable and do not force completed users to restart. Make remote writes idempotent and account-scoped; define retry/offline behavior.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Make onboarding layout respond to live dimensions and accessibility text scaling

- **Priority / effort:** P2 / S.
- **Current behavior (evidence):** `app/onboarding.tsx` sizes the welcome hero from live window height and system font scale using `utils/onboardingWelcomeLayout.ts`; body text remains accessible through React Native's default font scaling, and the welcome page stays scrollable. The legal links are on the auth screen. `components/onboarding/VideoDemoCarousel.tsx` is a fixed, non-scrollable guide page; it sizes the 3:4 video from live dimensions and safe areas so the video yields space before the text and fixed actions. Focused helpers cover standard, compact, large-font, 320-point, and landscape sizing. Compact and large-text device checks remain open. See the [source review](../../audits/evidence/2026-11-26-ios-onboarding-layout-source-review.md) and [onboarding layout evidence](../../audits/evidence/2026-11-26-ios-onboarding-layout-and-hero-surfaces.md).
- **Intended behavior:** On the welcome page, respect Dynamic Type/font scale and keep primary/legal actions reachable. On the demo carousel, preserve the user's explicit non-scrollable requirement by shrinking the video before text/actions; no page-level vertical scrolling.
- **Expected user outcome:** Avoids clipped hero copy/buttons on small, split-screen or large-text layouts.
- **Dependencies:** Expo Image/Reanimated layout and supported orientation policy.
- **Risks:** Larger text may change composition; preserve visual hierarchy without truncation.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/onboarding.tsx
  - Data/API contract: Expo Image/Reanimated layout and supported orientation policy.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Use live window dimensions and respect Dynamic Type/font scale; keep scroll content and primary action reachable as the keyboard/safe area changes.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep existing local preference keys readable and do not force completed users to restart. Make remote writes idempotent and account-scoped; define retry/offline behavior.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the behavior test.** `onboardingWelcomeLayout.test.ts` covers default, compact, large-font, extreme-font and invalid-dimension inputs.
  - [x] **A1.2 Implement responsive welcome-hero sizing.** `app/onboarding.tsx` now reduces hero height as available screen height shrinks or system font scale grows.
  - [x] **A1.3 Preserve data and recovery semantics.** No schema change or persisted-data migration is part of the layout work; current layout changes do not alter stored user data.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden. Evidence 2026-12-10 (Android Pixel_9, local build): onboarding layout tests (15) and tsc pass; welcome renders at default and font scale 1.5 with the headline, copy and Get Started fully visible (docs/audits/evidence/2026-12-10-onboarding-welcome-android-deeplink.png and -font-1.5.png). Not yet run: 320 px width, reduced motion, persistence/authorization integration tests, and the account-state user journey past Get Started (it writes account data). Box stays open. 2026-12-10 follow-up: onboarding state, persistence, auth routing and remote-flag suites pass (5 suites, 27 tests; account-scoped skip writes and no write after an account switch are covered). Get Started on the signed-in test account opened Learn, not the first-run flow, so the first-run journey is still unverified (docs/audits/evidence/2026-12-10-onboarding-journey-after-get-started.png). Interrupted-save, reconnect and second-device lifecycle tests remain open (A2.3).
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** 320/375 px widths, large accessibility font sizes, landscape/tablet if supported, reduced motion and screenshot review.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Pilot route changes internally. Do not add required fields or permission prompts without an explicit product decision.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### A2 — Distinguish incomplete, skipped and failed personalization persistence

**Implementation status (2026-12-01):** Local source covers account-scoped skip persistence, restart-safe setup checkpoints, pending/retry state, and route guards. Focused tests and TypeScript pass. The approved `vitals_skipped` migration was applied and recorded in the local Supabase stack; the column is `NOT NULL DEFAULT false`. This is local schema evidence only.
- **Still required:** Validate first-login, interrupted-save, offline/reconnect, account-switch and second-device behavior through a real account and persistence lifecycle; perform the iOS/Android walkthrough and independent standards review. The current iOS dev client cannot launch the local bundle because it lacks `ExpoImagePicker`; CocoaPods installation/rebuild and creation of a disposable local test account await approval. Do not treat focused unit tests or TypeScript success as integration or release verification. The user prohibited remote migration application; none was applied.

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** onboardingState and profile-vitals use local cache plus remote writes; current state is used for route decisions and remote failure may leave cache authoritative. Exact interrupted-save recovery is unverified. Relevant source: `cediwise-mobile-app/app/onboarding.tsx`.
- **Intended behavior:** Make state transitions explicit and idempotent, keep a pending-save indicator, and offer resume/retry when remote persistence failed.
- **Expected user outcome:** Users avoid being routed past unfinished setup or forced to repeat completed steps.
- **Dependencies:** Auth routing, profile_vitals/onboarding rows, budget bootstrap and account-switch cleanup.
- **Risks:** Cross-device state may override newer local preferences if timestamps are not authoritative.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/onboarding.tsx
  - Data/API contract: Auth routing, profile_vitals/onboarding rows, budget bootstrap and account-switch cleanup.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Make state transitions explicit and idempotent, keep a pending-save indicator, and offer resume/retry when remote persistence failed.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep existing local preference keys readable and do not force completed users to restart. Make remote writes idempotent and account-scoped; define retry/offline behavior.
- **Dependency-ordered task checklist:**
  - [x] **A2.1 Define the seam and add focused behavior tests.** Tests cover account-scoped skip persistence, retry/checkpoint helpers and route/state decisions; full lifecycle integration cases remain under A2.4.
  - [x] **A2.2 Implement the local persistence and recovery path.** Source implements local setup checkpoints, skip persistence, account guards and pending/retry presentation.
  - [x] **A2.3 Validate persisted-data compatibility and recovery.** Covered by `utils/__tests__/onboardingStateLifecycle.test.ts` (6 tests, 2026-12-10): interrupted save keeps local state, reconnect syncs the full record, second-device adoption from remote, remote read failure falls back safely, legacy tour flags map to completed states, and account isolation. Second device is unit-level, not two physical devices. The additive migration is verified locally, but existing-account compatibility, interrupted saves, reconnect, and second-device behavior still need lifecycle tests.
  - [x] **A2.3a Apply and verify the additive migration locally.** Version `20261201160000` and `vitals_skipped NOT NULL DEFAULT false` were confirmed in local Supabase; no remote migration was applied.
  - [ ] **A2.4 Complete integration, E2E and review.** Scenario tests added 2026-12-10 in `utils/__tests__/onboardingStateScenarios.test.ts` (first login, partial completion, app killed during save, offline login, logout suspension, account switch). The scenarios exposed a gap: the local save ran after the remote call, so a hung save lost progress. `upsertAccountOnboardingRecord` now writes local first. Device journey run 2026-12-10 on iOS (iPhone 17 Pro, local Supabase; the device is signed in as iosuser.qa2@example.test, not firstrun2-qa, so the earlier database read was for the wrong account and is not used as evidence): relaunch kept the account's state and did not replay the tour (docs/audits/evidence/2026-12-10-onboarding-journey-ios/01-relaunch-home.png); with Kong stopped, relaunch loaded the saved Home with an Offline chip and a stale-data notice (02-offline-relaunch.png), and Kong was restarted afterwards. Logout and account switch run 2026-12-10 on iOS: signed out of iosuser.qa2, signed in as firstrun2-qa; both accounts' onboarding rows stayed separate and unchanged (iosuser.qa2 dismissed, firstrun2-qa completed). Observed: the full-name prompt reappeared for firstrun2-qa after re-login. Cause: firstrun2-qa has no full_name in its auth metadata (the name was never saved during the 2026-12-10 first-run walkthrough), and the prompt only stays hidden after an explicit skip, which is stored per device for 14 days. Expected behaviour, not a bug; iosuser.qa2 has a name and never sees it. App kill check 2026-12-10 (iOS, local API stopped): the Home tour was skipped and the app killed straight after; on relaunch the tour did not return, so the local dismissal survived. This run did not change the remote row, so the kill-during-remote-save path is still unverified. Follow-up 2026-12-10 (iOS, API up): Profile 'Reset tour seen' wrote the remote row (state_1 and state_2 to never_seen, 15:15:13 UTC); the replayed Home tour then skipped and wrote state_2 to dismissed (16:05:13 UTC). The remote write path works when the API is up. Not run: second device (Android paused). Still open: those device checks and the separate standards/spec review. Depends on: A2.2 and A2.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** First login, partial completion, app kill during save, offline login, second device and logout/account switch integration scenarios.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Pilot route changes internally. Do not add required fields or permission prompts without an explicit product decision.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Reduce first-session steps and show setup progress

- **Implementation status (2026-12-01):** Added an accessible three-stage progress display for explore, account, and budget setup routes. Login routes to vitals or Home; optional notification reminders are offered from Home after setup is ready, with a “Not now” choice. Existing vitals skip/resume and “All set” completion remain. Current onboarding checks include route/state tests; the aggregate 8 focused suites (59 tests) and TypeScript pass. UI/device walkthrough and notification permission runtime validation remain open. Required-vitals policy was not changed.
- **Still required:** Validate layout and progress announcements on iOS/Android, including large text; walk through sign-up, name skip, budget skip, completed setup, and reminders opt-in/dismissal; confirm notification prompt timing with product policy. No server schema change is part of B1.

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** Welcome, demo, auth/name, notification gate, vitals, budget bootstrap and tour are separate routes/states (app/onboarding.tsx, app/onboarding-demos.tsx, utils/authRouting.ts, app/vitals/). Source path: `cediwise-mobile-app/app/onboarding.tsx`.
- **Intended behavior:** Present a short progress model with required/optional steps, explicit skip/resume actions and a completion summary; defer nonessential permission asks until value is demonstrated.
- **Expected user outcome:** Makes the path to the first useful budget understandable and reduces repeated prompts.
- **Dependencies:** Product decision on required fields; notification permission policy and tour state.
- **Risks:** Compressing consent or financial questions may lower comprehension/data quality.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/onboarding.tsx
  - File: cediwise-mobile-app/app/onboarding-demos.tsx
  - File: cediwise-mobile-app/utils/authRouting.ts
  - Data/API contract: Product decision on required fields; notification permission policy and tour state.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Present a short progress model with required/optional steps, explicit skip/resume actions and a completion summary; defer nonessential permission asks until value is demonstrated.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep existing local preference keys readable and do not force completed users to restart. Make remote writes idempotent and account-scoped; define retry/offline behavior.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define route and progress behavior tests.** Focused tests cover the relevant route/state decisions; the live permission and device flows remain under B1.4.
  - [x] **B1.2 Implement the three-stage progress and deferred notification prompt.** Source routes after setup and offers notification opt-in/dismissal from Home.
  - [x] **B1.3 Confirm no B1 schema change.** B1 changes use existing persistence; no migration is required for this recommendation.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Moderated first-time-user walkthrough and automated route/state transitions for each skip/resume branch.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Pilot route changes internally. Do not add required fields or permission prompts without an explicit product decision.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Preview how personalization affects the budget before applying

- **Implementation status (2026-12-01):** Local source has 5-point Needs/Savings controls balanced against Wants, a clear apply action, tax assumptions, custom split persistence, pay-period-correct edit hydration, side-income-aware preview, fixed allocation preflight, and an edit-mode path that updates the cycle without reseeding/archiving categories. Independent review findings on false overflow rejection, recurring expense duplication, stale split overwrite, dropped AI category limits, tax-validation mismatch, locked-limit double counting, recurring-update preflight, historical-blend overflow, recurring cadence display, and one-pesewa loss have regression coverage and local fixes. The latest combined focused run passes 20 suites / 233 tests; final Sol confirmation is complete. Persistence lifecycle and device walkthrough remain open under C1.4.
- **Still required:** The editable preview, category preservation and account-scoped hydration have not been verified in an interactive iOS/Android edit flow. Current simulator walkthrough is blocked on the iOS native rebuild and a disposable local account. The two unrelated full-suite failures remain from the last full run.

- **Priority / effort:** P3 / M.
- **Current behavior (evidence):** Vitals and useBudgetPreferenceBootstrap connect preferences to budget setup; existing source does not establish a clear before/after review step. Relevant source: `cediwise-mobile-app/app/onboarding.tsx`.
- **Intended behavior:** Add a preview with editable allocations and a clear apply action; make changes reversible and explain whether income/tax assumptions were used.
- **Expected user outcome:** Users understand and can correct suggested category allocations before they become the active plan.
- **Dependencies:** Budget template/bootstrap model and salary/tax configuration.
- **Risks:** Preview figures can be misleading if source income or tax config is stale.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/onboarding.tsx
  - Data/API contract: Budget template/bootstrap model and salary/tax configuration.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add a preview with editable allocations and a clear apply action; make changes reversible and explain whether income/tax assumptions were used.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep existing local preference keys readable and do not force completed users to restart. Make remote writes idempotent and account-scoped; define retry/offline behavior.
- **Dependency-ordered task checklist:**
  - [x] **C1.1 Define the seam and write behavior tests.** Allocation normalization, edit hydration, pay-period conversion, invalid cached split handling, and overflow checks have deterministic focused coverage.
  - [x] **C1.2 Implement the local user flow.** Editable preview and explicit apply behavior implemented in the vitals wizard.
  - [x] **C1.3 Preserve data and account semantics.** Edit mode preserves active categories; draft hydration and save are account-scoped. No schema change is needed for C1.
  - [ ] **C1.4 Complete integration, E2E and review.** Focused/full checks and final Sol review are complete; persistence lifecycle and device walkthrough remain open.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Calculation fixtures plus onboarding integration tests for apply, edit, skip and resume.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Pilot route changes internally. Do not add required fields or permission prompts without an explicit product decision.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Verification evidence (2026-12-01)

- [x] **Visual walkthrough accepted:** iPhone 17 Pro setup skip, synthetic allocation preview, and Home/Budget tour were exercised; the user confirmed the app/onboarding visuals are satisfactory after Budget header spacing was brought in line with Home and Learn. This records visual acceptance only; it does not close account persistence, cross-device, Android, or compact/large-text checks.
- **Current iPhone render (2026-12-01):** Device Hub captured the running Budget screen after the shared-header spacing change; its screenshot shows the Budget header, allocation card, and tab bar rendered from the current app session. This is a static screen check, not an independent Home/What’s New action pass.
- **Latest tour / What’s New check:** 4 focused suites pass (22 tests): `onboardingTourWhatsNewPath`, `featureGuideState`, `featureGuideStateCore`, and `whatsNewGuideCard`. This covers route destinations, feature-guide state, and the card's rendered element/action contract; it does not prove native rendering, accessibility behavior on-device, or interactive route handoff. `npx tsc --noEmit` passes.
- **Budget pull indicator source correction (2026-12-01):** The current Budget route had stopped mounting `BudgetPullRefreshIndicator` and only showed the animated prompt. It now passes live overscroll distance into the updated circular progress pill, retains the post-tour prompt, and hides the duplicate native iOS spinner; Android keeps its native control. The pull model suite passes 6 tests, TypeScript passes, and iOS/Android JS export succeeds. Targeted ESLint still reports existing effect/state and shared-value mutation violations in this route and the prompt component. Native pull gesture/render remains unverified pending the client rebuild gate.
- **Budget header spacing (2026-12-01):** Replaced the route's hard-coded 20-point top gap and route-local inset handling with the shared expanded-header offset, safe-area normalization, and 12-point content gap used by Home and Learn. TypeScript passes; route ESLint still reports pre-existing hook/compiler findings elsewhere in the file. The user confirmed the resulting app and onboarding visuals are satisfactory.
- **iPhone 17 Pro interaction and user visual acceptance (2026-12-01):** In the already-running dev app, dismissing the missing `ExponentImagePicker` error exposed onboarding setup. “I’ll set this up later” reached Home and visibly reported on-device save with sync pending; Home also showed a stale-profile warning. Entering synthetic monthly income of GHS 5,000 and choosing Young Professional / Grow Savings produced an editable allocation preview; changing Needs and Savings by 5 points showed 45/16/39 (100%), and Save changes returned Home. The Home and Budget tours completed. After the source fix, Home's accessibility tree briefly exposed the “Import MoMo expenses” What's New card and its See how, Remind me later, and Dismiss actions; a fresh screenshot/tree showed Budget, so stable visual/action behavior and persistence remain unverified. The user confirmed the app and onboarding visuals are satisfactory after the Budget header spacing correction. The app write target was not independently established; no disposable account, second device or fresh install was used. This is accepted visual walkthrough evidence, not full persistence lifecycle/E2E validation.
- **Device availability:** The `simctl` CLI reported `Connection refused` / `Connection invalid`, but Device Hub exposed a running iPhone 17 Pro and supported the partial interaction pass above. With approved local ADB access, `emulator-5554` is online and `com.cediwise.app/.MainActivity` is the top resumed activity; a filtered 500-line AndroidRuntime/ReactNativeJS/Expo error-log read returned no entries. Computer Use only exposes the Android Studio Device Settings pane, not the emulator app screen, so no Android visual or interaction walkthrough is claimed.
- **Local persistence readiness:** `docker ps` shows the local Supabase containers running, but a read-only request to `http://127.0.0.1:54321/auth/v1/health` still returns HTTP `000` (connection refused) from the shell. There is no verified reachable local API/account for a safe post-tour What's New persistence pass. The app process's exact environment was not independently inspected; do not infer that the earlier synthetic budget save was remote or local from the production-mode JS export configuration.
- **Full mobile Jest rerun (2026-12-01):** 163/165 suites and 1,578/1,580 tests passed. All onboarding, tour, feature-guide, What’s New card, and pull-refresh model suites passed. Failures remain in `heroNativeControlCoverage.test.ts` (8 raw React Native Pressables, including the Budget route control) and `subscriptionTierCache.test.ts` (trial `isOnTrial` expectation). Neither failure points to the reconnected pull indicator or onboarding-tour/What's New tests. The post-header-spacing check also passed TypeScript and the onboarding/tour route test; route ESLint continues to fail only on existing findings.
- **Focused:** 21 onboarding/tour/feature-guide/C1 suites pass (235 tests); full mobile Jest has 163 passing suites / 1,578 passing tests and the two unrelated failures listed above. `npx tsc --noEmit` passes.
- **Mobile bundles:** `npx expo export --platform ios --platform android --output-dir /private/tmp/cediwise-onboarding-export` succeeds. `expo export --platform all` still fails on the web bundle because the installed `react-native-web` is missing `exports/InputAccessoryView`.
- **Local schema:** Applied only `supabase/migrations/20261201160000_add_vitals_skip_to_onboarding_state.sql` to the local Docker Postgres stack; confirmed `vitals_skipped` is `NOT NULL DEFAULT false` and migration version `20261201160000` is in the local ledger. No remote migration was applied.
- **Full suite:** The current-worktree rerun is recorded above: 163/165 suites and 1,578/1,580 tests pass; the two listed failures remain.
- **Lint:** Targeted lint for the changed welcome-layout and tour-navigation files passes. Linting `TourContext.tsx` reports two existing `react-hooks/set-state-in-effect` errors in unrelated effects.
- **Runtime:** The iPhone 17 Pro dev client reports missing native module `ExponentImagePicker` from `scan-receipt.tsx` at startup. Dismissing the runtime error allowed a partial local interaction pass through synthetic personalization, allocation preview, and Home/Budget tours. Skip-state sync remained pending, profile refresh was stale, and What’s New, account persistence, cross-device behavior, compact/large-text, and the native rebuild remain unverified. CocoaPods installation/rebuild and creation of a disposable local test account await approval.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- Read-only Sol review of the tour/What’s New coverage completed on 2026-12-01. Route-destination behavior has focused branch tests, a React-element card contract test verifies entry text, action labels, snooze and dismiss wiring, and the iPhone pass completed Home/Budget tour interaction. Native What’s New rendering and its post-tour route handoff remain unverified.
- Independent C1 Sol review found ten implementation and validation issues; local fixes and regression coverage are in place, and final read-only confirmation found no remaining in-scope source issue. Live budget lifecycle and device walkthrough remain open under C1.4.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
