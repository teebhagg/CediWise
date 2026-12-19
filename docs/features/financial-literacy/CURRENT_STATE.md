# CW-MOB-11 — Financial literacy

**Last reviewed:** 2026-12-01
**Evidence status:** A1 loading/retry and Android network-outage recovery were previously verified; screen-reader and large-text behavior remain open. A2 focused tests include a store-level save/restart/reconnect/sync journey and the local 7-case ownership/version pgTAP test; device-level offline completion remains unverified. The lesson validator passes 41 lessons, bodies and quizzes and confirms calculator IDs/routes, but it does not assess factual accuracy. A full source review of all 41 bodies and 205 quiz questions on 2026-12-01 found material factual errors and quiz banks that test other lesson topics. Targeted corrections were made to pension, tax-relief, MoMo onboarding, deposit-insurance and intestacy content; editorial review remains open and no reviewer/date metadata was added. Zero of 41 lessons have both reviewer and last-verified metadata. C1 paths are implemented but changed-screen device QA is open. C2 source UI states and the anonymous aggregate contract were reviewed; the local 13-case pgTAP suite passed on 2026-12-01. On a fresh Android API 36 emulator, the actual scoreboard route rendered its unavailable state and anonymity copy with Supabase unset and network disabled; this verified that state only, not a live percentile, cohort-threshold result or RPC. Screen-reader and large-text behavior and hosted RPC remain unverified. Migration history lists C2 migration `20261128160000` in Local and Remote, but this review did not apply or deploy it.

## 1. Purpose and problem solved

Provides Ghana-focused financial education, calculators and progress tracking to help users learn budgeting, savings, borrowing, taxes and investment concepts.

## 2. Target user and expected outcome

General users who need accessible, locally relevant financial education. Expected outcome: complete a module/lesson, understand a concept, try a calculator and track learning progress. It is education, not personalized regulated advice.

**Local remote-content update (2026-11-28):** Versioned quiz and glossary tables now have existing-admin publishing actions. Mobile validates remote content, keeps last-known-good content, merges overrides/additions with bundled content, and retains local fallback. Focused content contract tests and local published-only RLS checks pass; authenticated dashboard publishing and old-build behavior remain unverified.

## 3. Current capabilities and journey

The Literacy tab lists modules, includes optional path cards for budgeting, payslips and borrowing, and shows the bundled lesson update date with the count of lessons carrying reviewer/verification metadata. Learners can open lessons, complete quizzes, view completion, glossary and calculators. After a quiz retake, a new insight component compares it with the previous attempt on that quiz version and links to a separate anonymous percentile screen. The scoreboard requires at least 20 other learners. The bundled glossary currently contains 71 terms (minimum requirement: 60); the Learn shortcut count is derived from glossary data. Lesson content may be remote or bundled; progress and versioned quiz attempts are scoped per user. Admin users maintain lessons, progress, feedback and T-Bill rates.

## 4. Screens, components, hooks, state, services, persistence

- Routes: cediwise-mobile-app/app/(tabs)/(learn)/index.tsx; app/(tabs)/(home,budget,learn,business)/literacy/[moduleId].tsx; lesson/[lessonId].tsx; path/[pathId].tsx; scoreboard.tsx; module-complete.tsx; glossary.tsx; calculator/[calcId].tsx; calculator/vat-v1.tsx; calculator/investment-v1.tsx.
- State/hooks: stores/lessonsStore.ts, progressStore.ts; learning feature components under components/features/literacy/.
- Data: lessons, user_lesson_progress, user_lesson_quiz_attempts, lesson_feedback, learning_streaks, literacy_events, live_tbill_rates. Content sources include root content/ and app-bundled cediwise-mobile-app/content/.
- Admin: cediwise-dashboard/app/(dashboard)/learning-data/ and corresponding actions.

## 5. Business rules, validation, calculations, edge cases

