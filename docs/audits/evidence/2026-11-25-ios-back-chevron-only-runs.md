# iOS back chevron verification

- **Date:** 2026-11-25 (Africa/Accra)
- **Candidate:** Working-tree JavaScript; Profile displays CediWise `v0.3.2`. No new native binary was built for this check.
- **Device:** iPhone 17 Pro Simulator, iOS 26.3.1, controlled in Device Hub.
- **Account:** Local `cediwise-dev` test account. No data was changed.
- **Expected:** The visible iOS back control contains the left chevron only, with no visible “Back” label. The control remains accessible and returns to the previous route.

| Run | Setup and action | Result | Evidence |
|---|---|---|---|
| iOS 1 — UIKit back | Open Tax & salary calculator from Home, inspect the native header, activate Back. | Pass — UIKit rendered a chevron-only item with no visible Back title; activation returned Home. Accessibility exposed the native Back button. | [Screenshot](2026-11-25-ios-native-back-chevron-pass-1.png) |
| iOS 1 — SwiftUI fallback | Open Profile from Home, inspect the header, activate the route-callback back control. | Pass — the chevron had no visible text label; accessibility exposed “Go back” with `chevron.left`; Home returned. | [Screenshot](2026-11-25-ios-back-chevron-only-pass-1.png) |
| iOS 2 — UIKit back | Reopen Tax & salary calculator from Home and repeat the visual and navigation check. | Pass — same native chevron-only appearance; activation returned Home. | [Screenshot](2026-11-25-ios-native-back-chevron-pass-2.png) |
| iOS 2 — SwiftUI fallback | Reopen Profile from Home and repeat the visual and navigation check. | Pass — same icon-only appearance; activation returned Home. | [Screenshot](2026-11-25-ios-back-chevron-only-pass-2.png) |

Android regression passes remain pending. This is focused UI evidence, not release sign-off for the complete mobile plan.
