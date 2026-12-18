# Financial literacy: restart and large text (iOS, 2026-12-08)

## Restart with offline queue: NOT completed
- Kong stopped; lesson mod01-savings-01 quiz finished at 40% (2/5, not passing) while offline. Local display showed the result.
- App terminated and relaunched while still offline.
- After relaunch, the lesson showed "Learning progress unavailable" with no quiz result. The attempt was not restored.
- Outbox `@cediwise_shared_outbox:<user>` was empty before relaunch, so the 40% attempt was not queued.
- Earlier, while the process stayed alive offline, lessons never attempted (mod01-budgeting-02, mod01-savings-01) showed "Quiz completed, 60%". The relaunch cleared that, so the state was in memory only.
- Open question: whether passing attempts (>=50%) survive relaunch. Only the non-passing case has been observed.

## Large text (XXXL accessibility size): issues observed
Screenshot: `ios-xxxl-learn-tab.png`.
- "Learning progress unavailable" heading is clipped at the top, with descenders cut.
- Body text in the banner is truncated ("Couldn't load your learning progress. C") instead of wrapping.
- Module titles truncated with "..." ("Understanding Your...", "Financial Glossa...").
- Section label "MODULES" is clipped to "MODUL"; "9 available" is clipped at the right edge.
- Offline notice text overlaps the floating settings button.

Not verified: screen-reader labels, large text on the lesson and calculator screens (text clipping was seen on the Learn tab only).
