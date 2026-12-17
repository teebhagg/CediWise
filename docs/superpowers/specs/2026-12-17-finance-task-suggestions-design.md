# Budget and debt task suggestions (design)

Status: scope approved 2026-12-17 (screens A). Not committed.

## Goal
Same pattern as the SME suggestions: one task card per screen, grounded in the user's own data, that performs an existing action after a tap.

## Screens
Budget overview (`app/(tabs)/budget.tsx`), budget insights (`app/budget/insights.tsx`), cash flow (`app/budget/cash-flow.tsx`), debt dashboard (`app/debt-dashboard.tsx`), home (`app/(tabs)/index.tsx`). Each shows at most one card.

## Rules (pure, on device, no AI)
Ranked by priority, highest first. Each suggestion has a stable id used for dismissal.

1. **Payment due (priority 3).** An active debt whose `nextPaymentDate` is within 0–3 days. Amount: `scheduledPaymentAmount`, else `monthlyPayment`. Action: "Record ₵X Payment for {debt}".
2. **Category over limit (priority 3).** An active category with a limit above 0 and spend above the limit. Projected new limit: the current spend, rounded up to ₵10, plus ₵10, at least the current limit plus ₵10. Action: "Raise {name} Limit".
3. **Category near limit (priority 2).** Spend at least 80% of the limit, more than 3 days left in the cycle. Same projected limit rule.
4. **Extra debt payment (priority 1).** The active debt with the highest interest rate. Extra amount: 10% of its monthly payment, rounded down to ₵10, at least ₵10, not more than the remaining balance. Action: "Pay ₵X Extra on {debt}".

Dismiss: hides that id for 30 days (device storage).

## Actions and safety
- Limit changes call the existing `updateCategoryLimit`.
- Debt payments call the existing `recordPayment` with the same details the budget chat uses (cycle, "Debt Payments" category, time, interest rate). A confirmation dialog states the amount and debt name before anything is written. Nothing is saved without that confirmation.

## Units
- `utils/financeSuggestions.ts`: pure `buildFinanceSuggestions(input)`.
- `utils/financeSuggestionDismissals.ts`: storage with its own key.
- `components/common/SuggestionCard.tsx`: generic card (question, action, dismiss, spring press). The SME card uses it.
- `hooks/useFinanceSuggestion.ts`: gathers budget and debt data, returns the top suggestion, dismiss, and apply.
- `components/features/finance/FinanceTaskSuggestion.tsx`: the screen-level component.

## Testing
Jest table tests for each rule and its boundaries: the 80% threshold, the 3-day cutoffs, the ₵10 rounding, the highest-interest choice, ranking, and dismissal. Simulator check of each screen.

## Out of scope
AI-written suggestions, automatic application, income rules, cross-device dismissal sync.
