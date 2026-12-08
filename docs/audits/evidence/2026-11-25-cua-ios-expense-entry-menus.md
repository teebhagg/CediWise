# iOS Expenses entry menu and sheets

- **Feature:** H-02 — Expenses action buttons and entry sheets
- **Candidate:** Current working-tree JavaScript bundle served to the installed app; native iOS app version 0.2.0, JS package 0.3.2. No native rebuild was made for this check.
- **Device:** iPhone 17 Pro Simulator, iOS 26.3.1, controlled through Device Hub Computer Use.
- **Account and data:** Local `cediwise-dev`; existing Docker Supabase stress history. No authenticated expense was saved.
- **Date:** 2026-11-25 UTC.

## iOS pass 1

Started from the Expenses screen with All/Needs/Wants/Savings filters visible. Tapped the green plus; the native menu showed **Single Expense** and **Batch Expense**. Single Expense opened the “Log Expense” form in the existing Expo UI SwiftUI sheet. A downward swipe dismissed it. Reopened the menu and selected Batch Expense; the native batch sheet opened with its half-height detent. Entered a temporary GHS 12.50 draft, added it to the list, removed it, and confirmed the list returned to zero before closing. Did not tap Save All.

Evidence: [batch sheet screenshot](2026-11-25-ios-expenses-batch-sheet-pass1.png).

## iOS pass 2

Returned to Expenses and reopened the plus menu from a fresh start state. The menu again exposed both entry choices. Selected Single Expense, tapped Save with the amount empty, and confirmed inline “Enter a valid amount” feedback with no save. Dismissed the SwiftUI sheet with a downward swipe.

Evidence: [plus menu screenshot](2026-11-25-ios-expenses-add-menu-pass2.png) and [single sheet screenshot](2026-11-25-ios-expenses-single-sheet-pass2.png).

## Result and scope

Both iOS UI passes passed for the plus menu, the single-entry sheet, the batch-entry sheet, and the tested dismiss/validation paths. The sheet wrappers were already native in source: `BudgetTransactionModal` uses the SwiftUI `BottomSheet` in `AppDialog`; `BatchTransactionModal` uses `CustomBottomSheet`'s SwiftUI implementation. The source change wires the plus menu to these existing flows and moves the Batch Expense choice out of More. Android parity remains pending. The row is not double-checked until two Android Computer Use passes also pass on the same candidate.
