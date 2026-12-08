# HeroNative global component source audit

**Checked:** 2026-11-27 04:26 UTC
**Scope:** `cediwise-mobile-app/app` and `cediwise-mobile-app/components`  
**Evidence type:** source inspection only; no callback, accessibility, interaction, or device sign-off.

## Findings

- `components/PlatformButton.ios.tsx` and `.android.tsx` both render `Button` from `heroui-native`; the shared `PrimaryButton` uses this adapter.
- `components/PlatformPressable.ios.tsx` and `.android.tsx` both render HeroNative `Button` with a transparent style reset for layout compatibility. The `Pressable` import scan found app/component consumers routed through `@/components/PlatformPressable`; no app-owned import of `Pressable` or `Touchable*` directly from React Native was found.
- `components/Card.tsx` renders HeroNative `Surface`. Additional card-like surfaces found by import scan (`BatchTransactionModal`, `CediTourCard`, `ApplyVitalsCard`, MoMo, AI, vitals and literacy card components) also use HeroNative `Surface` directly.
- Custom iOS header actions in `components/header/IOSHeaderButton.tsx` use HeroNative Button. The Expenses Plus trigger retains its HeroNative button appearance inside Expo UI `MenuView`; Expo UI owns the dropdown on iOS (SwiftUI `Menu`) and Android (Compose `DropdownMenu`). Menu selection maps the action ID to the matching single/batch callback and preserves haptics. UIKit owns the native back-chevron-only path.
- The mobile manifest and lockfile resolve `heroui-native` 1.1.1. The official [HeroUI Native releases page](https://heroui.com/en/docs/native/releases) lists v1.1.1 as the latest release for November 2026. The installed version is current; no dependency change is needed.

## Remaining verification

The source inventory does not verify that every route's callback fires once, disabled/loading states are correct, touch targets meet expectations, VoiceOver/TalkBack labels are clear, or cards/buttons remain visually consistent at compact and large text sizes. The current iOS Expenses render confirms the updated route still mounts with the HeroNative Plus trigger; the dropdown itself was not opened. Complete those checks through the required current-candidate visible passes on iOS first, then Android.
