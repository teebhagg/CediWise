# iOS onboarding layout source review

**Checked:** 2026-11-26 13:28 UTC (Africa/Accra)  
**Candidate:** CediWise `0.3.2` / native build `1`; iPhone 17 Pro Simulator, iOS 26.3  
**Evidence type:** Current-candidate source check and simulator screenshots opened with `simctl`; this is not a Computer Use interaction pass.

## Changes reviewed

- The welcome screen reads live window size and font scale, uses a smaller hero area when accessibility text is enlarged, and can scroll so the primary action and legal links remain reachable. Text line heights follow the system font scale.
- The demo carousel shows “Step X of Y”. Back and Next now have visible labels and use the shared secondary-button adapter, with accessibility labels and hints. Both iOS and Android use HeroNative Button. Swipe navigation remains available.
- `SecondaryButton` now forwards an optional accessibility hint to the underlying platform adapter.

## Checks

- `npx eslint app/onboarding.tsx components/onboarding/VideoDemoCarousel.tsx components/SecondaryButton.tsx` — passed.
- `npx tsc --noEmit` — passed.
- Full mobile Jest suite — 94 suites and 1,037 tests passed.
- Current Release screenshot of the welcome route after simulator launch: [welcome, local-target Release build](2026-11-26-ios-release-welcome-heroui-local-target.png). Headline, description, Get Started, and legal links are visible in the iPhone 17 Pro viewport.
- Earlier Debug screenshots opened by simulator deep link: [welcome layout](2026-11-26-ios-welcome-source-review.png) and [demo carousel with step label and visible Next button](2026-11-26-ios-onboarding-carousel-source-review.png). The pre-fix Release screenshot showed Skip wrapping and a layered outline: [old SwiftUI-adapter capture](2026-11-26-ios-release-onboarding-demos-local-target.png). The current Release screenshot shows the HeroNative version with single-line Skip and a single outline: [current demo route](2026-11-26-ios-release-onboarding-demos-heroui-local-target.png).

## Limits

The screenshots verify rendering only. They do not verify button presses, swipes, large-text simulator settings, rotation, small-device layout, VoiceOver focus, video playback/recovery, or the onboarding journey. The current HeroNative Release candidate is installed and renders on iPhone 17 Pro. A screenshot taken four seconds after a fresh launch still showed the launch screen; a later screenshot showed the welcome route. This is an unmeasured observation, not a launch-time result. Computer Use is not exposed in this session, so iOS pass 1 and pass 2 remain **Blocked**. Android remains pending until the iOS-first visible runs can be performed.