Lessons load from Supabase with bundled fallback when request fails or returns no rows. When Supabase returns partial rows, the store now overlays remote metadata on the complete bundled curriculum so missing lesson IDs remain available. In the Docker database reviewed on 2026-11-27, `lessons` had 9 metadata rows, none with structured content, and no `mod02-tax-02` row; the route therefore uses bundled content for that lesson. Progress reads use remote upsert/read. A1 distinguishes `idle/loading/loaded/error`, retains last-known progress after read errors, exposes retry and clears in-memory state on account switch. A2 now persists completion and quiz writes in the shared account-scoped outbox, merges pending writes over remote reads, retries on connectivity recovery and upserts by `(user_id, lesson_id)`. Lesson and score versions are tracked separately: completion remains valid across content revisions, while scores with unknown or older versions are retained but hidden until retake. Sign-out keeps that account's pending writes; successful account deletion removes its literacy mutations from the shared outbox. The nullable version-column migration is applied to the local CediWise database; remote application and live sync are not verified. The main mobile PAYE calculator, literacy calculator, web fallback and Docker-local 2026 tax configuration use the resident schedule currently published by GRA. On 2026-11-27, the bundled PAYE lesson, glossary and quiz examples were corrected to the annual bands effective 2026-09-01. On 2026-11-28, official GRA sources were used to correct bundled education content for Act 1151 VAT rates and registration rules, the April 2025 E-Levy repeal, the Ghana Card PIN as an individual's TIN, GDPC deposit coverage limits current through 2026 with the announced January 2027 increases, and subscriber MoMo limits including the monthly caps effective November 24, 2026. The corrections cover the bundled curriculum, app glossary, and affected sections in the verified hosted CediWise Supabase lessons. Only selected lesson content sections were updated; other remote records were left untouched. The VAT estimate applies the combined 20% standard charge to the supplied bases, deducts only user-designated eligible purchase tax, rounds each tax line to pesewas, and caps each entered amount at GHS 1 billion; it does not resolve eligibility or filing rules. The share-return estimate includes user-entered sale value and dividends and excludes fees, taxes and annualization. Calculator scenarios remain estimates and do not model all reliefs, allowances, employment categories or historical rates. T-Bill projections depend on rate inputs and do not imply an executable investment.

**Editorial audit (2026-12-01):** A complete source scan covered 41 lesson bodies and 205 quiz prompts/marked answers. It identified unsupported or incorrect claims in tax, pension, mobile money, deposit insurance, investing, credit and other topics, plus multiple quiz banks whose questions do not match their lesson. This turn corrected selected pension accrual/access and example values, personal relief eligibility and illustration, MoMo signup identity guidance, GDPC quiz coverage, and an intestacy question. Many findings remain unresolved; see the editorial gate in `IMPROVEMENTS.md`. No hosted lesson content was read or changed as part of this audit.

## 6. Loading, empty, success, error, offline

Bundled lessons provide an offline content path. Literacy progress writes are durable in the shared per-account outbox and retry when connectivity returns; read failures retain last-known progress and expose retry. Focused Jest coverage checks account partitioning, restart restoration, duplicate coalescing, retry after failure, stale-version scores, logout races and read-state behavior. The local A2 pgTAP test passes seven ownership/version checks, and a store-level test passes save, restart, restore and successful reconnect sync. The mobile TypeScript check and bundled lesson validator pass. C1 path references and C2 trend/outbox behavior have focused unit tests. The local C2 pgTAP suite passes 13 cases for RLS, self-exclusion, peer deduplication, account deletion and 19/20/21-peer thresholds. Migration history currently lists C2 migration `20261128160000` in Local and Remote; this turn did not apply it, and deployed behavior was not tested. On a Pixel 9 Pro Android API 36 emulator, a real network interruption displayed the unavailable notice and “Progress unavailable” module labels; retry displayed loading then the unavailable state, and after Wi-Fi was restored retry returned to loaded 0/5 progress. Offline completion across restart/reconnect and changed-screen device/accessibility behavior remain unverified.

## 7. Dependencies

Depends on bundled content/seed tooling, Supabase lesson and progress tables, admin publishing, calculators, salary/tax rules and live T-Bill rates. Lesson completion and literacy analytics are distinct from budget completion.

