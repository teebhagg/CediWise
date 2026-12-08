# iOS header coverage source audit

**Reviewed:** 2026-11-27 00:36 UTC  
**Scope:** iOS navigation and app header implementations in `cediwise-mobile-app/app/` and `components/`.

## Findings

- A source search found 55 `StandardHeader` / `ExpandedHeader` call sites in 39 route files. Both components register their title, controls, scroll state, and optional lower slot through `useIOSHeaderRegistration` in `components/CediWiseHeader.tsx`.
- On iOS 26+, `contexts/IOSHeaderCoordinatorContext.tsx` applies `headerTransparent: true`, supplies `IOSProgressiveGlassBackground` as the native Stack `headerBackground`, disables `headerShadowVisible` and `headerLargeTitleShadowVisible`, and uses the native stack's soft top scroll-edge effect.
- Before iOS 26, the coordinator hides the Expo Router bar and the global `IOSUnifiedHeader` draws the shared progressive glass background and native SwiftUI header row. The shared iOS background has no bottom separator. The one-pixel border in `CediWiseHeader.tsx` is rendered only on Android.
- Root navigation hides the native bar by default. The `(tabs)` parent opts into an Expo Router native header on iOS 26+, and the route coordinator updates that header for the focused tab. The Profile nested Stack's default is overridden to hidden on all its declared screens.
- Auth and onboarding routes that use a full-screen composition have their navigation bars explicitly hidden; they do not show a separate app header.

## Verification boundary

This is a static source audit. It confirms shared wiring and the absence of an iOS separator in the implementation, but does not verify progressive blur/fade while scrolling, native back gestures, route transitions, or header behavior on every route in the simulator. Those still require visible interaction passes.

## Source evidence

- `cediwise-mobile-app/contexts/IOSHeaderCoordinatorContext.tsx`: native Stack options and progressive `headerBackground`.
- `cediwise-mobile-app/components/header/IOSProgressiveGlassBackground.tsx`: scroll-driven opacity, glass blur, and tint.
- `cediwise-mobile-app/components/header/IOSUnifiedHeader.tsx`: older-iOS shared header and glass fallback.
- `cediwise-mobile-app/components/CediWiseHeader.tsx`: `StandardHeader` / `ExpandedHeader` registration and Android-only separator rendering.
- `cediwise-mobile-app/app/_layout.tsx`: root Stack defaults and tab-group native-header configuration.
