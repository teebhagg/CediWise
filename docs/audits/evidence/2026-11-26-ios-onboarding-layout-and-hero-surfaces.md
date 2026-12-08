# iOS onboarding layout and HeroNative surface verification

**Reviewed:** 2026-11-26 18:04 UTC  
**Candidate:** CediWise `0.3.2` / build `1`, iPhone 17 Pro Simulator, iOS 26.3  
**Scope:** Responsive onboarding-demo layout, HeroNative buttons, and HeroNative card surfaces. This is not release sign-off.

## Changes reviewed

- The iOS and Android `PlatformButton` adapters render HeroNative `Button`; the shared `PlatformPressable` adapters route app press targets through HeroNative `Button` while retaining authored layout and React Native render-prop, press, and hover callbacks.
- iOS header actions use HeroNative buttons and action menus use HeroNative `Menu`. Native date, category, and sheet controls remain Expo UI controls.
- The shared card component uses HeroNative `Surface`. Standalone card roots in AI actions, MoMo status, vitals suggestions, quizzes, literacy callouts/examples/comparisons, onboarding tours, and the personalization prompt now use `Surface` as well. Existing colors/layout remain authored at the app layer.
- Onboarding demos compute video height from live dimensions, safe-area insets, and font scale. Main guide content is vertically scrollable; the bottom navigation actions stay outside that scroll area. Caption line height accounts for the current system font scale.

## Verification evidence

- `npx tsc --noEmit` — pass.
- Focused ESLint on the onboarding and migrated Surface files — pass.
- Full mobile Jest — 96 suites and 1,049 tests pass, including five `getOnboardingDemoVideoHeight` cases and four progress-width cases.
- `git diff --check` on the changed source and evidence paths — pass.
- Xcode Release arm64 simulator build — pass after setting `SENTRY_DISABLE_AUTO_UPLOAD=true`. The first attempt reached the bundle phase but failed while Sentry attempted a source-map upload; no Sentry upload was performed on the successful build.
- Release app installed and launched on iPhone 17 Pro Simulator, iOS 26.3. Latest executable SHA-256: `c2a33d6e56721233117aaf101e8b38d2459d112a272cedcb4cc9a00420c58c4a`.
- Static captures: [welcome screen](2026-11-26-ios-post-hero-surface-static.png), [earlier demo layout](2026-11-26-ios-onboarding-demo-layout-static.png), and [latest progress/Skip spacing](2026-11-26-ios-onboarding-progress-spacing-fix.png). The latest capture shows four progress segments clear of Skip. It does not exercise callbacks, swipes, fades, button resizing, compact-size scrolling, or large Dynamic Type.

## Verification limits

- Computer Use is approved but no Computer Use tool is exposed in this session. No app taps, swipes, button presses, or picker/menu/sheet interactions were driven. The four visible UI cells remain Blocked for iOS and Pending for Android because the required order is iOS first.
- Android has not been rebuilt after the current shared Surface and onboarding changes. Its earlier installed build is not evidence for this candidate.
- Docker Supabase API `http://127.0.0.1:54321` did not respond (`curl` returned HTTP `000`). Docker status could not be read because the restricted shell could not connect to the Docker daemon. No database changes were made in this continuation.
- No matched Instruments, Macrobenchmark, or Perfetto performance samples were run.

## Onboarding progress/Skip spacing follow-up

- The standard iPhone 17 Pro screenshot showed the last progress segment touching/overlapping Skip. `getOnboardingProgressButtonWidth` now reserves the Skip button and inset before sizing four centered targets; Skip is 64 points below 350 points of screen width and 72 points otherwise.
- The 280-, 320-, and 402-point sizing cases pass. The latest installed screenshot shows the segment row ending before Skip begins.
- Static verification only: button taps, slide transitions, swipe gesture, animation timing, and reduced-motion behavior still need Computer Use.
