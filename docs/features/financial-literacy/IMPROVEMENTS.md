# CW-MOB-11 — Financial literacy improvements

**Last reviewed:** 2026-12-01
**Evidence basis:** `docs/features/financial-literacy/CURRENT_STATE.md`; lesson validator, focused content Jest tests, TypeScript check and local scoreboard pgTAP suite (13/13 passed on 2026-12-01). Changed-screen device/accessibility QA and deployed RPC behavior were not performed. A full content scan found unresolved factual and quiz-alignment issues, so validator success does not establish editorial accuracy.

## A. Fix existing defects

### A1. Preserve the difference between “no progress” and “progress unavailable” — P1

- **Evidence:** **Corrected and verified:** focused state tests pass; Pixel 9 Pro Android API 36 emulator with Wi-Fi and mobile data disabled showed unavailable progress, retry loading/error and recovery to loaded 0/5 after restoring Wi-Fi. Screen-reader and large-text behavior remain unverified. Source paths: `cediwise-mobile-app/stores/progressStore.ts`, `components/features/literacy/ProgressLoadNotice.tsx`.
- **User benefit:** Prevents loss-of-progress confusion and gives a useful recovery path during a network or backend outage.
- **Approach:** Model `idle/loading/loaded/error` separately from the progress map; retain last-known data with a stale indicator, and provide retry without overwriting it.
- **Complexity:** S.
- **Dependencies:** `progressStore`, lesson/module completion UI and Supabase progress query.
- **Risks:** Showing stale completion as current may mislead; label the data age and avoid destructive writes until a successful read.
- **Test strategy:** Store/UI tests for first load, legitimate empty result, error after cached result, retry and account switch.
- **Priority:** P1.

### A2. Persist offline lesson completion with explicit reconciliation — P1

- **Evidence:** **Implemented in the working tree:** lesson completions and quiz scores queue through the account-scoped outbox, retry idempotently and preserve version semantics. The local lesson-version migration and 7-case progress ownership/version pgTAP test pass. Device-based offline completion across app restart/reconnect remains unverified. Source paths: `stores/progressStore.ts`, `utils/offlineOutbox.ts`, `utils/literacyProgressQueue.ts`.
- **User benefit:** Learners do not lose quiz/lesson work when connectivity drops.
- **Approach:** Queue minimal idempotent completion/score mutations by user and content version; reconcile on reconnect and surface conflicts when lesson criteria changed.
- **Complexity:** M.
- **Dependencies:** `progressStore`, authentication/account switching, lesson versioning and Supabase ownership constraints.
- **Risks:** Duplicate completions, stale quiz scores or cross-account leakage; key queue entries by user/lesson/version and clear safely on sign-out/deletion.
- **Test strategy:** Offline-complete/restart/reconnect, duplicate retry, changed lesson version, account switch and server rejection integration tests.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Version and validate lesson content across bundled and remote sources — P1

- **Evidence:** **Structurally validated, editorially incomplete:** validator passes 41 lesson definitions, 41 bundled bodies and 41 quiz definitions and checks IDs, blocks, answer keys and calculator routes. Focused content tests and TypeScript pass. A full 2026-12-01 scan of 41 bodies and 205 quiz prompts/keys found current errors and many quiz banks that test different topics. Selected high-impact pension, tax-relief, MoMo, deposit-insurance and intestacy material was corrected in the bundled source, but many findings remain open. The validator does not verify truth or lesson-to-quiz relevance. Zero of 41 lessons have both reviewer and verification date recorded. Editorial certification and device/accessibility review remain open. The nullable verification-date migration is source-only.
- **User benefit:** Learners receive consistent, complete lessons with clear provenance and corrections.
- **Approach:** Establish a canonical content source and build-time schema/link/quiz validation; stamp each published lesson with version, source, reviewer and last-verified date, then display the bundled-data age.
- **Complexity:** M.
- **Dependencies:** Content generation/seeding, dashboard publication actions and progress migration semantics.
- **Risks:** Strict schema checks can block urgent content fixes; provide clear validation errors and a reviewed emergency path.
- **Test strategy:** Content contract tests for required fields, block types, answer keys, references and bundled/remote parity; validate representative long lesson rendering.
- **Priority:** P1.
- **Open editorial finding (2026-12-08, quiz explanation):** `cediwise-mobile-app/constants/quizzes.ts:69` (lesson `mod01-budgeting-01`, question 4) explains the correct answer with "Option 0 follows all three principles." The correct option is B (index 1). Observed on iOS: the feedback shows the wrong label. Impact: learners get a misleading explanation for the lesson's central 50/30/20 restructuring question. Next step: correct the wording to name option B (or the answer text) and have an accountable editor review the rest of the quiz explanations for index references.

