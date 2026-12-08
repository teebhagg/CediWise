# iOS control and header source audit

**Reviewed:** 2026-11-27 05:30 UTC  
**Scope:** Expo Router mobile app source under `cediwise-mobile-app/app/` and `components/`.

## Source findings

- `PlatformButton.ios.tsx` and `PlatformButton.android.tsx` render `heroui-native` `Button` and preserve the shared app button API.
- `PlatformPressable.ios.tsx` and `PlatformPressable.android.tsx` render `heroui-native` `Button`. A TypeScript AST scan found no JSX `Pressable` in `app/` or `components/` imported directly from `react-native`; remaining app-owned press actions route through the platform adapter or another explicit native component.
- A JSX/import scan found no `Button` JSX in app screens/components whose named `Button` import resolved outside the platform adapter or `heroui-native`. This is source evidence only and does not prove every control callback works at runtime.
- Added `utils/__tests__/heroNativeControlCoverage.test.ts` so a newly introduced JSX press control imported directly from React Native fails the test unless it goes through the shared adapter.
- The shared `Card` wrapper uses HeroNative `Surface`. Several feature cards use HeroNative `Surface` directly. This establishes usage, not complete migration of every card-shaped `View` in the app.
- `StandardHeader` and `ExpandedHeader` register visible route-header content through `IOSHeaderCoordinatorContext`; `IOSUnifiedHeader` displays the shared background. `IOSProgressiveGlassBackground` maps scroll collapse progress to blur-layer opacity, using full opacity when there is no collapsing scroll value. Root and nested Expo Router stacks hide their native headers except the iOS 26+ tabs stack, which is overlaid by the shared native header system.
- `IOSHeaderButton` renders HeroNative buttons; iOS route menus use Expo UI `MenuView`. The category picker and date/sheet controls use Expo UI native components as separately required.

## Verification boundary

The current iOS Debug candidate installed and launched on iPhone 17 Pro, and a static Home screenshot was captured. CoreSimulatorService disconnects during navigation and screenshot requests; its launchd job is unregistered in this host and the selected Xcode bundle has no `Simulator.app`. Computer Use is not available in the current tool inventory. Therefore this audit does not mark any interaction, header animation, button callback, or visual consistency pass complete. The four visible verification runs per feature/fix remain outstanding.

The architecture test passes with focused ESLint, TypeScript, and full mobile Jest (102 suites / 1,076 tests). It guards only React Native `Pressable`/`Touchable*`/`Button` imports in TSX; it does not prove app-wide card composition or runtime action behavior.
