# Home tour device check, 2026-12-10 (Android Pixel_9, account firstrun2-qa)

Replayed "Replay home tour" from Profile → Tours.
- First card "Your money snapshot" shows Back and Skip. Pressing Back on it ended the tour entirely (card gone, no previous step). Screens 11-12.
- Next on the first card advanced normally (screen 13).
- Not run yet: the segment-boundary Next/Back that the audit flagged (end steps leaking into the next segment). Needs a longer replay.
- Earlier accidental taps opened the dev menu and Google Calendar; no tour data was changed by them.

Audit source: Sonnet 5.5 medium read-only review (static only). Its top finding was confirmed in source (isFirst from the global STEPS_ORDER; non-final end steps call next()).

## Replay 2 (continued across the segment boundary)
- Home segment: "Your money snapshot" (Back/Skip/Next) -> ... -> "Your recent activity" (Back/Skip/Finish).
- Finish on "Your recent activity" moved straight to Budget's "Your budget overview" (no completion stop). Frame t01.
- "Your budget overview" is a segment-start step and shows Back. Pressing Back left the same step on screen; it did not return to the Home segment. Frames t02 and t03.
- Confirms the audit's finding 1 on device: Back shown at segment starts, and Back there does nothing visible.
- A stray tap at (300,1975) happened on the Budget screen after Finish; it did not show any visible effect.
- Not yet run: whether the Budget segment's own Finish ends the tour and persists completion; onboarding A1.4 device checks.

## Replay 3 (Budget segment to the end)
- Budget segment: "Your budget overview" -> "Organize your categories" -> "Track your spending" (Back/Skip/Finish). Frames replay3/b01-b03.
- Finish on "Track your spending" ended the tour cleanly; the screen became interactive. Frame b04.
- DB user_onboarding_state for firstrun2-qa: state_2_status = completed, updated_at 2026-12-09 08:26:50 UTC. Compare with the time of this run before treating it as a result of this replay.

## Fix: Back hidden at each segment's first step (2026-12-10)
- Change: constants/tourSteps.ts adds ONBOARDING_SEGMENT_FIRST_STEP_KEYS; contexts/TourContext.tsx passes isFirst from it.
- Device (fresh bundle, relaunch): first Home card "Your money snapshot" shows Skip and Next, no Back (g00). Budget segment start "Your budget overview" shows Skip and Next, no Back (g02). Mid-segment "Your recent activity" still shows Back (g01).
- Not changed: Finish on the last Home step still moves into the Budget segment. Needs a product decision.
- Tests: utils/__tests__/tourSegmentBack.test.ts (3); full Jest 229 suites / 1988 tests pass; tsc clean.
