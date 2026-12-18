# CW-MOB-08 — Debt tracking improvements

**Last reviewed:** 2026-12-05
**Evidence basis:** [Current state](CURRENT_STATE.md), debt dashboard, useDebts and budget queue. Local unit, TypeScript, migration and database behavior checks were run. No interactive simulator/device workflow was executed.

**Implementation update (2026-11-28):** A1 is implemented as a labelled principal-only estimate. A2 has a locally tested atomic RPC and one-outbox mutation, including backward handling for older queued writes. B1 has dated history, balance/rate snapshots for new events, and a distinct void action for app-recorded events. D1 loan-term capture and add/edit UI are implemented; its migration passes local pgTAP and store mapping tests, and TypeScript passes. The focused mobile suite passes 19 tests. Device, linked-project and production behavior remain unverified. C1 remains deferred as previously directed and is gated on supported comparable loan-cost conventions.

**Source recheck (2026-12-05):** The current implementation still labels estimates principal-only. The repayment RPC and SQL test show atomic linked writes, ownership validation, rollback on injected event-write failure, and idempotent replay. Those tests were not rerun during this review; device, linked-project and production behavior remain unverified.

## A. Fix existing defects

### A1. Make payoff estimate account for interest or label it principal-only — P1

- **Evidence:** Verified hooks/useDebts.ts estimates months using ceiling(remainingAmount / monthlyPayment) and ignores stored interestRate; aggregate estimate also divides principal by total payment. Source path: `cediwise-mobile-app/hooks/useDebts.ts`.
- **User benefit:** Prevents users interpreting a principal-only approximation as an interest-aware payoff date.
- **Approach:** Confirm APR/period/compounding conventions; implement amortization with payment timing and disclose assumptions, or clearly rename current output as principal-only.
- **Complexity:** M.
- **Dependencies:** Debt model, UI copy and Ghanaian lender conventions.
- **Risks:** Incomplete APR/fees data can create false precision; reject impossible payments below accrued interest or show no payoff date.
- **Test strategy:** Zero-rate, positive-rate, payment below interest, lump sum, final partial payment, date boundaries and numeric rounding fixtures.
- **Priority:** P1.

### A2. Reconcile debt balance and linked budget expense atomically — P1

- **Evidence:** app/debt-dashboard.tsx records the debt payment, then separately creates a budget transaction; no cross-domain rollback/atomic server operation is visible. Source path: `cediwise-mobile-app/hooks/useDebts.ts`.
- **User benefit:** Prevents balance and budget history disagreeing after network loss or queue failure.
- **Approach:** Introduce one idempotent repayment record as the source of truth and derive/update balance plus linked budget entry from that event; expose partial failure recovery if atomicity is unavailable.
- **Complexity:** L.
- **Dependencies:** debts schema, budget_transactions.debt_id, queue ownership, RLS and migrations.
- **Risks:** Migration must reconcile existing payments/expenses and avoid duplicate ledger entries.
- **Test strategy:** Inject failure between writes, retry same payment ID, cross-device refresh, undo/delete and RLS ownership integration cases.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Show debt history and payoff assumptions alongside totals — P2

- **Evidence:** Dashboard supports add/edit/delete/record payment and aggregate estimates; current state does not establish a complete payment timeline or explain the estimate's assumptions. Relevant source: `cediwise-mobile-app/hooks/useDebts.ts`.
- **User benefit:** Makes it easier to audit balance changes and trust the remaining amount.
- **Approach:** Add dated payment ledger, original balance and rate assumptions; make correction/void distinct from delete.
- **Complexity:** M.
- **Dependencies:** Repayment event model and budget transaction linkage.
- **Risks:** Duplicated balance sources can drift if history is not canonical.
- **Test strategy:** Replay all payment events to reproduce balance; test edits, reversals, debt closure and cross-device reconciliation.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Compare debt payoff strategies with user-controlled extra payments — P2

- **Evidence:** FRD design source proposes a debt interest optimizer, but approval/currentness is not verified; current route offers simple estimate and optional AI chat. Relevant source: `cediwise-mobile-app/hooks/useDebts.ts`.
- **User benefit:** Helps users understand time/interest tradeoffs before changing actual budget allocations.
- **Approach:** Provide snowball/avalanche/target-debt what-if scenarios, never apply changes automatically, and use verified interest conventions.
- **Complexity:** L.
- **Dependencies:** Reliable rates/minimum payments, budget scenario engine and confirmed product scope.
- **Risks:** Could be interpreted as financial advice; label assumptions and avoid ranking when required rate data is missing.
- **Test strategy:** Compare against independently calculated amortization fixtures and verify unchanged active budgets unless user confirms.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** D1 data capture was approved and implemented in source on 2026-11-28; local migration and store mapping validation pass. Interactive UI/device validation remains open. D2 was implemented with A2. C1 calculations remain deferred and gated. The 2026-11-25 source review was a limited spot-check, not lender-convention validation.

### D1. Support local loan structures, not only APR amortization

- **Evidence:** **Verified:** `hooks/useDebts.ts` stores `interestRate` but payoff uses principal ÷ payment.
- **Downside of A1/C1 as written:** Applying one rate convention to all loans could produce false payoff dates or strategy rankings.
- **Approved approach:** Capture `unspecified`, `reducing_balance`, `flat_rate`, or `fixed_total` plus the quoted rate period, original quoted total, term, installment frequency/amount, next due date, and prepayment treatment when known. Legacy records remain unspecified; D1 does not infer rate conventions or change principal-only estimates. Unknown or prohibited prepayment treatment excludes a debt from future interest-based rankings. C1 must define and independently validate calculation rules before producing comparisons.

### D2. Implement A2 as one server RPC and one outbox mutation

- **Alternative:** A single `record_debt_payment(client_id, …)` RPC that writes the repayment event, updates the balance and inserts the linked budget transaction in one database transaction, enqueued once through the shared outbox (CW-MOB-04 D5).

## Requirements to resolve

- Is debt a balance tracker or an interest-aware planner?
- Are rates APR, nominal annual, or periodic, and how does the lender compound?
- Should debt payments automatically create budget transactions?
- Which payoff strategy and advice disclaimer are acceptable?

