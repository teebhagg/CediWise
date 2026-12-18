# CediWise store review prompt

**Status:** Implemented locally; store and device behavior remain unverified.
**Date:** 2026-11-09

## Goal

Give CediWise users a low-friction way to leave a public App Store or Google Play review while preserving the existing private feedback flow for product research and support.

## Current product context

- The Home screen already shows a private 1–5 rating prompt after repeated use. It accepts an optional note and writes to the app's feedback table.
- Profile > Help already contains a “Send feedback” route.
- The app is Expo SDK 54. The reviewed package manifest has no `expo-store-review` dependency or native store-review call.
- The iOS listing URL exists in `constants/update.ts`; the Android package ID is `com.cediwise.app` in `app.json`.
- Store review prompts may be suppressed by the platform. The app cannot treat an API call as proof that a review was shown or submitted.

## Approaches considered

1. **Native review request plus a permanent Settings link — recommended.** Request the platform's native review sheet after the user has experienced a real CediWise value moment; let users open the store listing themselves from Settings at any time.
2. **Settings link only.** Lowest implementation and interruption risk, but depends on users finding the link without a timely prompt.
3. **Custom stars followed by a store redirect.** Rejected. It mixes private research with public reviews and can filter which users reach the store prompt.

The user approved approach 1 in this conversation.

## Proposed behavior

- Keep the existing private feedback prompt and “Send feedback” form unchanged.
- Add the Expo StoreReview native API for iOS and Android. Do not show a custom question, star selector, or positive-rating check before requesting a store review.
- Make the automatic request eligible only after the user has completed budget setup, saved at least one budget transaction, and returned to Home after at least four Home visits spanning five days. Request it at a quiet Home-screen moment, never at launch, during the first-run tour, while another modal is open, or during a time-sensitive task.
- Coordinate with the private feedback prompt: never show both in the same session; defer the native request for at least 30 days after the private prompt was submitted or dismissed.
- Persist one automatic request attempt per signed-in user on-device. Treat attempt as attempted, not displayed or submitted; rely on the Settings link if the store suppresses the native sheet. Do not store a user's store rating in CediWise.
- Add a “Rate CediWise” item under Profile > Help. On iOS, open the existing product page with `action=write-review`. On Android, open the Play Store listing for `com.cediwise.app` with `showAllReviews=true`, with a web URL fallback if the app link cannot open.
- Catch review API/link errors without blocking app use. Keep the native review card unmodified and do not offer rewards or require a review.

## Data and privacy

Only the request-attempt timestamp/eligibility state is stored locally, scoped to the signed-in account. Do not collect the selected store star rating, review text, or claim that a review was submitted. Private feedback remains in the existing CediWise feedback flow.

## Components and likely files

- `cediwise-mobile-app/package.json` and lockfile: add the Expo StoreReview module compatible with SDK 54.
- `cediwise-mobile-app/app/(tabs)/index.tsx` and a focused review-eligibility hook/storage helper: schedule the native request after the agreed value and frequency gates; coordinate with the existing private prompt.
- `cediwise-mobile-app/app/profile/index.tsx`: add the persistent platform-aware store link under Help.
- `cediwise-mobile-app/constants/update.ts` or a small store-links module: keep the existing iOS URL and define the Android listing URL in one place.

## Acceptance criteria

- Private feedback still collects internal ratings/comments and never determines who receives a store review request.
- The native review prompt is requested only after the eligibility gates and not while another prompt/modal is active.
- A user can open the correct store review page from Profile > Help on both platforms.
- Unsupported platforms and store/API failures leave the app usable.
- Review attempts are recorded locally without claiming that a public review was submitted.
- No rewards, forced prompts, custom pre-review questions, or positive-rating gates are introduced.

## Verification scope

After implementation, run a type check and `git diff --check`. Do not run database or deployment commands. Native prompt visibility is controlled by Apple/Google and must be treated separately from source-level or build verification; validate the settings link on each platform when a suitable device/build is available.
