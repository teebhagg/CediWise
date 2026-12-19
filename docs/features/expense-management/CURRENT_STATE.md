# Feature CW-MOB-05 — Expense history, entry, batch entry, and recurring expenses

**Last reviewed:** 2026-12-05
**Status:** A1 batch recovery, B1 recurring-obligation labeling, C1 expense search/export, and receipt-checked cancellation of queued expense deletions are implemented locally. A1.4, B1.4 and C1.4 remain open. See the [acceptance matrix](IMPLEMENTATION_PLAN.md#phase-e-acceptance-matrix-2026-12-05).

**Verified local results:** The iPhone 17 Pro simulator's saved Files export contained 1,268 rows totaling ₵446.47 and matched the local database fixture. The CSV preserved escaped content and excluded internal IDs. Phase E reran the local edit-conflict and history suites (20/20 and 191/191), including authenticated cross-account read, edit and delete refusal. See the [execution log](CODEX_LOG.md#e16-local-database-suites-and-owner-isolation--done-2026-12-05).

**Open release findings:** The independent review identified a previous-account recurring-load race, stale recurring edits, a UTC/local-date mismatch, failed recurring loads presenting as empty, stale batch draft submission, and two export revalidation gaps. These are source findings. Device evidence remains open for continuous history scrolling, expiry, reconnect, pending-delete cancellation, Android parity and full accessibility. See the [review findings](CODEX_LOG.md#e15-independent-standards-and-spec-reviews--done-2026-12-05).

**Offline deletion recovery (2026-12-04):** Failed expense deletions stay queued for automatic retry when connectivity returns, with a per-item Retry action. Queue copy now explains that pending work will retry online, and network errors use plain language. A queued delete can be canceled only after checking its server receipt and current owner-scoped row; cancellation restores the latest server row or the matching local queued insert. If the receipt cannot be checked, cancellation intent stays in the queue and resolves after reconnect. Existing queued deletes without a saved snapshot use the server row; a missing server row is not resurrected. Focused tests (57/57), TypeScript, and full mobile Jest (187 suites / 1,694 tests) pass. No simulator interaction was used to create or cancel a real expense; therefore the new per-delete action has no device screenshot evidence yet.

**Expense history continuation (2026-11-30):** Category filtering loads all matching server pages at a fixed revision before applying the client-side category filter; Uncategorized is selectable. Complete category snapshots are keyed by owner, filters, selected category and revision; partial/offline category lists retain pagination and incompleteness messaging. CSV export fetches every matching page, validates ownership/revision/row uniqueness, binds rows, category labels and filters to an immutable confirmation snapshot, invalidates it when owner or filters change, and rechecks ownership/generation before opening the share sheet. CSV states GHS and UTC, excludes internal IDs and neutralizes spreadsheet formulas. Successful exports stay in cache for up to 24 hours to allow recipient apps to read them; expiry cleanup runs while the Expenses screen is mounted and before later exports, and failed shares clean up immediately. Expiry is best-effort across app shutdowns because cleanup cannot run while the process is stopped. Offline month options are computed independently of the selected month; cached history carries an explicit possible-incompleteness message. Independent review findings were addressed. Focused tests passed (3 suites / 15 tests). TypeScript remains blocked by duplicate `seedMode` declarations in `cediwise-mobile-app/hooks/useBudget.ts:210,220`, outside this expense change. Simulator/share-sheet behavior remains unverified behind the Terms/Privacy consent screen; the local pgTAP suite remains blocked by stale local schema and migrations were not applied.

## 1. Purpose and problem solved

**Verified:** Records spending against budget buckets/categories and offers a way to track expected recurring costs.

## 2. Target user and expected outcome

**Inferred:** Personal-budget users need to record one expense quickly or enter several at once, review past spending, and account for repeat obligations.

## 3. Current capabilities and journey

Expenses route supports single or batch creation, month, bucket and category filtering, text search, confirmed CSV export of filtered history, month-grouped history, edit, and delete. On iOS, the HeroNative Add button opens a HeroNative menu for Single or Batch Expense; entry forms render in Expo UI SwiftUI bottom sheets, date selection uses native SwiftUI DatePicker, and category selection uses native SwiftUI Picker. Android uses HeroNative buttons with its current menu/sheet presentation and native date picker. Cards use the shared HeroNative Surface wrapper. Single-entry create/edit lets users choose Needs/Wants/Savings, category, amount, and note. Batch drafts report partial save and leave unsaved rows for correction. Recurring route supports add/edit/pause/resume/delete, frequency, start/end dates, bucket/category, and auto-allocation flag; clearly labeled monthly-equivalent planned commitments feed budget math but do not create expense records.

**Verified in source on 2026-11-26:** Single-entry create/edit compares its values with the opening values and asks before discarding changed fields when the sheet is closed or swiped down. Untouched forms close directly. Category IDs on edits remain intact even when their option is missing from the current list. Cards use HeroNative Surface and all app-owned button/press actions, including iOS and Android route headers, use HeroNative Button. The iOS expense menu uses HeroNative Menu; category selection remains a native SwiftUI Picker; sheets/date picker remain Expo UI native controls. Both press-action adapters resolve pressed/hover style and child render props and forward press/hover callbacks. TypeScript, focused ESLint, and full Jest (96 suites / 1,045 tests) pass. The latest iOS Release candidate is installed and welcome/onboarding-demo static captures were recorded; the prior Android Release predates the newest shared-source Surface changes. Menu/picker/sheet behavior, button callbacks, touch targets, filter sizing, and cards still need visible confirmation. The Computer Use tool is approved but not available in this session.

**Source correction on 2026-11-26 17:43 UTC:** The batch-entry sheet now keeps “Save All” in a fixed footer while the form and draft list scroll. Removed the caller’s extra disabled-state green background override, which produced the double-layer appearance in the user-supplied screenshots. TypeScript, focused ESLint, full mobile Jest, and an arm64 iOS Release build pass. The new candidate is installed and the Expenses route is statically captured, but the account has no budget cycle and Docker Supabase is unavailable; the batch sheet’s rendered state, keyboard behavior, and gestures remain unverified.
**Local fixture recheck (2026-11-26 22:37 UTC):** Docker reports the CediWise Postgres container healthy and local Auth health returned HTTP 200. A read-only Postgres aggregate found 2,552 `budget_transactions` across two user IDs, dated 2026-05-15 through 2026-12-14, plus 8 `budget_cycles` across two user IDs. The installed iOS Debug app opened Expenses and showed 70 items in its selected December 2026 section. No Docker restart or reseed was needed. This does not verify authenticated RLS isolation, paging beyond 500, or interaction with the native menu/sheets. See [local fixture and Expenses evidence](../../audits/evidence/2026-11-26-local-supabase-fixture-and-expenses-reload.md).

**iOS accessibility layout recheck (2026-11-27 00:29 UTC):** At iOS `accessibility-extra-large` text size, the expenses filter bar now expands with the labels and the month filter contributes its actual height to the native header inset. Expense rows reflow into stacked content, preserve full category/note text, and keep amount plus 44-point HeroNative edit/delete actions in their own row. A static simulator render shows no text/action overlap; the simulator was restored to its prior Large text setting afterward. TypeScript, focused ESLint, and the full mobile Jest suite (98 suites / 1,060 tests) pass. This does not prove horizontal filter scrolling or button actions; the Computer Use bridge remains unavailable. See [large-text reflow capture](../../audits/evidence/2026-11-27-ios-expenses-accessibility-reflow.png) and [restored-size capture](../../audits/evidence/2026-11-27-ios-expenses-accessibility-restored.png).

**iOS expense row spacing (2026-11-27 00:41 UTC):** Added more vertical separation between the title, bucket/source badges, date, and note so records scan as distinct groups. Captured the running iPhone 17 Pro Simulator at Large text size after the live reload; the visible fixture-backed rows have no text/action overlap. Focused ESLint and TypeScript pass. This is a static render check only; button and scroll gestures were not exercised. See [spacing recheck capture](../../audits/evidence/2026-11-27-ios-expenses-spacing-refined.png).

**Native expense control source recheck (2026-11-27 02:09 UTC):** `AppDialog` presents single-entry create/edit as Expo UI SwiftUI `BottomSheet` on iOS; `CustomBottomSheet` uses SwiftUI `BottomSheet` for batch entry; the iOS category adapter uses SwiftUI `Picker`; date selection uses SwiftUI `DatePicker` in an adaptive popover. Android keeps its Compose sheet and `DateTimePickerAndroid`. The current Expense route render and Profile/Announcements renders are static simulator screenshots; sheet presentation, picker/menu selection, cancel, save, and dismissal gestures remain unverified because the Computer Use surface is unavailable and the installed Xcode bundle has no Simulator GUI app.

**iOS filter chip spacing correction (2026-11-27 02:20 UTC):** The filter host retains its 74-point header slot, while the HeroNative controls now size to accessible text with a 44-point minimum instead of filling that entire slot. After Metro hot reload, a fresh iPhone 17 Pro simulator capture shows the filter buttons as compact horizontal pills with more vertical breathing room. Focused TypeScript and ESLint pass. This is static visual verification; selection, horizontal scroll, and large-text interaction remain untested. See [current chip capture](../../audits/evidence/2026-11-27-ios-expenses-filter-chips-refined.png).

**A1 durable batch recovery (2026-11-29):** Batch drafts now persist by account in AsyncStorage; stable draft IDs are reused for transaction and shared-outbox mutation IDs. A batch handoff waits for in-flight draft writes, commits each row durably before removing its recovery draft, and keeps committed-but-unsynced rows read-only with a retry-sync label. Transaction writes rebase changed transaction IDs against the latest stored ledger and reject same-row conflicts. Focused Jest: 4 suites / 24 tests pass; mobile TypeScript passes; targeted ESLint passes with existing warnings in `useBudget.ts` (the React Compiler `preserve-manual-memoization` rule was suppressed for that file). An independent review found and rechecked fixes for concurrent draft removal, stale ledger writes, and draft-read failure. Simulator/network/server-conflict/manual QA remains open; this is local source and unit-test evidence only.

**B1 and C1 local implementation (2026-11-29):** Recurring Expenses labels its monthly total as planned commitments and states that these are not posted expenses; users log payments separately. Expense history filters by text, category, bucket, and month, and offers CSV export only after confirmation of scope, count, GHS currency and UTC timestamps. The CSV omits internal transaction IDs and shares through already-installed Expo filesystem/share modules. Full history uses existing stable cursor-paged hydration and a virtualized SectionList. Focused Jest passed for filters, CSV safety/share and cursor pagination (2 suites / 9 tests); mobile TypeScript and targeted ESLint passed with the existing React Compiler rule suppressed for `recurring-expenses.tsx`. Device interaction and large-history export remain unverified.

## 4. Screens, components, hooks, state, services, and persistence

- Screens: `cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/expenses.tsx`, `app/(tabs)/(home,budget,learn,business)/recurring-expenses.tsx`, `app/(tabs)/(budget)/index.tsx`.
- UI: `components/BudgetTransactionModal.tsx`, `components/BatchTransactionModal.tsx`, `components/AddRecurringExpenseModal.tsx`.
- Logic/state: `hooks/useBudget.ts`, `hooks/useRecurringExpenses.ts`, `stores/budgetStore.ts`, `stores/recurringExpensesStore.ts`, `utils/recurringHelpers.ts`, `utils/budgetStorage.ts`, `utils/budgetSync.ts`.
- Persistence: `budget_transactions`, `budget_categories`, `budget_cycles`, `recurring_expenses`; user-keyed AsyncStorage cache and queued mutations.

## 5. Rules, validation, calculations, and edge cases

**Verified:** Single expense UI requires a finite amount greater than zero. A category is required if categories exist for the selected bucket; the UI permits an uncategorized expense when none exist. Transactions store ISO occurrence time and are optimistically persisted locally before sync. Recurring end dates require a valid `YYYY-MM-DD` calendar date; frequency converts to monthly equivalents (weekly ×52/12, biweekly ×26/12, quarterly /3, annual /12). Expired active recurring rows are deactivated during remote load when the write succeeds.

**Verified in current source and B1 scope:** Recurring expenses contribute planned monthly obligations to budget calculations but do not create dated transaction records. Users log payments separately; no due-item or reminder workflow is implemented.

## 6. Loading, empty, success, error, and offline states

History shows “No expenses match your filters”; recurring route provides loading/empty states and mutation toasts. Budget queue can leave failed writes pending while local state remains visible. Batch entry reports partial save and retry. **Needs Validation:** whether users can reliably distinguish locally queued from server-confirmed records in each route.

## 7. Dependencies and integrations

Depends on Budget cycles/categories, Sync Queue, connectivity, Supabase RLS, AsyncStorage, and for debt-linked transactions the Debt feature. Recurring expenses affect cash-flow and allocation calculations.

## 8. Limitations and confusing flows

The current Budget hydration source pages transaction history with a stable date-plus-ID cursor. Full-history iOS export matched the 1,268-row local fixture; continuous in-app scrolling through the oldest period remains unverified. Recurring expenses are planned obligations. Users log each payment separately. Month filters offer months with recorded expenses. Offline semantics vary between transaction and recurring stores.

## 9. Confirmed defects and unverified failure modes

- **Needs Validation:** Scroll through all pages on device and verify the filtered display against the local database. The separate full-history iOS Files export passed.
- **Inferred:** a local save followed by a failed remote write can look complete if the user does not notice queue status.
- **Needs Validation:** duplicate batch retry, account switch while drafts are open, and concurrent edits to the same transaction.

## 10. Performance, accessibility, security, and testability

`expenses.tsx` uses a grouped `SectionList`; recurring uses `FlashList`. Amount/category controls, focus restoration, and large-text behavior need a full device pass. Transaction notes and amounts are in local AsyncStorage-backed state. Local pgTAP checks verified expense ownership isolation. Full offline retry and account-return journeys remain open.

## 11. Missing capabilities and requirements to confirm

Recurring items remain plan-only by current scope: they affect budget planning, and users record a transaction separately when paid. Still confirm receipt/attachment needs, editability of imported items, and history retention. Search, category/month filters, confirmed CSV sharing and stable cursor pagination are implemented in local source.

## 12. Proposed improvements

- **Quick wins:** Clarify local-save versus remote-sync language and indicate when recurring items are only estimates.
- **Medium effort:** Add history pagination, search, duplicate-retry tests, and recurring occurrence/skip/paid semantics.
- **Substantial:** Provide a reconciled transaction ledger with recurring-instance confirmation, attachments, and full-history sync.

## Source map

`cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/expenses.tsx`; `app/(tabs)/(home,budget,learn,business)/recurring-expenses.tsx`; `components/BudgetTransactionModal.tsx`; `components/BatchTransactionModal.tsx`; `components/AddRecurringExpenseModal.tsx`; `hooks/useBudget.ts`; `stores/recurringExpensesStore.ts`; `utils/expenseEntryDraft.ts`; `utils/budgetHydrate.ts`; `utils/budgetSync.ts`.
