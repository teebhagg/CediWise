# Feature CW-MOB-08 — Debt tracking and payoff estimates

**Last reviewed:** 2026-12-07
**Status:** Source implements principal-only estimates, typed loan-term capture, add/edit flows, repayment history, and voiding. Repayment-ledger and loan-term migrations pass local pgTAP (22 and 18 assertions); focused mobile tests pass (19 tests), and mobile TypeScript passes. The loan-term migration was applied to the local database and backfilled four local rows. A Release simulator build from current source launches and renders the debt dashboard. Its request to the configured Supabase host fails DNS resolution (-1003), so only cached data is visible; interactive form/payment behavior, accessibility, linked-project deployment, and production behavior remain unverified.

## 1. Purpose and problem solved

**Verified:** Tracks outstanding loans, monthly payment amounts, rates, repayment progress, and debt-linked budget activity.

## 2. Target user and expected outcome

**Inferred:** Users with formal or informal debts need a consolidated remaining-balance view and a rough repayment horizon.

## 3. Current capabilities and journey

Debt Dashboard lists active debts and totals, supports add/edit/delete, records payment history, and voids app-recorded payments. Add/edit records loan type, quoted rate period, optional quoted total and term, repayment frequency and per-installment amount, next due date, and prepayment treatment. New non-monthly schedules do not receive monthly-only payoff or aggregate income-ratio estimates. New repayments enter one shared-outbox mutation and call `record_debt_payment`, which atomically records the repayment event, changes the debt balance, and creates the linked Needs transaction. Void uses a separate idempotent RPC and retains a voided history row while zeroing the linked budget expense. The AI debt action uses the same repayment path. Budget deficit flows can link debt to cycle/expense records in code.

## 4. Screens, components, hooks, state, services, and persistence

- Screens: `cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/debt-dashboard.tsx`, `app/debt/ai-chat.tsx`.
- Logic/state: `hooks/useDebts.ts`, `stores/debtStore.ts`, `hooks/useBudget.ts`, `utils/budgetSync.ts`, AI debt projection/context helpers.
- Persistence: `debts`, `debt_payments`, `budget_transactions.debt_id`, user-keyed AsyncStorage debt/payment caches, shared budget mutation queue.

## 5. Rules, validation, calculations, and edge cases

**Verified:** Repayment amount must be finite, greater than zero, and no more than the remaining balance in the UI and RPC. Payment reduces remaining balance and deactivates fully paid debt. New payment events retain before/after balances and the rate value entered at that time. Historical rate units/conventions are not inferred. New rate values are stored in percentage points (`12` means 12%) with a separate optional quote period; this does not imply APR or compounding. `calculatePayoffDate()` and aggregate payoff months use principal divided by monthly payment, ignore interest/fees, and are labelled “principal only.” Non-monthly schedules do not receive monthly-based estimates. The calendar estimate clamps month-end dates.

## 6. Loading, empty, success, error, and offline states

Dashboard includes loading/error cards, refresh, payment validation errors, success/error toasts, and debt-empty guidance. Repayments and voids update local debt/budget state optimistically and remain visible with pending/error status while queued. Cached debt/payment history is shown before remote fetch; payment-history load errors are surfaced separately. The shared queue persists mutations by account. Local retry and restart behavior is covered by tests, but actual device/network interruption flows remain unverified.

## 7. Dependencies and integrations

Depends on Budget and transaction categories, shared mutation queue, Supabase `debts`/RLS and `debt_payments`, local caches, optional AI chat/projection, and a valid budget cycle for linked debt-payment categorization.

## 8. Limitations and confusing flows

The estimate is principal-only and does not forecast interest or fees. Legacy payment rows are reconstructed from existing `budget_transactions.debt_id`; their historical before/after balances and rate snapshots are unknown. App-recorded events can be voided, but legacy entries cannot be voided because their debt-balance effect cannot be proven. Deleting a debt with payment history is blocked. C1 strategy comparisons remain unimplemented until cost conventions are confirmed.

## 9. Confirmed defects and unverified failure modes

