# Expenses compact header and Android batch retest

- **Date:** 2026-11-25, approximately 13:10–13:25 UTC (Africa/Accra)
- **Candidate:** Working-tree JavaScript bundle; HEAD `528d9d5`; no new native build installed.
- **Account/data:** Local `cediwise-dev`, existing Docker Supabase QA stress data. No expense was saved.
- **Devices:** iPhone 17 Pro Simulator, iOS 26.3.1; Pixel 9 Pro API 36.0 in Android Studio Running Devices.

## iOS compact header

The Expenses route shows the standard compact title row rather than the expanded large-title header. The separate More, calendar, and plus actions remain in the title row, with the category filter chips directly below in the same blurred header surface. No bottom border was apparent in the resting screenshot. This is one visual check; scroll-dependent blur, interrupted scrolling, and a second independent pass remain open.

The plus menu and native SwiftUI single/batch sheets were separately exercised in two earlier iOS passes. See [iOS entry-menu runs](2026-11-25-cua-ios-expense-entry-menus.md).

## Android batch entry

The Pixel screen showed the compact Expenses title row and category chips. Before the latest source adjustment, opening the plus menu showed **Single Expense** and **Batch Expense**. Selecting Batch Expense closed the menu, but no batch sheet appeared. Earlier Android use of the single-entry option did open its form.

The code now waits for the Android menu's `onOpenChange(false)` before opening the batch sheet and mounts the Compose-backed batch sheet only while it is requested. After Fast Refresh, the screenshot surface remained visible, but subsequent taps did not reliably activate the plus/menu controls. The new behavior therefore has **not** passed Computer Use retesting. No fixture or financial data was changed.

## Access recovery and evidence limits

`cua.getState()` timed out twice while trying to inventory available surfaces. Binding directly with `cua.getApp("Android Studio")` restored the Running Devices screenshot and input surface, allowing the prior failure to be observed. The latest candidate tap path then became unreliable after hot refresh. Screenshots were observed in the CUA session but were not saved as repository files in this run; do not treat this record as a screenshot link or final UI sign-off.

Static checks after the source adjustment passed: mobile `npx tsc --noEmit`, focused ESLint on the Expenses screen and touched header controls, and repository `git diff --check`. These checks do not replace the pending Android UI retest.
