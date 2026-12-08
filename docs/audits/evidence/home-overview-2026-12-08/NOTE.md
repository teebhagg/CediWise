# Home Add expense at Android font scale 1.3 (2026-12-08)

- Home screen: "+ Add expense" renders as one full-width, centered button (label group centered). Not stacked.
- Not checked here: the Add expense sheet at the large detent, which the A1.4 Partial item is about.
- Font scale restored to 1.0 afterwards.

## Follow-up (same day)

- Add expense sheet at font scale 1.3 (large detent): "Add another" and "Save expense" stack full-width and are fully visible; no clipping.
- "+ Add expense" label on Home changed from font-semibold to font-normal (400). Verified visually on Android at 1.3.
- Font scale restored to 1.0.

## B1.4 on-device follow-up (iOS, 2026-12-08)

- What's new → MoMo card → "See how" opened the Import MoMo screen and the "How to import" sheet. All four steps render and are readable at default text size.
- The screen shows "Shortcut import unavailable" because automatic MoMo import is off in this release (expected).
- Not checked: Android "See how" route, feedback and MoMo flag combinations, and the standards/spec review.

## B1.4 Android See how (2026-12-08)

- What's new → Import MoMo card opens the Import MoMo screen. The "How to import" sheet opens from the book icon in the header ("Open this again: use the book beside the phone settings").
- The Android sheet renders three steps (Review then log, Or paste one SMS, Open this again) with no clipping at default font scale. The copy differs from iOS by design (no Shortcuts steps on Android).
- Not checked: feedback and MoMo flag combinations, and the standards/spec review.

## Feedback prompt gate fix (iOS, 2026-12-08)

- Cause: the feedback check ran once at launch, before profile and onboarding loaded, and never re-ran.
- Fix: usePeriodicFeedbackPrompt re-runs the focus evaluation once its gates become ready (one counter bump per focus).
- Re-test with fixture (homeFocusCount 4, first focus 6 days ago): the feedback prompt appears on Home; counter moved to 5.
- Not checked: MoMo intro combination (iOS import route unavailable), What's new overlap with the prompt.

## MoMo home intro combination (Android, 2026-12-08)

- Intro shows on Home once the device-local pending marker is set (the earlier gate: pending marker absent).
- "Not now" dismisses the sheet, stores the seen flag, and it does not reappear after a cold start.
- "Import MoMo" opens the Import MoMo screen with Scan SMS and paste options.
- Storage restored to the pre-test copy.
- Not checked: What's new overlap with the intro, and iOS (no import route).

## What's New overlap and existing-user view (Android, 2026-12-08)

- The What's New card renders on Home for an existing user with no completed guide history (Import MoMo expenses; See how, Later).
- With the feedback prompt eligible, the feedback modal shows and the What's New card is hidden. No overlap.
- The MoMo home intro sheet is retired (Home shows only What's New).
- Not checked: the card returning after the feedback modal closes; the v0.3.2 vs current-build release comparison; UX audit.

## What's New with several entries (Android, 2026-12-08)

- Draft entries for changes since v0.3.2 added as 0.3.3 (savings vault, offline debt payments, plans and trial, SME ledger). Copy needs owner approval.
- The card shows one entry at a time, newest first. Later hides the whole queue for 3 days (max 2 snoozes), so the other entries wait.
- UX finding: the queue needs a batched view (for example "4 new features" opening a list) instead of one card per 3 days.

## Batched What's New (Android, 2026-12-08)

- Several unseen features show as one card ("6 new features"). "See how" opens the What's new list with NEW and Earlier sections.
- Opening one entry marks it seen; the card count drops to 5.
- Unit tests: whatsNewBatch.test.ts (2 passed).
- Uncommitted: useWhatsNew, featureGuideStateCore, index.tsx card wiring, app/whats-new.tsx, featureGuides entries.

## Batched What's New on iOS and header fix (2026-12-08)

- iOS card: "6 new features" with See how and Later.
- iOS list: dark background, header with back button and title "What's new". The first build had no header (root stack hides iOS headers by default); fixed with headerShown true.
- Android list header changed to dark theme (not re-captured after the change).
- Not checked on iOS: Later and Dismiss on a batch, opening an entry from the list.
- iOS storage restored to the pre-test copy.
