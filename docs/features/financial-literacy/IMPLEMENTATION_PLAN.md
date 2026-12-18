# Financial literacy: implementation plan

**Feature ID:** CW-MOB-11
**Last reviewed:** 2026-12-01
**Status:** A1 read failure/retry/recovery is implemented, focused tests and Android network-outage behavior were verified; screen-reader and large-text review remain open. A2's account-scoped queue has a store-level save→restart→reconnect→sync test; device verification remains open. Its lesson-version migration and 7-case local ownership/version pgTAP test pass. B1 structural validation passes for 41 lessons, bodies and quizzes, but a full review found factual errors and unrelated quiz banks; only selected high-impact claims were corrected. All lessons still lack reviewer/date metadata. C1 paths are implemented. C2's 13-case local pgTAP suite passed on 2026-12-01. `supabase migration list --local` previously reported migration `20261128160000` in both Local and Remote columns; this review did not apply or deploy it, and hosted RPC behavior was not verified. Changed-screen device/accessibility QA remains open.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Lesson bundles/remote publication, progressStore, quiz state, feedback, calculators and user-scoped sync. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers the 5 recommendations listed in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- CW-ADM-02 content/rule publication; CW-MOB-01 account scope; CW-MOB-07 tax calculators.

**Open decisions that block the affected work package:**
- How should completion and quiz scores behave when lesson content is revised?
- What minimum cohort size and retention period should govern anonymous quiz percentiles and attempt history?
- Must learners use progress offline, and what is the retention behavior after sign-out or account deletion?
- Who verifies tax, VAT, investment and borrowing content, and how often?

## Data, compatibility, synchronization and offline

Keep lesson IDs and completed progress. Add version metadata with legacy completion mapping; queue minimal user/lesson/version completion mutations. Changed lesson versions must not silently reuse invalid quiz answers; account switch partitions queues.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Preserve the difference between “no progress” and “progress unavailable”

- **Priority / effort:** P1 / S.
- **Current behavior (evidence):** **Corrected and verified:** failed reads preserve the current user's last successful in-memory map and expose a separate error state; a successful empty response remains distinct. Focused Jest coverage and the mobile TypeScript check pass. On Pixel 9 Pro Android API 36, disabling Wi-Fi and mobile data produced the unavailable state; retry showed loading then unavailable; restoring Wi-Fi and retrying returned loaded 0/5 progress. Source paths: `cediwise-mobile-app/stores/progressStore.ts`, `cediwise-mobile-app/components/features/literacy/ProgressLoadNotice.tsx`.
- **Intended behavior:** Model `idle/loading/loaded/error` separately from the progress map; retain last-known data with a stale indicator, and provide retry without overwriting it.
- **Expected user outcome:** Prevents loss-of-progress confusion and gives a useful recovery path during a network or backend outage.
- **Dependencies:** `progressStore`, lesson/module completion UI and Supabase progress query.
- **Risks:** Showing stale completion as current may mislead; label the data age and avoid destructive writes until a successful read.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/stores/progressStore.ts
  - Named modules, hooks, services, models, or API symbols: `progressStore`
  - Data/API contract: `progressStore`, lesson/module completion UI and Supabase progress query.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** Read error preserves last-known progress and shows unavailable/stale; true empty result shows new learner; retry replaces only on success.
