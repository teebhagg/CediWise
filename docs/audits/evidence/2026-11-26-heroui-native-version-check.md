# HeroUI Native dependency check

- **Checked:** 2026-11-26
- **Package:** `heroui-native`
- **Installed version:** Local manifest declares `^1.1.1`; lockfile and installed package resolve `1.1.1`.
- **Latest-release check:** HeroUI's official [release notes](https://heroui.com/en/docs/native/releases) list v1.1.1 as the latest release on 2026-11-26. The current npm search result for the package still lists 1.0.11, so those public metadata views are inconsistent; the installed lockfile already pins 1.1.1.
- **Source:** The shared `components/Card.tsx` now wraps `Surface`; `PlatformButton.ios.tsx`, `PlatformButton.android.tsx`, and `PlatformButton.tsx` wrap HeroNative `Button`. Shared `PrimaryButton` and `SecondaryButton` use the platform adapter.
- **Outcome:** No package update was needed. Current source passes TypeScript and focused ESLint checks; visual and interaction regression checks on both platforms remain open.
- **Automated verification:** `npx tsc --noEmit` passed; `npx jest --runInBand` passed 93 suites / 1,026 tests; focused ESLint passed for the shared controls and affected routes; iOS Expo export passed at `/tmp/cediwise-ios-heroui-20261126` with 6,171 modules.
- **Verification boundary:** Package files and official release notes were checked. No current-source native build or simulator visual comparison was possible. Android export and visible platform runs remain pending to preserve the requested iOS-first order.

Registry: [npm package](https://www.npmjs.com/package/heroui-native).
