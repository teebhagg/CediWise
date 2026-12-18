# CUA resume: scroll investigation and expense filter recheck

- **Date:** 2026-11-26, 03:56 UTC (Africa/Accra)
- **Candidate:** Working-tree JavaScript in the installed development build; package `com.cediwise.app`, version `0.3.2`. No native build or reinstall occurred.
- **iOS device:** iPhone 17 Pro Simulator, iOS 26.3.1.
- **Android device:** Pixel 9 Pro API 36 emulator through Android Studio Running Devices.
- **Account and data:** Local `cediwise-dev`; fixture prefix `QA-LOAD-20261124`. No transaction was saved or changed.
- **Visual evidence:** Computer Use screenshots were inspected live. They were not exported to persistent image files in this session.

## Scroll-motion investigation

The supplied recording is the older Home screen. Source inspection found that `app/(tabs)/index.tsx` renders Home cards and the **Add expense** button inside an `Animated.ScrollView`. `ExpandedHeader` receives the same scroll value and collapses the large title as the list moves. On iOS 26, the Home route does not set the older-platform `snapToOffsets`; the shared native-header offset is used. This produces normal scroll movement and large-title collapse. The recording did not establish an accidental layout translation or a control that moves independently of its scroll container.

The current Expenses screen uses a compact `StandardHeader` and a separate `AnimatedSectionList`. On Android, the long list moved during a visible drag while the title row and filter chips stayed stationary. At a month boundary the first row was partly clipped at the list viewport edge; it was not underneath the header, and the section heading followed it in normal list order. This is expected scroll clipping, not evidence for a header overlap defect. No source change was made for that behavior.

## iOS observations

- A visible screenshot showed the compact **Expenses** title, chevron-only Back, separate calendar and plus actions, category chips, progressive glass behind the title/chips, and no visible bottom divider.
- Two filter state transitions were observed in one visit: **Needs → All** showed 70 expenses and ₵1,706.65; **All → Needs** showed 40 expenses and ₵1,015.30. The selected chip and the visible rows changed accordingly.
- These interactions are one exploratory visit, not two independent restored-start-state passes.
- Computer Use exposed the filter buttons but not the navigation-bar calendar/plus controls. Coordinate interaction on those controls returned `AXError.cannotComplete`; a visible scroll drag also returned the same error and did not produce an observed scroll. Menu opening, picker opening, and blur fade-on-scroll therefore remain unverified by this pass.

## Android observations

- The screen showed the standard compact Expenses header, separate calendar and plus actions, category chips, and the long November fixture history.
- A visible drag scrolled the list while the title, actions, and filter row remained stationary. The partially visible first card was clipped at the list viewport edge.
- A coordinate tap on **Needs** left **All** selected. Android Studio Running Devices exposes the host window instead of an app accessibility tree, so this attempt is marked **Blocked by the Computer Use surface**, not an app failure. This pass did not confirm the expected filter total.

## Native controls and HeroUI source check

- `BudgetTransactionModal` uses the SwiftUI-backed `AppDialog` sheet on iOS; `BatchTransactionModal` uses the SwiftUI native sheet on iOS and Expo UI's Compose-backed sheet on Android.
- The expense category selector uses Expo UI `Picker`; iOS action buttons resolve through the SwiftUI `PlatformButton` adapter.
- Date selection resolves to SwiftUI `DatePicker` on iOS and Android's platform calendar dialog.
- `components/Card.tsx` wraps HeroUI Native `Card`. The mobile manifest and lockfile already resolve `heroui-native` to `1.1.1`, the current version documented in the [HeroUI Native v1.1.1 release notes](https://heroui.com/en/docs/native/releases/v1-1-1). No dependency bump was needed.

## Outcome

The observed Home motion has a source-level explanation and appears intentional. No reproducible unintended movement was observed in Expenses, so no motion fix was applied. The Home recording should be retested on the current candidate with a repeatable scroll if the complaint concerns a specific element moving independently of its content. Full UI-plan sign-off remains open: current device surfaces blocked some direct taps/gestures, and broad route, data, performance, and accessibility checks remain pending.