## C. Add high-value enhancements

### C1. Build short, goal-based learning paths with practical next steps — P3

- **Evidence:** Three optional paths now connect existing lessons to calculators, with a new detail screen and unit coverage for references. Visual device and accessibility QA remain outstanding.
- **User benefit:** Helps a learner choose the next relevant action instead of navigating a large catalogue.
- **Approach:** Offer optional paths (e.g. start budgeting, understand payslip, manage debt) linking existing lessons and calculators; keep recommendations transparent and non-judgmental.
- **Complexity:** M.
- **Dependencies:** Content taxonomy, completion state, accessibility and user research.
- **Risks:** Incorrect sequencing can feel prescriptive; allow skipping and do not infer sensitive traits.
- **Test strategy:** Navigation/completion path tests, recommendation rationale checks and screen-reader/text-scale review.
- **Priority:** P3.

### C2. Track quiz improvement and add an anonymous cohort scoreboard — P2

- **Evidence:** Versioned attempt table, RLS, stable-ID offline queue, percentile RPC, trend component and scoreboard route are implemented. Source review confirms loading, unavailable, insufficient-cohort and percentile states, anonymous-only copy and a polite accessibility live region. A fresh Android API 36 emulator rendered the actual unavailable screen with Supabase unset and network disabled; this verified route presentation only, not a live result. Jest covers trend math and queued retake isolation; local pgTAP passed 13 assertions on 2026-12-01, including deletion cascade and threshold boundaries. Migration history lists C2 migration `20261128160000` in Local and Remote; this task did not apply or deploy it, and hosted RPC behavior remains unverified. Success/threshold states, screen-reader and large-text QA remain open.
- **User benefit:** Learners can see whether a retake improved their result and understand how their score compares with other learners without exposing anyone's identity.
- **Approach:** Keep attempt history per quiz version. On completion, show the change from the previous attempt for that same version. Add a separate scoreboard view with percentile language such as “Your score was higher than 50% of other learners who took this quiz.” Calculate it from one latest score per other learner for the same quiz/version; exclude the current user. Return only an aggregate percentile after a minimum cohort threshold is met. Never return names, user IDs, or individual scores. If the cohort is too small, explain that more learners are needed.
- **Complexity:** L.
- **Dependencies:** Quiz/version identity, attempt-history persistence, account-scoped access/deletion, and a server-side aggregate contract. Implementation assumes a minimum cohort of 20 other learners and keeps attempts until account deletion.
- **Risks:** Small cohorts, repeated attempts, quiz revisions, or query probing could reveal individual results or produce misleading comparisons. Pin comparisons to the same quiz version, count each other learner once, enforce a minimum cohort size, and expose no filterable individual-level data.
- **Test strategy:** Verify first attempt and retake trend (higher, lower, tie), version changes, one score per peer, self-exclusion, minimum cohort suppression/availability, authenticated access, account deletion, and that API/UI output contains no names or individual records. Include screen-reader and text-scale review.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Use the shared outbox for offline progress

- **Alternative:** Implement A2 through the shared outbox proposed in CW-MOB-04 D5, keyed by user, lesson and content version, instead of a literacy-specific queue.

## Requirements to resolve

- How should completion and quiz scores behave when lesson content is revised?
- What minimum cohort size and retention period should govern anonymous quiz percentiles and attempt history?
- Must learners use progress offline, and what is the retention behavior after sign-out or account deletion?
- Who verifies tax, VAT, investment and borrowing content, and how often?

