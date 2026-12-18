# E4b lesson completion offline

- P2 confirmed immediately before the scenario: one Expo listener PID 31380 on port 8081, cwd `cediwise-mobile-app`, status `packager-status:running`.
- Parent stopped only local `supabase_kong_CediWise`; no simulator network settings were changed.
- Baseline: `Understanding Your Money` showed 0/6 lessons. Shared outbox had 0 items; SME queue was 0; budget queue keys were absent.
- Opened the only lesson authorized for this synthetic test, UI item 6 `Scoreboard UI test fixture`. The route displayed `Lesson not found`.
- Read-only source check: `cediwise-mobile-app/constants/literacy.ts` defines five `MOD-01` lesson IDs; the canonical bundled registry in `cediwise-mobile-app/constants/lessons.ts` has five `MOD-01` lessons. The sixth UI item has no resolvable route in the current bundle.
- No lesson was completed, no progress/outbox item was created, and no remote sync was attempted. Did not try another lesson.
- Screenshot: `E4b-fixture-lesson-not-found.png`.
- Status: blocked pending an approved resolvable synthetic lesson fixture or an approved alternate test method. Local Kong remained stopped at handoff.