- **Architecture decision:**
  - Preferred approach: Model `idle/loading/loaded/error` separately from the progress map; retain last-known data with a stale indicator, and provide retry without overwriting it.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep lesson IDs and completed progress. Add version metadata with legacy completion mapping; queue minimal user/lesson/version completion mutations. Changed lesson versions must not silently reuse invalid quiz answers; account switch partitions queues.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the failing behavior test first.** The public seam is `progressStore`; tests cover initial read failure, empty success, stale-data retention, retry success, account switch and logout races.
  - [x] **A1.2 Implement one vertical slice at a time.** The store now maintains separate load status/error/time, retains last-known progress on failures, clears state on account changes and exposes retry to the Learn UI.
  - [x] **A1.3 Preserve data and recovery semantics.** No schema change is required for A1; existing progress row fields and lesson IDs remain unchanged. Tests verify retained data on failure, replacement only after success and isolation on account switch.
  - [x] **A1.4 Complete integration, E2E and review.** The Learn journey was exercised on an Android emulator through real network loss, retry while offline, network restoration and successful retry. Screen-reader and large-text behavior are recorded as open accessibility follow-up below.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Store/UI tests for first load, legitimate empty result, error after cached result, retry and account switch.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Publish schema/content validation first. Pilot offline progress sync by account; show bundled source/age and never turn read error into empty progress.
- **Manual QA:** Pixel 9 Pro Android API 36 verified network interruption, loading/error retry states and recovery. Keyboard/screen-reader and large-text checks remain outstanding; the emulator's progress read returned an empty 0/5 account, so stale existing progress was covered by store tests rather than device data.

### A2 — Persist offline lesson completion with explicit reconciliation

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** A2 writes now persist in the shared account-scoped outbox, merge over remote reads and retry through the shared engine. Failures before local queue persistence still return false; remote failures after durable queueing remain queued. The additive version migration is not applied remotely. Sources: `cediwise-mobile-app/stores/progressStore.ts`, `cediwise-mobile-app/utils/offlineOutbox.ts`, `supabase/migrations/20261128135000_add_lesson_progress_versions.sql`.
- **Intended behavior:** Queue minimal idempotent completion/score mutations by user and content version; reconcile on reconnect and surface conflicts when lesson criteria changed.
- **Expected user outcome:** Learners do not lose quiz/lesson work when connectivity drops.
- **Dependencies:** `progressStore`, authentication/account switching, lesson versioning and Supabase ownership constraints.
- **Risks:** Duplicate completions, stale quiz scores or cross-account leakage; key queue entries by user/lesson/version and clear safely on sign-out/deletion.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/stores/progressStore.ts
  - Named modules, hooks, services, models, or API symbols: `progressStore`
  - Data/API contract: `progressStore`, authentication/account switching, lesson versioning and Supabase ownership constraints.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Queue minimal idempotent completion/score mutations by user and content version; reconcile on reconnect and surface conflicts when lesson criteria changed.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Implementation choice for this slice:** Use the shared outbox keyed by account, with one coalesced pending lesson record; retain completion across content revisions, retain but hide scores whose quiz version is unknown or stale until retake, keep the queue through sign-out, and remove literacy entries after successful account deletion.
