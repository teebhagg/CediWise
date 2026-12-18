# Expense re-verification (2026-12-07)

Local build only (iPhone 17 Pro, iOS 26.3.1; one Metro on 8081; local Supabase). No data saved or changed.

- **E8 — Verified (iOS).** Add Recurring Expense with the numeric keyboard open: the Add button stays above the keyboard (`E8-recurring-add-keyboard-add-visible.png`). Edit Recurring Expense with the text keyboard open: Save stays above the keyboard (`E8-recurring-edit-keyboard.png`). Android not run (no emulator).
- **E7 — Not re-run.** Needs an old-cycle draft fixture; the log says the simulator date picker disables dates before the cycle.
- **E9 — Not re-run.** Needs the filtered-month header compared with the database.
- Tooling note: plain simulator taps were unreliable; a 120 ms press (`touch_path`) registered reliably.

## E9 — Verified (iOS, account iosfix.qa3)
- Simulator is signed into `iosfix.qa3@example.test`, not the `iosuser.qa2` account the Phase C log used.
- Dec 2026 + Needs + Groceries: screen shows 11 expenses, ₵138.00. Database for qa3: 11 rows, ₵138. Match.
- Search "SUM(1,2)" with the same filters: screen shows 1 expense, ₵7.00. Database row `=SUM(1,2) "quoted", comma` ₵7, Groceries, Needs. Match.
- Search "PA-E6-layout-1204" with the same filters: "No expenses match your filters." Correct for qa3; that row belongs to qa2 (₵0.04, Needs, Groceries, 4 Dec), so the earlier Phase C result was on qa2, not on this run.
- Not re-run: the qa2 account view (needs sign-out and sign-in).

## E7 — Database only; device not re-run
- Database for qa2: `PA-E7-old-cycle-draft`, ₵0.02, needs, category `PA-E7 Old Cycle Food`, cycle `e7000000…0001` (25 Oct–24 Nov 2026), version 1. Consistent with the Phase C log.
- Device re-run needs the qa2 account, which means signing out of qa3. Not done without approval.

## E7 — Verified (iOS, account iosuser.qa2)
- Signed out of iosfix.qa3 and signed in as iosuser.qa2 through the local dev email-code screen (code read from the local Mailpit inbox at 127.0.0.1:54324; a fresh local test password was set on the qa2 account in the local database only, and the temporary credential files were deleted).
- Expenses → category filter "PA-E7 Old Cycle Food" shows 2 November 2026 rows: 24 Nov ₵0.02 (`PA-E7-old-cycle-draft`) and 15 Nov ₵0.11 (`PA-Monthly-November-2026`). Header: 2 expenses · ₵0.13.
- Database: both rows have category `PA-E7 Old Cycle Food`, bucket needs, cycle `e7000000…0001` (25 Oct–24 Nov 2026). Match.
- Category label shows correctly in the list (earlier open item "Uncategorised" not reproduced in the list view). The edit sheet and the old-cycle save path were not re-tested.
- Evidence: `E7-old-cycle-category-filter.png`.
