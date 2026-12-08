# iOS Expenses header Computer Use run

- **Run:** iOS pass 1 for Expenses header controls and nested-route Back fallback.
- **Timestamp:** 2026-11-25 11:02 UTC (Africa/Accra).
- **Device:** iPhone 17 Pro Simulator, iOS 26.3.1.
- **Installed app:** `com.cediwise.app`, version `0.2.0`; native build number was not recorded. The JavaScript package version is `0.3.2`; working-tree JavaScript was loaded into the installed app. No new native binary was built.
- **Data:** Existing Docker-local Supabase stress dataset; screen showed December 2026 with 70 expenses totaling ₵1,706.65. No test transaction was created or deleted.
- **Account alias:** `cediwise-dev` from the local verification baseline; account identity was not re-opened in the UI during this visual pass.

## Observed results

1. Opened Budget, then Categories. A chevron plus “Back” appeared on the left even though Categories was the first screen in its nested stack. Pressing it returned to Budget. This exercised the plain SwiftUI fallback, not the UIKit back item used when the owning stack has a previous child route.
2. Opened Expenses from Budget. The expanded header showed independent More, month-filter, and Add controls with separate glass surfaces, plus the All / Needs / Wants / Savings chips below the title. The header had no visible bottom divider.
3. More opened the menu with “Go back” and “Batch Add”.
4. Month filter opened its month-selection panel and dismissed without changing the selected period.
5. Add opened “Log Expense”; the empty form was dismissed without saving.
6. Attempted a list scroll with Device Hub scroll and drag input. One scroll returned `AXError.cannotComplete`; subsequent scroll/drag attempts returned without visible list movement. The cause is undetermined, so the progressive blur transition on scroll is **Blocked** rather than passed or failed.

## Evidence

- [Expenses header screenshot](2026-11-25-ios-expenses-header-controls.png)
- The Back fallback and its return action were observed in the same Computer Use session; no separate image was saved for that state.

## Scope

This is one iOS UI pass only. The second iOS pass and both Android passes remain pending. Android was not opened, preserving the requested iOS-first order. This run does not validate the full Expenses workflow, gestures beyond header taps and Back, release-build behavior, accessibility settings, or all header collapse states.