## 8. Functional limitations and confusing flows

Bundled and remote content can drift. Content generation/backfill/seed scripts introduce another release path. Progress failure can be confused with a genuinely new learner state. Calculator values may differ from primary tools. Admin action authorization is not verified solely by the dashboard page guard.

## 9. Defects and failure modes

- **Corrected and verified:** A1 distinguishes failed reads from empty progress. Store tests cover initial failure, empty success, retained data, retry and account switching; Android emulator testing verified offline failure, retry and recovery after network restoration (stores/progressStore.ts; components/features/literacy/ProgressLoadNotice.tsx).
- **Corrected in current working tree:** offline progress uses the shared account-scoped outbox with version tagging and idempotent user/lesson upsert. Local ownership/version integration test passes; remote migration and device restart/reconnect remain unverified (stores/progressStore.ts; utils/offlineOutbox.ts; supabase/migrations/20261128135000_add_lesson_progress_versions.sql).
- **Needs editorial input:** validator reports no reviewer and verification date for all 41 lessons. Do not represent the bundle update date as a content review date.
- **Needs editorial correction and approval:** the 2026-12-01 review found factual errors in multiple lesson bodies and quiz explanations, plus quiz banks that test unrelated topics. The validator confirms structure, IDs and answer-index validity only; it does not prove that stems, distractors, marked answers or explanations are correct. Do not populate reviewer/date metadata until corrections are reviewed by an accountable editor.
- **Implemented and source-verified:** VAT and share-return CTAs now resolve to dedicated screens. Focused calculation tests cover same-base VAT rates, pesewa rounding, eligible input-credit labeling, share price/dividend returns, invalid inputs and numeric overflow. Device rendering and accessibility checks are still required.
- **Needs deployment verification:** C2 privacy, RLS and threshold behavior pass in local pgTAP; migration history lists the migration in Local and Remote, but deployed RPC behavior is unverified.
- **Needs Validation:** progress restore after reinstall/device change, and admin route/action authorization.

## 10. Performance, accessibility, security, testability

Content rendering and lesson length have not been profiled. Validate semantics for lesson structure, quiz controls, contrast, text scaling, focus order and screen readers. The scoreboard route exposes loading, unavailable, insufficient-cohort and percentile states and marks result text as a polite accessibility live region. A fresh Android API 36 emulator rendered the actual unavailable state while offline with Supabase unset; success and minimum-cohort states, screen-reader and large-text behavior remain unverified. Progress is personal learning data and must be scoped by user/RLS; admin service-role paths require action-level controls. Focused store tests cover empty versus failed progress reads, stale-data retention, retry and account switching; offline completion and calculator device/accessibility review remain outstanding.

## 11. Missing capabilities and requirements to confirm

Confirm lesson version migration, quiz retakes/scoring, completion criteria, offline progress, content attribution/review ownership, accessibility level, localization, and what learning history remains after account deletion. Confirm whether T-Bill rates are educational snapshots or intended real-time market data.

## 12. Proposed improvements

- **Quick wins:** distinguish “no progress yet” from “could not load progress”; show last-updated date/source for rates.
- **Medium effort:** queue/reconcile progress writes and validate bundled/remote content parity; add calculator cross-surface fixtures.
- **Substantial:** build a versioned learning-content pipeline with editorial approvals, accessibility checks and migration-aware progress tracking.

## Source map

See section 4 and docs/features/salary-and-tax/CURRENT_STATE.md; admin authorization concerns in docs/audits/SECURITY_AUDIT.md.


## Real or Scam game (source added 2026-12-19)

Observed in source; the migration and dashboard page are not deployed.

- Route: `cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/literacy/real-or-scam.tsx`; scenarios in `constants/scamGame.ts` (five levels of ten, pass mark 7).
- Results: queued on the phone (`utils/scamGameRuns.ts`), stored in `scam_game_runs` (`supabase/migrations/20261219090000_scam_game_runs.sql`), private to the owner under RLS.
- Analytics: dashboard `/learning-data/scam-game`, through the service-role-only `get_scam_game_analytics`.
