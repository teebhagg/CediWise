# Debt Linked to Expenses (Option C) – Design Spec & Implementation Plan

**Date:** 2026-03-10  
**Status:** Approved for implementation  
**Scope:** CediWise mobile app – debt domain redesign

---

## 1. Executive Summary

Redesign the debt system so that:

- **Debt is linked to actual expenses**, not budget allocation. No automatic debt creation when planned limits exceed income.
- **Expense-based deficit flow (Option C):** When logged expenses exceed income for a cycle, the user is prompted once: “How did you cover this?” If they confirm “I financed it,” a debt is created and linked to that overrun.
- **Debt payments create BudgetTransactions** so they appear in the expense ledger and category totals.
- **Manual “Add Debt”** remains for existing obligations (loans, credit cards) that users want to track.

---

## 2. Current State (Audit Summary)

| Aspect | Current behavior | Issue |
|--------|------------------|-------|
| **Debt creation** | Auto-created when category limits exceed income (`onConfirmAllocationExceeded` → `insertDebt`) | Debt created from *planning*, not actual spending. Financially misleading. |
| **Debt ↔ expenses** | No link. `recordPayment` updates `debts` table only; no `BudgetTransaction` created | Debt payments invisible in budget; two parallel ledgers. |
| **Debt model** | `Debt` with `categoryId?` (unused), `remainingAmount`, `monthlyPayment`, etc. | Model is fine; `categoryId` never populated; no `sourceCycleId` or `linkedTransactionIds`. |
| **Trigger** | Allocation change (add/update category limit) | Wrong trigger. Should be *expense* overrun. |

---

## 3. Design Decisions

### 3.1 Remove allocation-based debt creation

- **Delete** the logic in `useBudgetScreenState.onConfirmAllocationExceeded` that calls `insertDebt` when `allocationExceededResult.debtAmount > 0`.
- **Keep** the allocation-exceeded modal for *warnings* (bucket over, income over). The warning copy can still say “Budget exceeds income” but **do not** auto-create debt.
- **Optional:** Change copy to “If you spend this much, you’ll overspend. Track any actual overspend in Debt when it happens.”

### 3.2 New deficit flow (expense-triggered)

| Step | Description |
|------|-------------|
| **Trigger** | User views cycle summary (or cycle ends) and `totalSpent > monthlyNetIncome` for that cycle. |
| **Detection** | `totalSpent = sum(transactions.amount)` for cycle; compare to `monthlyNetIncome`. |
| **Prompt** | Single prompt per cycle: “You overspent by ₵X this cycle. How did you cover it?” |
| **Options** | (1) **Financed** → create Debt, link to cycle; (2) **Covered by savings** → dismiss, no debt; (3) **Dismiss** → no action. |
| **Once per cycle** | Don’t re-prompt if user already resolved (e.g. created debt or dismissed). Need `cycle_deficit_resolutions` or equivalent. |

### 3.3 Debt ↔ expense linkage

| Link | Direction | Implementation |
|------|-----------|----------------|
| **Debt ← cycle (source)** | When created from deficit, store `sourceCycleId` on Debt | New optional field on Debt. |
| **Debt ← contributing transactions** | Optional: which transactions “caused” the overrun | Can derive from cycle + category overruns; or store `sourceTransactionIds[]` if we want itemized link. Phase 1: cycle link only. |
| **Debt payment → BudgetTransaction** | When user records a debt payment, create a `BudgetTransaction` | `bucket: "savings"` (or dedicated “Debt Payments” bucket), `categoryId` = Debt Payments category, `amount`, `debtId` (new optional field). |

### 3.4 BudgetTransaction extension

- Add optional `debtId?: string | null` to `BudgetTransaction`. When set, the transaction represents a debt payment.
- Ensure there is a “Debt Payments” (or similar) category in savings (or a system category). Budget transactions for debt payments use this category.

### 3.5 Debt model extension

- Add optional `sourceCycleId?: string | null` – cycle where the overspend occurred (when created from deficit flow).
- Keep existing fields; `categoryId` can be used to associate Debt with “Debt Payments” category for reporting.

---

## 4. Domain Model Changes

### 4.1 Debt (extended)

```ts
// Add to existing Debt type
sourceCycleId?: string | null;  // Cycle where overspend occurred (deficit → debt flow)
```

### 4.2 BudgetTransaction (extended)

```ts
// Add to existing BudgetTransaction type
debtId?: string | null;  // When set, this transaction is a debt payment
```

### 4.3 Cycle deficit resolution (new)

Used to remember that we’ve already prompted for a cycle and the user’s choice.

