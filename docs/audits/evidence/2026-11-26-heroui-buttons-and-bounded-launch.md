# HeroNative button coverage and bounded launch check

**Reviewed:** 2026-11-26 15:37 UTC (Africa/Accra)  
**Status:** Source checks and both Release builds pass; static screens are captured; Computer Use interaction checks remain blocked.

## Button coverage

- `PlatformButton.ios.tsx` and `PlatformButton.android.tsx` render shared actions with HeroNative `Button`.
- `PlatformPressable.ios.tsx` and `.android.tsx` map app-owned React Native press actions to HeroNative `Button`.
- Both adapters resolve React Native pressed/hover style callbacks and child render props, and forward press-in/out and hover-in/out callbacks.
- The chat quick-action chips and jump-to-bottom control now use the platform adapter.
- The iOS date-picker trigger now uses HeroNative inside Expo UI's `RNHostView`; the calendar remains Expo UI SwiftUI `DatePicker` inside a native popover.
- App-owned iOS and Android route-header actions use HeroNative. iOS action menus now use HeroNative `Menu` and `Menu.Item`; the expense category field remains an Expo UI SwiftUI `Picker`, and date/sheet controls remain native Expo UI controls.
- Android's route-header action buttons no longer use direct Expo Jetpack Compose button widgets; their authored Android colors, sizes, and icon/label layout are retained through the HeroNative adapter.
- `heroui-native` is already installed at `1.1.1`, the latest upstream release reviewed on 2026-11-26. No version change was needed: [upstream v1.1.1 release](https://github.com/heroui-inc/heroui-native/releases/tag/v1.1.1).

## Checks

- `npx tsc --noEmit`: passed.
- `npm test -- --runInBand`: 95 suites and 1,040 tests passed, including three adapter render-prop regressions.
- Focused ESLint on the changed adapter, picker, chat, and launch files: passed with the repository's pre-existing `react-hooks/refs` findings suppressed for `budget-chat-v1.tsx`'s unrelated `TypingDots` code. The normal full app lint baseline remains failing elsewhere.
- `npx tsc --noEmit`: passed after the final menu-trigger update.
- Focused ESLint on the changed button/header/category files: no errors; two pre-existing unused-hook warnings remain in `app/budget/categories.tsx`.
- Full Jest: 95 suites and 1,040 tests passed, including the three HeroNative adapter render-prop tests.
- iOS Release rebuild: `BUILD SUCCEEDED` for `0.3.2` / build `1`, iPhone 17 Pro Simulator on iOS 26.3. Installed and launched. Current bundle SHA-256: `d165d72036e79af9cf3de5346355f0f084ca69696d4bfdf728a4b9b167a8fd54`. Static sign-in capture: [iOS HeroNative screen](2026-11-26-ios-heroui-buttons-static.png). The bundle uses `http://127.0.0.1:54321` and the local disabled key; no hosted Supabase URL is embedded.
- Android Release: arm64-only 93 MB APK built successfully and installed over the existing app without clearing app storage. Emulator: Pixel 9 Pro API 36, `emulator-5554`; package `com.cediwise.app` reports `0.3.2` / version code `1`, `MainActivity` resumed. Bundle SHA-256: `39ad5bb04dcff010d2d312418746bc06b9edad7dc31745156680bf549276fcac`. Static sign-in capture: [Android HeroNative screen](2026-11-26-android-heroui-buttons-static.png). The bundle uses `http://10.0.2.2:54321`; no hosted Supabase URL was found.
- The Docker-local Supabase API is not responding in this session. No backend writes were attempted during this continuation.
- Static simulator screenshots: [2s](2026-11-26-ios-bounded-launch-2s.png), [4s](2026-11-26-ios-bounded-launch-4s.png), [6s](2026-11-26-ios-bounded-launch-6s.png), [10s](2026-11-26-ios-bounded-launch-10s.png). They show the launch animation early and the sign-in screen by the later capture. One capture during the transition is blank; this single diagnostic sequence is not a startup benchmark or an interaction pass.
- Computer Use was approved by the user but is not available in the current tool inventory. The Node REPL has no computer bridge. `simctl` and `adb` were used only for install, launch, and static screenshot capture. No tap, picker selection, menu, gesture, or button callback was verified on this candidate. Two independent visible passes per feature and platform remain outstanding.

## Launch bound

The custom overlay previously waited on `SplashScreen.hideAsync()` and a Reanimated completion callback with no guaranteed exit. The native hide promise is now fire-and-forget, and the overlay has a 2.5-second maximum lifetime after it mounts. The shell still needs a measured first-actionable-screen timing series; the screenshots do not prove a launch improvement.
