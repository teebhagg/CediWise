# iOS onboarding progress dots use HeroNative

**Reviewed:** 2026-11-27 04:41 UTC (Africa/Accra)  
**Scope:** Source, focused checks, guarded bundle, and simulator availability. No interaction or release sign-off.

## Change

`cediwise-mobile-app/components/onboarding/VideoDemoCarousel.tsx` now renders each intro progress indicator with the explicit shared HeroNative `Button` adapter instead of the generic `PlatformPressable` adapter. The previous adapter also rendered HeroNative `Button` on iOS and Android, so this is a source-level consistency change, not a discovered raw React Native control. The four segmented tracks retain their width/active-fill animation, step labels, selected accessibility state, and 44-point height. The indicator remains a ghost/icon-only action so no new visible button chrome is introduced.

## Verification

- Focused ESLint: pass.
- Mobile TypeScript: pass.
- Onboarding layout suite: 10/10 pass.
- Guarded local iOS export: pass, 6,117 modules. Bundle SHA-256: `12b2660e0c858a004008f9b126d17c2102b9421cd867552fb67067039cda2ec4`.
- Docker-local Supabase health: pass; API endpoint reported as `http://127.0.0.1:54321`.
- iOS native rebuild: incomplete. The guarded `expo run:ios --device "iPhone 17 Pro"` reached Xcode/CocoaPods target processing, then timed out at 35 seconds before build completion or installation.
- UI/gesture verification: blocked. `simctl` reports CoreSimulatorService `Connection refused`, the selected Xcode installation has no `Simulator.app`, and the Computer Use bridge is not exposed in this session. The existing intro screenshot predates this source change and is not presented as current-candidate verification.

The unguarded Expo build attempt was stopped immediately after it loaded the checkout's hosted Supabase URL. The later export and rebuild explicitly overrode the app API URL/key from Docker-local Supabase; no hosted database operation was performed.

## Status

The source requirement that onboarding progress actions use HeroNative is implemented. Current-candidate visual, tap, VoiceOver, and gesture behavior still need verification in the iOS Simulator. Android remains deferred until the iOS UI work is complete.