```ts
type CycleDeficitResolution = {
  id: string;
  userId: string;
  cycleId: string;
  resolvedAt: string;  // ISO
  choice: "financed" | "covered_by_savings" | "dismissed";
  debtId?: string | null;  // If financed, the created debt id
};
```

**Storage:** Can be local-only (AsyncStorage) or a new Supabase table `cycle_deficit_resolutions`. For Phase 1, local-only is acceptable to reduce migration scope.

---

## 5. Data Flow

### 5.1 Deficit detection

```
cycleTransactions (filter by cycleId)
  → totalSpent = sum(amount)
  → monthlyNetIncome from incomeSources
  → if totalSpent > monthlyNetIncome → deficitAmount = totalSpent - monthlyNetIncome
  → check if cycleId has resolution → if not, show deficit prompt
```

### 5.2 Deficit → Debt (user chooses “Financed”)

```
1. Create Debt: { ..., sourceCycleId: cycleId }
2. Create CycleDeficitResolution: { cycleId, choice: "financed", debtId }
3. Persist both (enqueue mutations for Debt; store resolution locally or remote)
```

### 5.3 Debt payment → BudgetTransaction

```
1. User taps “Record Payment” on Debt, enters amount
2. recordPayment(debtId, amount):
   a. Update Debt: remainingAmount -= amount, isActive = remainingAmount > 0
   b. Create BudgetTransaction: { ..., amount, categoryId: debtPaymentsCategoryId, debtId }
   c. Enqueue insert_transaction mutation
   d. Enqueue record_debt_payment mutation (or update_debt)
```

---

## 6. UX Flows

### 6.1 Where to show deficit prompt

- **Option A:** On Budget screen when viewing a past/closed cycle that has overspend and no resolution.
- **Option B:** On cycle rollover / “Start new cycle” when the previous cycle had overspend.
- **Option C:** Dedicated “Cycle summary” or “Review cycle” surface.

**Recommendation:** Option B – show during rollover flow. When user taps “Start new cycle,” if previous cycle has `totalSpent > income` and no resolution, show a step: “You overspent by ₵X last cycle. How did you cover it?” before completing rollover.

### 6.2 Deficit prompt UI

- Title: “Overspend last cycle”
- Message: “You spent ₵X more than your income. How did you cover it?”
- Buttons: [Financed – add to Debt] [Covered by savings] [Dismiss]
- If “Financed”: open Add Debt modal pre-filled with name “Cycle overrun – {cycle dates}”, amount = deficitAmount. User can edit before saving. On save, create Debt with `sourceCycleId`.

### 6.3 Debt payment flow (existing + new)

- Keep “Record Payment” on Debt Dashboard.
- When recording payment:
  - Reduce `remainingAmount`.
  - **New:** Create `BudgetTransaction` with `debtId`, category = Debt Payments, amount = payment. This makes the payment visible in expenses and category totals.

---

## 7. Implementation Plan (Phased)

### Phase 1: Remove allocation-based debt & add deficit resolution

| # | Task | Files / Area |
|---|------|--------------|
| 1.1 | Remove `insertDebt` call from `onConfirmAllocationExceeded` | `useBudgetScreenState.ts` |
| 1.2 | Update `AllocationExceededModal` copy to remove “debt will be added” if desired | `AllocationExceededModal.tsx` |
| 1.3 | Add `CycleDeficitResolution` type and local storage (e.g. `@cediwise_deficit_resolutions`) | New util or extend existing |
| 1.4 | Add `computeCycleDeficit(cycleId, transactions, monthlyNetIncome)` helper | New util e.g. `utils/cycleDeficit.ts` |
| 1.5 | Integrate deficit check into rollover flow: before creating new cycle, if previous cycle has deficit and no resolution, show deficit prompt | `useBudgetScreenState` rollover handlers |

**Deliverable:** Allocation no longer creates debt. Deficit prompt appears at rollover when applicable.

---

### Phase 2: Deficit → Debt creation with source link

| # | Task | Files / Area |
|---|------|--------------|
| 2.1 | Add `sourceCycleId?: string | null` to Debt type and Supabase `debts` table (migration) | `types/budget.ts`, migration |
| 2.2 | Update `AddDebtModal` / `insertDebt` to accept `sourceCycleId` | `AddDebtModal`, `useDebts`, `budgetSync` |
| 2.3 | Deficit prompt “Financed” path: open Add Debt with pre-filled name/amount, pass `sourceCycleId` on save | Rollover flow, Add Debt flow |
| 2.4 | Debt Dashboard: show “Source: Cycle {dates}” when `sourceCycleId` is set | `debt-dashboard.tsx`, `DebtItem` |