- **Compatibility and offline implications:** Keep lesson IDs and completed progress. The additive version migration leaves legacy completions intact; legacy scores without a quiz version are treated as stale. Changed lesson versions must not silently reuse invalid quiz answers; account switch partitions queues.
- **Dependency-ordered task checklist:**
  - [x] **A2.1 Define the seam and write the failing behavior test first.** The public seam is `progressStore`; focused tests cover durable queueing, restart restore, account isolation, retry and version reconciliation.
  - [x] **A2.2 Implement one vertical slice at a time.** Shared queue storage and runner now handle account scoping, retry, connectivity-triggered replay and idempotent `(user_id, lesson_id)` upsert; 32 focused tests pass.
  - [x] **A2.3 Preserve data and recovery semantics.** The additive migration adds nullable version columns without rewriting progress rows or changing ownership/RLS. Regression coverage confirms legacy completion remains readable and unversioned scores are hidden as stale; offline queue/retry coverage passes. Applied to the local CediWise database and verified in migration history and schema. Remote application is not verified.
  - [x] **A2.4 Complete integration, E2E and review.** Added and passed a store-level save→restart→offline restore→reconnect→successful sync test; the transactional local pgTAP test passes 7 ownership/version cases. Evidence 2026-12-09 (iOS simulator, iPhone 17 Pro, local Supabase): an offline passing quiz (100%, after an 80% attempt that also synced) completed in the UI and left both writes queued; an offline cold relaunch showed the pending-result card with the score; reconnect drained the queue and the server rows (`user_lesson_progress`, `user_lesson_quiz_attempts`) matched. The failing-score offline restart was not re-run in this pass. Remaining review under B1.4 and C1/C2 is unaffected.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Offline-complete/restart/reconnect, duplicate retry, changed lesson version, account switch and server rejection integration tests.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Publish schema/content validation first. Pilot offline progress sync by account; show bundled source/age and never turn read error into empty progress.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Version and validate lesson content across bundled and remote sources

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** **Verified architecture:** content exists in root and bundled trees with remote lessons and fallback; calculator/content review can drift (`content/`, mobile content, `lessonsStore.ts`). Source path: `cediwise-mobile-app/stores/progressStore.ts`.
- **Intended behavior:** Establish a canonical content source and build-time schema/link/quiz validation; stamp each published lesson with version, source, reviewer and last-verified date, then display the bundled-data age.
- **Expected user outcome:** Learners receive consistent, complete lessons with clear provenance and corrections.
- **Dependencies:** Content generation/seeding, dashboard publication actions and progress migration semantics.
- **Risks:** Strict schema checks can block urgent content fixes; provide clear validation errors and a reviewed emergency path.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/stores/progressStore.ts
  - Named modules, hooks, services, models, or API symbols: `lessonsStore.ts`
  - Data/API contract: Content generation/seeding, dashboard publication actions and progress migration semantics.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Establish a canonical content source and build-time schema/link/quiz validation; stamp each published lesson with version, source, reviewer and last-verified date, then display the bundled-data age.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep lesson IDs and completed progress. Add version metadata with legacy completion mapping; queue minimal user/lesson/version completion mutations. Changed lesson versions must not silently reuse invalid quiz answers; account switch partitions queues.
- **Dependency-ordered task checklist:**
  - [x] **B1.1 Define the seam and validation contract.** Added deterministic validation for lesson/module/bundle/quiz IDs, version/date metadata, source URLs, calculator links, bundled bodies and quiz answer keys.
  - [x] **B1.2 Implement validation and bundled-data freshness reporting.** The validator passes 41 lessons, 41 bodies and 41 quizzes, checks block types and answer keys, and detects unresolved calculator references. The Learn screen reports bundled update date and counts actual reviewer/date records; content freshness is not presented as editorial verification.
  - [x] **B1.3 Preserve data and recovery semantics.** Added nullable `last_verified_at` metadata only; no lesson rows were rewritten. Corrected the SME cash-flow lesson's stale calculator link from `cash-flow-tool-v1` to the existing `cash-flow-v1` route. The metadata migration is source-only and has not been applied.
  - [ ] **B1.4 Complete integration, E2E and review.** Both calculator CTAs resolve to dedicated VAT and share-return screens; the validator checks their IDs against route files. Focused content tests and TypeScript checks pass. A 2026-12-01 review covered 41 bodies and 205 quiz prompts/keys and identified unresolved factual errors and topic mismatches; selected high-impact claims were corrected but the curriculum is not editorially approved. Still open: resolve all findings, obtain accountable editorial review, populate reviewer/date metadata only after approval, and perform device/accessibility QA of calculator screens and freshness UI.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Content contract tests for required fields, block types, answer keys, references and bundled/remote parity; validate representative long lesson rendering.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Publish schema/content validation first. Pilot offline progress sync by account; show bundled source/age and never turn read error into empty progress.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Build short, goal-based learning paths with practical next steps

