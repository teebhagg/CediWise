# CW-MOB-05 — Expense and recurring expense improvements

**Last reviewed:** 2026-11-30
**Evidence basis:** [Current state](CURRENT_STATE.md), expense/recurring screens, cursor-paged budget hydration and focused local tests. B1/C1 source changes are locally implemented; device interaction and server persistence were not performed in this continuation.

## A. Fix existing defects

### A1. Make partial batch-save recovery durable and unambiguous — P2

- **Evidence:** BatchTransactionModal and app/expenses.tsx represent partial saves and unsaved rows, while ordinary transactions are optimistic/queued through useBudget. Duplicate retry and draft-restoration behavior was not exercised. Source path: `cediwise-mobile-app/app/expenses.tsx`.
- **User benefit:** Prevents missed or duplicated expenses after one row fails or the app closes mid-batch.
- **Approach:** Give each draft a stable client ID, persist unsaved drafts, show row-level success/failure and retry only failed rows with idempotent writes.
- **Complexity:** M.
- **Dependencies:** budgetSync idempotency, batch modal state, transaction IDs and queue UI.
- **Risks:** Reusing IDs incorrectly could overwrite a prior transaction; define uniqueness and idempotency at the server seam.
- **Test strategy:** Partial failure, offline, app restart, duplicate tap/retry, account switch and server conflict tests.
- **Priority:** P2; failure mode requires reproduction.

## B. Refine existing capabilities and workflows

### B1. Separate recurring obligations from actual ledger transactions — P1

- **Evidence:** recurringExpensesStore/useRecurringExpenses and recurringHelpers feed monthly-equivalent obligations into budget math; current route evidence does not establish auto-materialized transactions. Relevant source: `cediwise-mobile-app/app/expenses.tsx`.
- **User benefit:** Users can tell what is scheduled/expected versus what they actually paid.
- **Approach:** Label planned recurring amounts clearly; if product intends transaction generation, create a due-item confirmation/skip workflow with idempotent occurrence IDs and reconciliation.
- **Complexity:** M-L depending on generation.
- **Dependencies:** recurring_expenses, budget_cycles, categories, cash-flow model and queue semantics.
- **Risks:** Automatic generation can double count manually entered or imported expenses.
- **Test strategy:** Monthly/weekly/annual cadence, end dates, due-day shifts, skipped occurrence, manual duplicate and offline replay cases.
- **Priority:** P1 for clarity; generation remains a product decision.
- **Implementation update (2026-11-29):** The recurring screen now labels the total as planned monthly commitments and explains that users log each payment as an expense. Current scope keeps recurring rows plan-only; automatic posting and due-item workflows remain excluded.

## C. Add high-value enhancements

### C1. Add transaction search and shareable/exportable history — P3

- **Evidence:** app/expenses.tsx supported month/bucket filtering and grouped history. `utils/budgetHydrate.ts` already fetches complete history through stable 500-row cursor pages. Source paths: `cediwise-mobile-app/app/expenses.tsx`, `cediwise-mobile-app/utils/budgetHydrate.ts`.
- **User benefit:** Speeds up finding a purchase, reconciling statements and preparing records.
- **Approach:** Add category/date/text filters, pagination and CSV export with explicit time zone/currency/selection scope.
- **Complexity:** M.
- **Dependencies:** Complete pagination, privacy/backup policy, Expo file/share APIs and receipt/attachment policy.
- **Risks:** Exporting sensitive financial data to untrusted apps; require user confirmation and safe temporary-file handling.
- **Test strategy:** Search/filter boundary fixtures, large list scroll, CSV escaping, time-zone and export-redaction tests.
- **Priority:** P3.
- **Implementation update (2026-11-30):** Completed the current source gaps: category selection loads all matching cursor pages at one revision before filtering and includes Uncategorized; CSV export loads the complete matching result, validates account ownership and row uniqueness, and binds rows, metadata and filters to a confirmation snapshot invalidated on owner/filter changes. It confirms record count and scope before sharing, rechecks owner/generation immediately before opening the share sheet, states GHS/UTC, omits internal IDs, and guards formula input. Successful share files remain in cache for up to 24 hours to allow recipient apps to read them; failed shares clean up immediately, and an expiry sweep runs on Expenses mount and before later exports. Expiry across app shutdown is best-effort because cleanup requires the app to run. Offline month choices no longer collapse to the selected month, and cached history is labeled as potentially incomplete. Independent review findings were addressed. Focused tests pass (3 suites / 15 tests). Simulator share-sheet and hosted database integration remain unverified; the local pgTAP suite needs current local migrations and none were applied.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Model large periodic bills as savings pots

- **Evidence:** **Verified:** `RecurringExpenseFrequency` supports weekly, bi-weekly, monthly, quarterly and annually (`cediwise-mobile-app/types/budget.ts:113`); there is no termly (school-fee) cadence or multi-year advance.
- **Downside:** Monthly-equivalent obligations do not help users accumulate lump sums such as rent paid one to two years in advance or termly school fees.
- **Alternative:** A pot with target amount, due date and computed monthly set-aside, plus a termly cadence. Paying the bill draws down the pot instead of appearing as a sudden budget shock.

### D2. Use the shared outbox for batch drafts

- **Alternative:** Implement A1's stable draft IDs and idempotent row retry through the shared outbox proposed in CW-MOB-04 D5 rather than a batch-specific mechanism.

## Requirements to resolve

- Recurring expenses remain plan-only in current scope; users log each payment separately. Revisit due-item generation only if product requirements change.
- Can users edit an imported transaction's date/category without losing import provenance?
- Is uncategorized entry acceptable after categories exist but do not match?
- Are receipts/attachments and cross-cycle custom date-range search/export in scope? Current export supports text/category/bucket/month filtering over the loaded full history.

