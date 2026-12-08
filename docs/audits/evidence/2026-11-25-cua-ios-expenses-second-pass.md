# iOS Expenses header Computer Use run — pass 2

- **Run:** Independent iOS pass 2 for Expenses actions, month filter, header gesture, and return title.
- **Timestamp:** 2026-11-25 11:44 UTC (Africa/Accra).
- **Device:** iPhone 17 Pro Simulator, iOS 26.3.1.
- **Installed app:** `com.cediwise.app`, native version 0.2.0; JavaScript package version 0.3.2 from the working tree. No new native binary was installed; the build number was not recorded.
- **Data:** Existing Docker-local QA data. November showed 29 expenses totaling ₵710.74; December showed 70 expenses totaling ₵1,706.65. No row was created or deleted.
- **Account alias:** `cediwise-dev`; the account alias came from the local verification baseline, not a fresh UI identity check.
- **Fresh start:** Returned to Home after the first Expenses interaction, then independently reopened Expenses.

## Actions and results

1. Tapped the Wants filter. It became selected and showed 15 expenses totaling ₵360.15 for December.
2. Opened month selection, chose November, and applied it. The screen updated to November and showed the corresponding history.
3. Opened Add, verified the “Log Expense” form, and dismissed it without saving.
4. Opened More and selected “Go back.” The app returned to Home and displayed the `CediWise` title.
5. Dragged the history to exercise header collapse. The compact title appeared while the filter chips and actions remained visible.
6. A thin horizontal seam remained below the navigation title after disabling the top scroll-edge effect and overlapping the progressive blur by one hairline. The requested no-line condition therefore **fails** on this candidate; see [collapsed header screenshot](2026-11-25-ios-expenses-header-collapsed-current.png).

## Evidence

- [Collapsed Expenses header after the attempted seam correction](2026-11-25-ios-expenses-header-collapsed-current.png)
- [Home after returning from Expenses](2026-11-25-ios-home-after-expenses-back.png)
- [Earlier Expenses control screenshot](2026-11-25-ios-expenses-header-controls.png)

## Status and limits

- H-02 action separation: pass in this run. More, month filter, and Add remain separate actions; the form opens and dismisses without saving.
- H-03 progressive blur/no bottom line: fail. The header responds to a drag, but the visible seam remains. The screenshot does not establish behavior across all routes or motion/accessibility settings.
- H-04 title return: pass in this run. Returning from Expenses shows Home's `CediWise` title.
- This is one iOS pass for these specific cases, not a complete iOS app audit. Device permission, offline, accessibility, release-binary, and Android runs remain outstanding.
