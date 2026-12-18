# Financial literacy: offline lesson completion (iOS, 2026-12-08)

**Scope:** A2.4 offline completion and sync on iOS simulator (iPhone 17 Pro), local Supabase only.

**Method**
1. Stopped `supabase_kong_CediWise` (19:24:41 UTC) to make the API unreachable. Learn tab showed "Learning progress unavailable" with Try again on the lesson screen.
2. Completed `mod01-budgeting-01` (5-question quiz, 3/5 = 60%) while offline. App showed "Lesson completed! Quiz score: 60%".
3. Restarted `supabase_kong_CediWise` (19:26:20 UTC).
4. Queried local DB:
   - `user_lesson_progress`: `completed_at` 19:26:15 (offline time), `updated_at` 19:26:28 (server write after reconnect).
   - `user_lesson_quiz_attempts`: version 1.1.0, score 0.6, attempted 19:26:15.871.

**Screenshot:** `ios-lesson-completed-offline.png` was taken after the sync, showing the completed quiz state (not the offline toast).

**Result:** offline completion and quiz attempt were queued and synced after reconnect. No app restart was done during the offline window, so restart with a pending queue is still open (A2.4).

**Content defect found during the quiz**
- Q4 ("Lesson guidance: cut wants first...") shows feedback "Option 0 follows all three principles." The correct option is B, which is index 1. This is a quiz-explanation error for the editorial gate.

**Not verified:** app restart while the outbox is pending, screen-reader and large-text behaviour, calculator device QA on changed screens, and editorial review (no reviewer or verification dates recorded).
