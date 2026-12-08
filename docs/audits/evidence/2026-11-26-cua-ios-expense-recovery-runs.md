# iOS expense interaction and recovery runs

**Recorded:** 2026-11-26 10:22 UTC (Africa/Accra). CUA did not expose per-action timestamps; this is the record time, not a fabricated event time.  
**Candidate:** local mobile package 0.3.2 on the dirty working tree at `528d9d5`; installed native build number was not captured.  
**Device:** iPhone 17 Pro Simulator, iOS 26.3.1, controlled through Device Hub.  
**Account/data:** local QA owner `cediwise-dev` (display name CediWise), `QA-LOAD-20261124` financial fixtures. The expense screen showed 70 records / ₵1,706.65 for December 2026. These are synthetic QA rows with dates after the record date.  
**Evidence form:** screenshots were visible in the Computer Use output but were not persisted to image files. This Markdown record is the durable evidence link; it does not replace a requested recording artifact.

## Batch entry pass 1 — dirty draft recovery

- Entered from the Expenses add menu and chose **Batch Expense**.
- Entered ₵42.75, note `iOS QA batch draft`, selected `QA LOAD | Groceries`, and tapped **Add to List**. The sheet showed one draft and a ₵42.75 total. **Save All was not tapped**, so no financial record was submitted.
- Double-tapped the sheet grabber while the draft was present; the sheet stayed open.
- Tapped Close → **Keep Editing**; the one draft and total remained.
- Tapped Close → **Discard drafts**; the sheet closed to Expenses. The list still showed 70 records / ₵1,706.65.
- Result: **Pass** for dirty-draft close protection, keep, and discard on this visible iOS run.

## Batch entry pass 2 — clean form recovery

- Restored a fresh starting screen by resetting the Computer Use connection; CediWise showed Home. Opened **See all expenses** → plus → **Batch Expense**.
- The blank form opened as an iOS sheet; **Save All (0)** was disabled. Tapped Close; the sheet returned to Expenses without a discard prompt.
- The Expenses screenshot again showed 70 records / ₵1,706.65.
- Result: **Pass** for blank-form open, disabled save, and clean close on a separate visible run.

## Header scroll observation

- On the first visible list drag, the expense rows moved from the Dec 14 group to the Nov 24 group while the compact Expenses title row, separate calendar and plus actions, and category chips stayed anchored in the same screen positions. No text label appeared next to the back chevron.
- Rows remained visible through the translucent header/filter region during the scroll. The source provides an iOS progressive glass background, but visual blur strength at the scrolled transition still needs a fresh screenshot review.
- Device Hub's accessibility tree then collapsed to `0 unknown`; the next action returned `AXError.cannotComplete`. A second drag attempt after the fresh Expenses entry also returned that error before a new screenshot could confirm the outcome.
- Result: **Partial** for anchored header motion on one visible scroll; the independent second scroll observation is **Blocked** by the exact Device Hub accessibility error. This does not count as two passing gesture runs.

## Current source and automated checks

- Expenses uses a compact `StandardHeader`, SwiftUI filter buttons, a native SwiftUI add `Menu` with separate Single/Batch choices, and separate calendar / add actions. The iOS header coordinator supplies `IOSProgressiveGlassBackground`; `headerShadowVisible` is false. Android retains its current Compose/menu appearance.
- The single-entry and batch-entry iOS sheets use the Expo UI sheet path. Dirty forms block interactive dismissal and expose an explicit close/recovery action.
- `npx jest --runInBand`: **Pass**, 93 suites / 1,026 tests.
- `npx tsc --noEmit`: **Pass**.
- Targeted ESLint on `AppDialog`, `BudgetTransactionModal`, `BatchTransactionModal`, `CustomBottomSheet`, and `app/expenses.tsx`: **Pass**.
- These checks are scoped to current source. They do not establish a native Release build, Android behavior, saved transaction persistence, or release performance.
