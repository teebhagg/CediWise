# Android expense flow and shortcut retest

- **Date:** 2026-11-26, approximately 01:00–01:08 UTC (Africa/Accra)
- **Candidate:** Working-tree JavaScript in the installed development build; package `com.cediwise.app`, version `0.3.2`. No native rebuild or reinstall was performed.
- **Device:** Pixel 9 Pro API 36.0, emulator `emulator-5554`, through Android Studio Running Devices and Computer Use.
- **Account/data:** Local `cediwise-dev` with the existing Docker Supabase stress fixtures. No transaction was saved or added during these UI checks.
- **Access recovery:** `cua.getState()` timed out while listing all surfaces. `cua.getApp("Android Studio")` bound directly to Running Devices, after which screenshots, taps, and drags worked. This was a Computer Use surface-inventory timeout; it did not reproduce as an app crash or blocked UI interaction.

## H-02 Expenses menu and entry controls

### Android pass 1

From Budget, opened **See all** to reach Expenses and tapped the green plus. The menu exposed **Single Expense** and **Batch Expense**. Batch Expense opened its sheet. Tapping **Add to List** with an empty amount showed “Enter a valid amount.” Switching the bucket to **Wants** updated the category to **Data Bundles**. Android system Back dismissed the sheet. No draft was saved.

Then reopened the plus menu, chose **Single Expense**, and tapped **Save** with an empty amount. The form showed “Enter a valid amount.” Closed the form without saving.

### Android pass 2

Reopened **Batch Expense** from the Expenses plus menu. The sheet appeared again and dismissed with a downward drag from its handle. No transaction was saved.

### Screenshots

- [Batch Expense sheet](2026-11-26-android-expenses-batch-sheet.png)
- [Single Expense validation](2026-11-26-android-expenses-single-sheet.png)
- [Expenses list after scrolling](2026-11-26-android-expenses-scroll-pinned-header.png)

## D-01 Native date picker

Opened the New Transaction date control from the Business **Expense** shortcut. Android showed its native calendar dialog. Selected **November 25, 2026**, confirmed, and saw that exact date in the form. Reopened the calendar, selected November 24, and tapped Cancel; the form retained November 25. Reopened the picker and pressed Android system Back; the picker dismissed and November 25 remained selected.

Evidence: [native Android date picker](2026-11-26-android-native-date-picker.png).

Save, edit, keyboard coexistence, and relaunch persistence are not covered by this retest.

## T-01 Business shortcut transaction type

Tapped the Business **Expense** quick action twice, returning to Business between runs. Both New Transaction forms visibly selected **Expense**. Then opened **New Sale**; that form visibly selected **Income**. This checks that an explicit route type wins over remembered last-used state. All forms were exited without saving.

- [Business Expense shortcut result](2026-11-26-android-business-expense-shortcut.png)
- [New Sale selects Income](2026-11-26-android-business-new-sale-income.png)

After extracting the precedence logic into the tested resolver helper, Expense and New Sale were each opened twice on both platforms. Every Expense entry selected Expense, and every New Sale entry selected Income. iOS evidence: [Expense](2026-11-26-ios-business-expense-route.png), [New Sale](2026-11-26-ios-business-new-sale-income.png). Android evidence: [Expense](2026-11-26-android-business-expense-shortcut.png), [New Sale](2026-11-26-android-business-new-sale-income.png).

## H-05 Expenses scrolling

Dragged the long Expenses list upward. Records moved while the standard title row, calendar and plus actions, and filter chips stayed in place. See [mid-list screenshot](2026-11-26-android-expenses-scroll-pinned-header.png). This pass does not cover fast flings, edge refresh, scroll interruption, accessibility navigation, or repeated top/bottom transitions.

## Current outcome and limits

- The previously blocked Android Batch Expense menu-to-sheet handoff now passed two visible Computer Use runs on the working-tree JavaScript candidate.
- Single Expense and Batch Expense validation and dismissal paths worked. Android system Back and a sheet swipe both dismissed the batch sheet.
- Native Android calendar selection, Cancel, and Back behaved as expected for the displayed calendar date.
- The Business Expense shortcut type regression did not reproduce after the route-parameter precedence fix; the New Sale shortcut still selected Income.
- No crash or financial write occurred in these checks.
- This is emulator evidence from an installed development build with refreshed JavaScript, not a release build, a native binary rebuild, or production sign-off. Save/edit/persist, accessibility variants, physical-device behavior, full route coverage, and release performance measurements remain pending.

## HeroUI Native package check

The mobile package manifest declares `heroui-native` as `^1.1.1`; the lockfile resolves it to `1.1.1`. `components/Card.tsx` wraps the HeroUI Native `Card`. Therefore the requested HeroUI Native card implementation and current dependency version are already present; no package version change was needed in this retest.

## Regression test and focused checks

- `utils/__tests__/smeTransactionDefaults.test.ts`: **5 tests passed**, covering explicit Expense and Income route precedence, edit precedence, safe remembered/default fallback, and invalid route input.
- `npx tsc --noEmit`: passed.
- Focused ESLint for the route, resolver, and test file: passed.
- The full repository `git diff --check` found one trailing-whitespace line in the pre-existing `docs/features/momo-import/IMPROVEMENTS.md`; targeted checks for the touched tracked source and checklist passed. That unrelated file was left unchanged.