- **Priority / effort:** P3 / M.
- **Current behavior (evidence):** **Verified capability:** modules, lessons, quizzes, glossary and calculators exist; guided progression is not established (`app/(tabs)/literacy.tsx` and literacy routes). Source path: `cediwise-mobile-app/stores/progressStore.ts`.
- **Intended behavior:** Offer optional paths (e.g. start budgeting, understand payslip, manage debt) linking existing lessons and calculators; keep recommendations transparent and non-judgmental.
- **Expected user outcome:** Helps a learner choose the next relevant action instead of navigating a large catalogue.
- **Dependencies:** Content taxonomy, completion state, accessibility and user research.
- **Risks:** Incorrect sequencing can feel prescriptive; allow skipping and do not infer sensitive traits.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/app/(tabs)/literacy.tsx
  - File: cediwise-mobile-app/stores/progressStore.ts
  - Data/API contract: Content taxonomy, completion state, accessibility and user research.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Offer optional paths (e.g. start budgeting, understand payslip, manage debt) linking existing lessons and calculators; keep recommendations transparent and non-judgmental.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep lesson IDs and completed progress. Add version metadata with legacy completion mapping; queue minimal user/lesson/version completion mutations. Changed lesson versions must not silently reuse invalid quiz answers; account switch partitions queues.
- **Dependency-ordered task checklist:**
  - [x] **C1.1 Define the path seam and references.** Paths reference existing lesson IDs and calculator routes and require no inferred user attributes.
  - [x] **C1.2 Implement optional path discovery and navigation.** Added three optional paths and a detail route; users can skip steps. The existing Learn UI styles were not redesigned.
  - [x] **C1.3 Preserve data and recovery semantics.** Paths are bundled static data and add no persistence, migrations or user tracking.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Navigation/completion path tests, recommendation rationale checks and screen-reader/text-scale review.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Publish schema/content validation first. Pilot offline progress sync by account; show bundled source/age and never turn read error into empty progress.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C2 — Track quiz improvement and add an anonymous cohort scoreboard

- **Priority / effort:** P2 / L.
- **Current behavior (evidence):** The existing progress row still stores the latest `quiz_score` and `quiz_attempted_at`; the new attempt history is a separate user-owned table and the percentile is a server aggregate. Source presence and migration history are not proof of deployed RPC behavior.
- **Intended behavior:** Preserve attempts by quiz version. After a retake, compare its score with the prior attempt for the same version and show the direction and percentage-point change. A separate scoreboard presents an anonymous percentile, for example, “Your score was higher than 50% of other learners who took this quiz.”
- **Expected user outcome:** Learners can see their progress and compare performance without seeing other learners' identities or individual results.
- **Dependencies:** Quiz/version identity, attempt-history persistence, account-scoped authorization/deletion, and a server-side aggregate contract. Confirm a minimum cohort threshold and retention period before implementation.
- **Risks:** Small or repeated cohorts, quiz revisions and query probing can reveal individual results or distort rankings. Compare the same quiz version, use one latest score per other learner, exclude the current user, suppress percentiles below the approved threshold (proposed: 20 other learners), and return no names, user IDs, or individual scores.
- **Affected files, modules, models and API contracts:**
  - Files: `cediwise-mobile-app/app/literacy/lesson/[lessonId].tsx`, a new scoreboard route/component, `cediwise-mobile-app/stores/progressStore.ts`, and the learning persistence/API layer.
  - Data contract: versioned per-attempt score history with user ownership and deletion behavior; aggregate response contains only quiz version, percentile, and whether the minimum cohort threshold was met.
- **Functional requirements and measurable acceptance criteria:**
  1. First attempts show no misleading trend; later attempts show the score change from the immediately prior attempt for the same quiz version, including higher, lower and tied scores.
  2. Scoreboards use one latest score per other learner, exclude the current learner, and compare only the same quiz version.
  3. Percentiles are hidden until the approved minimum cohort size is met; the client response and UI contain no names, user IDs or individual scores.
  4. Account switching and account deletion preserve user isolation; offline/retry writes do not duplicate attempts.
  5. Text scaling, screen readers and loading, unavailable, insufficient-cohort and populated states are accessible and distinct.
