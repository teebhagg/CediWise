# CUA lock and current-source checks

**Checked:** 2026-11-26, approximately 09:14–09:42 UTC (Africa/Accra)  
**Candidate:** CediWise mobile package 0.3.2, current working-tree source  
**Scope:** Current Expenses native menu source, platform JS bundles, and Computer Use availability. This is not device UI or release-build sign-off.

## Computer Use

- The user reported that the Mac was unlocked.
- `cua.getState()` timed out after 30 seconds and reset the CUA kernel.
- After reinitializing CUA, `cua.getApp("Simulator")` rejected that display name as an invalid app. `cua.listApps()` then returned: “The Mac is locked and automatic unlock could not unlock it. Ask the user to unlock the Mac manually before continuing.”
- A later retry reinitialized after kernel inactivity; `cua.getApp("com.apple.iphonesimulator")` also returned `Invalid app`. A second `cua.listApps()` again reported that the Mac was locked. The user had already reported that the Mac was unlocked.
- After a 30-second recovery wait, a fresh `cua.getState()` timed out again after 30 seconds and reset the CUA kernel. No subsequent UI interaction was possible.
- No UI actions or screenshots were captured in this check. The previously recorded iOS and Android interactions remain historical partial evidence only. iOS must be resumed before starting new Android UI passes.

## Source cross-check

- Expenses Add now declares native SwiftUI menu entries for **Single Expense** and **Batch Expense** in `components/header/IOSHeaderButton.tsx` and `app/expenses.tsx`.
- The entry forms use `components/common/CustomBottomSheet.tsx`, whose iOS implementation presents Expo UI's SwiftUI `BottomSheet`; Android uses the Expo community bottom-sheet adapter.
- iOS date selection uses Expo UI SwiftUI `DatePicker` in `components/common/NativeDateSelection.ios.tsx`. Android uses `DateTimePickerAndroid.open` in `components/common/NativeDatePickerController.android.tsx`.
- `components/Card.tsx` wraps HeroUI Native's `Card`. The local package, lockfile, and registry latest tag were already checked at `heroui-native` 1.1.1; see [dependency evidence](2026-11-26-heroui-native-version-check.md).
- These are source/dependency checks. They do not prove native rendering, gestures, accessibility, or runtime behavior for the current candidate.

## Checks run

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Pass |
| ESLint on `app/expenses.tsx`, `components/header/IOSHeaderButton.tsx`, and `components/header/headerTypes.ts` | Pass |
| Full `npm test -- --runInBand` | Pass: 92 suites, 1,017 tests |
| Full `npm run lint` | Fail: 114 errors and 26 warnings across existing app files; diagnostics include hook/React Compiler findings in Budget and chat/template routes. The three changed files passed targeted lint. |
| `npx expo export --platform ios` | Pass: 6,171 modules, 15 MB Hermes bundle, about 67 seconds |
| `npx expo export --platform android` | Pass: 6,191 modules, 15 MB Hermes bundle, about 67 seconds |

Both exports were written under `/tmp/cediwise-*-export-check-20261126`, outside the repository. Export validates Metro bundling only; it is not a native compile or a device run.

## Build boundary

The latest disk check showed 4.0 GB free. No native build was attempted: the previous iOS build was blocked by Xcode/CoreSimulatorService and the previous Android build stopped with `No space left on device`. A current native candidate and its build numbers remain unverified.

