# iOS HeroNative button adapter source review

**Checked:** 2026-11-26 13:28 UTC (Africa/Accra)  
**Candidate:** CediWise `0.3.2`, current working-tree JavaScript source  
**Evidence type:** Source inspection, checks, iOS JavaScript export, and an earlier pre-fix simulator capture. No post-change simulator interaction was performed.

## Requested behavior

Shared app action buttons use HeroNative Button on both iOS and Android. Native iOS navigation, menu, bottom sheet, and date picker controls remain platform-specific. Cards continue to use HeroNative Surface.

## Source changes

- `components/PlatformButton.ios.tsx` now adapts shared actions to `heroui-native` Button, matching the Android adapter. It normalizes string accessibility values and nested button labels.
- The SwiftUI-only `IOSActionButton` wrapper was removed. Native iOS menu, date-selection, and navigation components remain separate from the shared action-button adapter.
- `components/ButtonText.tsx` keeps action labels on one line, and the onboarding Skip action reserves its 88-point top-bar slot.
- The installed package resolves to `heroui-native@1.1.1` from the checked-in lockfile; this change does not alter dependency versions.

## Reproduction and verification

- The earlier simulator capture of the demo route showed the Skip text wrapping and a layered outline while the previous SwiftUI adapter was installed: [pre-fix screenshot](2026-11-26-ios-release-onboarding-demos-local-target.png). It is evidence of the old render only.
- Focused ESLint on the button adapters, button text, onboarding carousel, and primary/secondary wrappers — passed.
- `npx tsc --noEmit` — passed.
- Full mobile Jest — 94 suites and 1,037 tests passed.
- iOS JavaScript export completed to `/tmp/cediwise-ios-heroui-buttons-20261126`. Its 15,043,365-byte Hermes bundle contains the Docker-local API endpoint and one anon-role JWT; it contains no hosted Supabase endpoint, service-role JWT, or exact `.env.local` service-role key.
- A fresh iOS Release build succeeded with `xcodebuild -workspace ios/CediWise.xcworkspace -scheme CediWise -configuration Release -sdk iphonesimulator` and was installed/launched on the booted iPhone 17 Pro simulator. The app is `0.3.2` / build `1`; the new bundle SHA256 is `c828770f53ca5ac472c9c97a38a18697a380c4e10e7b1693be4126901c7db0d0`.
- [Current welcome screenshot](2026-11-26-ios-release-welcome-heroui-local-target.png) and [current demo screenshot](2026-11-26-ios-release-onboarding-demos-heroui-local-target.png) render the new app. In the demo screenshot, Skip is one line and the native/React Native double outline is gone. The splash was still visible in the first 4-second post-launch capture; a later capture showed the welcome route. No startup-time sample was measured.
- The user approved Computer Use, but no Computer Use tool is exposed in this session; the available Node REPL has no computer global, and `@openai/computer-use` is not installed. `simctl` works when sandbox escalation is used, but screenshots do not count as tap/gesture passes.
- `git diff --check` reports a pre-existing trailing whitespace line in unrelated `docs/features/momo-import/IMPROVEMENTS.md:3`; no unrelated file was changed.

## Sign-off limit

The source and automated checks support the adapter change, but do not prove the button styling or tap behavior is fixed on an iOS device. Reinstall/render the current candidate and complete two iOS Computer Use passes, then proceed to the two Android passes in the requested platform order. Do not mark this row Double checked until all four runs pass on the same candidate.