- **Architecture decision:** Keep attempt capture at the existing quiz completion seam; persist minimal versioned attempts under user ownership. Calculate percentiles server-side and expose only an aggregate result, never a list of peer records.
- **Compatibility and offline implications:** Existing latest scores remain visible and are not fabricated into historical attempts. New attempts are tied to quiz version; if queued offline, they must retain stable attempt IDs and reconcile idempotently. Do not compare scores across quiz versions.
- **Dependency-ordered task checklist:**
  - [x] **C2.1 Define the attempt and privacy contract.** Assumptions: retain attempts until account deletion; minimum cohort is 20 other learners; trend compares the immediately prior same-version attempt; ties count as neither higher nor lower.
  - [x] **C2.2 Persist attempt history.** Added RLS-protected schema and stable-ID account-scoped offline queue; queue deletion and auth-user cascade semantics are covered by tests.
  - [x] **C2.3 Add and verify the anonymous aggregate.** The SQL RPC returns only threshold status and percentile, uses the latest score per peer for the requested lesson/version, excludes self, and suppresses cohorts below 20. The local pgTAP suite passed 13 cases on 2026-12-01 covering 19/20/21-peer thresholds, exact percentile, self-exclusion, RLS, cross-account rejection, immutability, account deletion and aggregate-only/authenticated access. Source review confirms loading, unavailable, insufficient-cohort and percentile UI states plus a polite live region. A fresh Android API 36 emulator rendered the unavailable route with Supabase unset and network disabled; successful percentile and cohort-threshold states, accessibility behavior and hosted RPC remain unverified. Current migration history previously listed `20261128160000` in Local and Remote; deployed behavior was not verified in this task.
  - [x] **C2.4 Build score trend and scoreboard UI.** Added same-version percentage-point trend and an anonymous percentile screen with loading, unavailable and insufficient-cohort states. Device/accessibility QA remains part of C2.5.
  - [ ] **C2.5 Complete integration, E2E and review.** Verify ownership/RLS, version changes, duplicate/offline retries, privacy threshold, accessibility and account deletion before rollout.
- **Recommendation test strategy:** Cover first attempt, higher/lower/tied retake, quiz version change, duplicate attempts, peer aggregation, self-exclusion, just-below/at-threshold cohorts, unauthorized access, account switch/deletion, offline retry and accessible UI states.
- **Feature flag / rollout:** Keep cohort comparison disabled until attempt persistence, aggregate privacy controls, minimum cohort size and account-deletion behavior pass review; pilot with a test cohort before enabling for all learners.
- **Manual QA:** Check personal trends across retakes, small-cohort suppression, loading/error states, large text and screen-reader labels on supported mobile platforms.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** The shared-outbox alternative is active for A2 after CW-MOB-04 D5.2 completed on 2026-11-28. Other proposed alternatives remain gated. Items that challenge a confirmed owner decision leave that decision, and the existing work package built on it, in force until the owner revisits it. Each task follows this plan's existing failing-test-first, vertical-slice and data-preservation rules.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 shared outbox for progress | CW-MOB-04 D5.2 completed | Replaces A2's literacy-specific queue | Completed for A2.1/A2.2 |

### D1 — Lesson progress through the shared outbox

- **Tasks:**
  - [x] **D1.1** Register a progress mutation type keyed by user, lesson and content version in the shared outbox, with coalescing by user and lesson.
- **Acceptance:** A2's offline, duplicate and account-switch tests pass with no literacy-specific queue.


## Verification commands (planned only; not run)

Run the affected package scripts after implementation. The root package has no app scripts; commands below are documented from package manifests and are not evidence of passing checks:
- `cd cediwise-mobile-app && npm test -- --runInBand`
- `cd cediwise-mobile-app && npm run lint`

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
