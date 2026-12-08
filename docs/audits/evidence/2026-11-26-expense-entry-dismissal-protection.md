# Single-expense dismissal protection

**Checked:** 2026-11-26 09:35 UTC (Africa/Accra)  
**Candidate:** CediWise mobile package 0.3.2, current working-tree source  
**Status:** Source, unit, type, lint, and bundle checks pass. Computer Use confirmation is blocked by host lock.

## Root cause

`BudgetTransactionModal` kept amount, note, bucket, and category in local component state. Its close/backdrop path and header close called `onClose()` immediately, and Expo UI's native sheet swipe also flowed directly into that close callback. Unlike `BatchTransactionModal`, single entry had no discard prompt, so a partially entered create or edit could disappear without warning.

## Change

- Added pure `hasUnsavedExpenseEntryChanges` and `resolveExpenseEntryCategoryId` helpers. New forms compare their values with initial defaults, including the selected default category; edit forms compare against saved transaction values and keep an existing category ID if the option is no longer listed.
- The modal's form state now belongs to a child mounted only while the sheet is visible. Reopening creates a fresh form instead of carrying stale local values forward.
- Close button, backdrop, Android Back/dismiss, and native sheet drag route through a discard confirmation when values changed. **Keep Editing** preserves the current form; **Discard** closes it. Untouched forms close without a prompt.
- The native SwiftUI bottom-sheet implementation and Android sheet implementation remain owned by `CustomBottomSheet` / `AppDialog`.

## Verification

- Focused Jest: 9 tests pass for untouched defaults, changed amount/note/bucket/category, changed saved expense, unchanged saved expense, and retention/defaulting of category IDs.
- Full mobile Jest: 93 suites and 1,026 tests pass.
- `npx tsc --noEmit`: pass.
- Targeted ESLint on `BudgetTransactionModal.tsx`, `expenseEntryDraft.ts`, and the test: pass. Targeted lint on the native header/menu changes also passed earlier in this continuation.
- iOS Expo JS export: pass, `entry-859dabfb35b7808e42cc729aa67ae821.hbc`, 6,172 modules, 15 MB Hermes bundle.
- Android Expo JS export: pass, `entry-8c4302522ca960bcaa325902da80a3e1.hbc`, 6,192 modules, 15 MB Hermes bundle.
- Latest full app lint: fail with 112 errors and 26 warnings elsewhere in the app tree; the touched files have no reported findings.

## Remaining validation

No simulator/emulator interaction occurred after this change. Computer Use timed out on state discovery and then reported the Mac locked. The Alert, swipe-to-close recovery, close-button path, Android Back, keyboard-open layout, and persistence/no-write result still need visible UI runs; the four-pass rule remains pending.