**Deliverable:** Debts created from deficit flow are linked to the source cycle. User can see provenance.

---

### Phase 3: Debt payments as BudgetTransactions

| # | Task | Files / Area |
|---|------|--------------|
| 3.1 | Add `debtId?: string | null` to `BudgetTransaction` type and Supabase `budget_transactions` table (migration) | `types/budget.ts`, migration |
| 3.2 | Ensure “Debt Payments” category exists (create if missing in default categories or template) | Seed / migration / category setup |
| 3.3 | In `useDebts.recordPayment`: after updating Debt, create `BudgetTransaction` with `debtId`, `categoryId` = Debt Payments, `amount`, `occurredAt` = now | `useDebts.ts` |
| 3.4 | Enqueue `insert_transaction` mutation for the new transaction; ensure sync order (transaction before or with debt update) | `useDebts`, `budgetSync` |
| 3.5 | Expense list / reports: optionally indicate “Debt payment” when `debtId` is set | `BudgetExpensesCard`, `RecentExpensesSection` |

**Deliverable:** Recording a debt payment creates a corresponding expense. Budget and debt ledgers are aligned.

---

### Phase 4: Polish & edge cases

| # | Task | Files / Area |
|---|------|--------------|
| 4.1 | Handle offline: ensure deficit resolution and debt creation work with mutation queue | Already supported if using existing queue |
| 4.2 | “Covered by savings” and “Dismiss”: persist resolution so we don’t re-prompt | Deficit resolution storage |
| 4.3 | If user has multiple cycles with unresolved deficit, prompt for most recent first | Rollover flow |
| 4.4 | Debt Dashboard: link to source cycle when `sourceCycleId` exists (navigate to cycle view if applicable) | `debt-dashboard.tsx` |

**Deliverable:** Robust deficit flow, no duplicate prompts, clear navigation.

---

## 8. Migration & Rollback

- **Existing debts:** Unchanged. No `sourceCycleId`; they remain manual. No migration of existing rows required if `sourceCycleId` is nullable.
- **Existing transactions:** No `debtId`; they remain regular expenses. Backfill not needed.
- **Rollback:** Revert code; DB changes are additive (nullable columns). Re-adding allocation-based debt creation would require code restore only.

---

## 9. Testing Checklist

- [ ] Allocating over income does **not** create a debt.
- [ ] Overspending a cycle (total expenses > income) triggers deficit prompt at rollover.
- [ ] Deficit prompt appears once per cycle; after “Financed” or “Dismiss,” it does not reappear.
- [ ] Debt created from deficit has `sourceCycleId`; displays correctly on Debt Dashboard.
- [ ] Recording a debt payment creates a `BudgetTransaction` with `debtId`; payment appears in expense list.
- [ ] Debt payment transaction uses Debt Payments category and correct bucket.
- [ ] Offline: deficit resolution and debt + transaction creation queue correctly and sync when online.

---

## 10. Out of Scope (Future)

- Itemized link from Debt to specific transactions that caused overrun (`sourceTransactionIds`).
- Interest accrual or amortization schedules.
- Bank/card integration (manual tracking only).

---

## Appendix A: File Touch Map

| File | Phase | Change |
|------|-------|--------|
| `useBudgetScreenState.ts` | 1 | Remove insertDebt from allocation exceeded; add deficit check to rollover |
| `AllocationExceededModal.tsx` | 1 | Optional copy update |
| `utils/cycleDeficit.ts` (new) | 1 | `computeCycleDeficit`, resolution helpers |
| `types/budget.ts` | 2, 3 | Add `sourceCycleId` to Debt, `debtId` to BudgetTransaction |
| `supabase/migrations/` | 2, 3 | Add nullable columns |
| `useDebts.ts` | 2, 3 | Accept sourceCycleId; create transaction on recordPayment |
| `AddDebtModal.tsx` | 2 | Accept initial values, sourceCycleId |
| `debt-dashboard.tsx` | 2, 4 | Show source cycle, link |
| `budgetSync.ts` | 2, 3 | Handle new payload fields |
| `BudgetExpensesCard.tsx` | 3 | Optionally show “Debt payment” badge |
| `BudgetTransactionModal` | 3 | Optional: allow tagging transaction as debt payment (or keep recordPayment as single entry point) |

---

## Appendix B: Deficit Resolution Storage (Local)

```ts
// AsyncStorage key: @cediwise_deficit_resolutions:{userId}
// Value: JSON array of { cycleId, resolvedAt, choice, debtId? }
```

For Phase 1, this is sufficient. If multi-device sync is needed, add `cycle_deficit_resolutions` table later.