- **Section 6 rank 6 source recheck (2026-12-05):** `calculatePrincipalOnlyPayoffDate()` and `useDebts` still provide principal-only date/month estimates and do not apply the captured rate; labels identify the estimate as principal-only. The `record_debt_payment` RPC uses `auth.uid()`, validates debt/cycle/category ownership, locks and updates the debt, and writes the linked budget transaction and payment event in one transaction. Its SQL test covers injected event-insert failure rollback and identical-client-ID replay. This confirms the previous “non-atomic cross-write” inventory finding is stale for the current source. Historical local test results are recorded below; tests and device behavior were not rerun in this review because Expo remains stopped at the owner's request.

- **Resolved in source:** principal-only estimates are labelled, and entered rate values are no longer displayed as APR.
- **Resolved in source/local DB:** new payment/void writes are atomic with the linked budget row and idempotent by client ID; local pgTAP covers rollback, duplicate calls, ownership, voiding, and legacy migration.
- **Verified locally:** the loan-term migration applies and backfills four existing local rows as unspecified monthly schedules; its 18 pgTAP assertions pass. Focused store tests cover monthly compatibility and non-monthly schedule mapping.
- **Needs Validation:** the simulator's configured Supabase host fails DNS resolution, so live debt reads/sync are unverified. Verify add/edit and repayment flows on a built app/device with a reachable, approved test backend, including accessibility and multi-device refresh/retry. Linked-project migration and production behavior remain separate operator/release gates.

## 10. Performance, accessibility, security, and testability

Debt data is cached in AsyncStorage and written through the shared budget queue. No app-level at-rest encryption is visible. Dynamic card actions and modal focus require screen-reader testing. Focused unit, TypeScript, and local pgTAP checks pass; simulator/device accessibility and end-to-end repayment/reconciliation remain unverified. Interest-aware fixtures are deferred because payoff estimates intentionally remain principal-only.

## 11. Missing capabilities and requirements to confirm

Confirm whether the target is a balance tracker or a payoff optimizer, whether interest is monthly/annual and compounding, whether users record fees/extra payments, and how payment rows should reconcile with bank statements and budget expenses.

## 12. Proposed improvements

- **Quick wins:** Label current payoff result as principal-only estimate or show the assumptions.
- **Medium effort:** Add APR-aware amortization, interest/fee inputs, and payment-to-expense reconciliation tests.
- **Substantial:** Build debt payoff strategies and extra-payment comparisons with a versioned financial model and user-confirmed ledger links.

## Source map

`cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/debt-dashboard.tsx`; `components/AddDebtModal.tsx`; `app/debt/ai-chat.tsx`; `app/budget/ai-chat.tsx`; `hooks/useDebts.ts`; `stores/debtStore.ts`; `hooks/useBudget.ts`; `utils/budgetSync.ts`; `utils/debtPayoff.ts`; `types/budget.ts`; `supabase/migrations/20261128180000_debt_payment_ledger.sql`; `supabase/migrations/20261128190000_debt_loan_terms.sql`; `supabase/tests/debt_payment_ledger.test.sql`; `docs/superpowers/specs/2026-11-28-debt-loan-model-design.md`; `docs/superpowers/specs/2026-04-01-cediwise-frd-v2-2-design.md` (proposal, acceptance status unverified).

## Section 6 rank 6 follow-up (2026-12-07)

- Fixed sync wiring for atomic record/void RPCs, account-switch fencing, terminal cache settlement, same-debt queue ordering, exact pesewa validation, duplicate submit prevention, and snapshot/queue race checks. Linked debt expense projections now roll back on terminal refusal and pending debt changes invalidate cycle aggregates.
- Five focused mobile Jest suites passed (89 tests); `npx tsc --noEmit` passed. Regression cases cover queued-payment replay after a refusal, authoritative duplicate-void preservation, and not overwriting a background refresh with a stale optimistic payment. The local rollback-wrapped debt payment pgTAP file passed all 22 assertions and ended with `ROLLBACK`.
- The iPhone 17 Pro simulator is booted, and the development env file points to local Supabase; Metro at 127.0.0.1:8081 is not listening, so the simulator's active bundle target remains unconfirmed. Device payment/retry/void E2E is therefore unverified. No hosted write, migration, or deployment occurred. Rank 6 remains Partial pending an end-to-end journey against the confirmed local backend.
