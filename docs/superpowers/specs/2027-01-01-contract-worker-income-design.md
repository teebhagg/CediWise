# Contract worker setup and irregular income

**Date:** 2027-01-01
**Status:** Approved by the owner on 2027-01-01, with the four defaults at the end. Steps 1 (sums), 2 (database), 3 (payments and Income screen) and 4 (setup, budget, Home, Savings and AI) are built and tested in local source; nothing is committed or deployed. Setup, payments, corrections and pay changes were also run through the app code against a temporary local server with every migration (2027-01-01).
**Scope:** Mobile app, Supabase database, AI context. Students and website copy are separate, later work.

## Purpose

CediWise asks everyone for a salary and a payday. A contract worker whose pay changes has neither. This design lets them set up a budget without a salary, record each payment as it arrives, and budget only from money they have received.

## What changes for whom

| Person | Setup | Budget |
| --- | --- | --- |
| Salaried | As today | As today |
| Contract, same pay every month | Current form, with a tax question | As today |
| Contract, pay varies | New short form, no salary or payday | New: budget from payments received |

Existing accounts stay salaried. Nothing changes for them unless they edit their setup.

## Setup

**1. How do you earn?** "Salary" or "Contract or freelance". Salary opens the current form.

**2. Is your pay the same every month?** Contract workers only.

**3a. Same pay.** The current form, with "salary" changed to "pay". Question 4 replaces the PAYE/SSNIT checkbox.

**3b. Pay varies.** Three fields:

| Field | Required | Use |
| --- | --- | --- |
| How much money do you have now for living costs? | Yes, can be 0 | Starting money |
| How much do you want to live on each month? | Yes, above 0 | Monthly budget |
| What do you earn in a low month? | No | Warns if the monthly budget is higher |

The second field covers needs, wants and savings together. Asking only for basic costs would leave no room for the other two.

**4. How is tax taken from your pay?**

| Answer | Same pay | Pay varies |
| --- | --- | --- |
| Through payroll | Ask for pay before tax; PAYE/SSNIT estimate on | Record the amount received |
| The client holds some back | Ask for the amount received; estimate off | Record the amount received and, if known, the tax held back |
| Nothing is taken | Ask for the amount received; estimate off | Record the amount received |
| Not sure | Ask for the amount received; estimate off, with a short explanation | Record the amount received |

The remaining setup steps (style, plan, AI suggestions) stay the same. For varying pay they use the monthly budget amount as income, with tax off. This also prevents the zero-income "survival" split.

## How the varying-pay budget works

**Budget month.** It starts on the setup day, so a new user gets a full first month. Days 29 to 31 use 28. The user can change the start day later. Someone switching from a fixed salary keeps their current start day and changes over at the next budget month.

**Sums for each budget month:**

```
available   = carried in + payments received this month
this month  = the smaller of (monthly budget, available)
buffer      = available - this month
used        = all budget entries this month, including money put into savings
left now    = available - used
carried out = the larger of (0, left now)
weeks       = left now / (monthly budget x 12 / 52), never below 0
```

- Starting money is recorded as a payment of type `opening`.
- Unspent money carries into the next month. It is **not** moved to Savings automatically, as happens on a fixed salary, because it has to cover slow months.
- Overspending is not carried forward, matching the current budget policy.
- If no expenses were recorded in a month, what is left is unknown. The app asks "How much do you have left?" and uses the answer as the carried-in amount. Until then it shows the worked-out amount as unconfirmed. The same question is available any time the figure looks wrong.
- "Use more this month" raises the monthly budget for one month only.

**Example.** Monthly budget GHS 1,500, starting money GHS 900.

| | Month 1 | Month 2 |
| --- | --- | --- |
| Carried in | 0 | 400 |
| Received | 900 (starting money) | 3,000 |
| Available | 900 | 3,400 |
| This month | 900 | 1,500 |
| Buffer | 0 | 1,900 |
| Used | 500 | 1,500 |
| Carried out | 400 | 1,900 |

After month 2, GHS 1,900 covers about 5.5 weeks.

**When less than the monthly budget has arrived.** Category limits keep showing the full plan. The money available fills Needs first, and the rest is shared between Wants and Savings in their planned proportions. The screen says "GHS 900 of your GHS 1,500 budget has come in." Warnings about spending use the funded amount, not the plan.

## Recording a payment

"Add payment" appears on Home, Budget and Income for varying pay.

- **Required:** amount received, date.
- **Optional:** who paid, tax held back, note.
- The agreed amount is worked out as received plus tax held back. It is not stored.
- Dates cannot be in the future or before the first varying-pay month.
- Payments can be edited or deleted. Carried amounts are then worked out again.
- After saving: "GHS 3,000 added. You're covered for about 9 weeks."

The Income screen lists payments by month, with total received and total tax held back this year. It reminds users to ask clients for a withholding certificate.

## Screens

| Today | Varying pay |
| --- | --- |
| Payday countdown | Weeks covered |
| Net income | Received this month |
| Salary card on Home | Last payment and "Add payment" |
| Leftover moved to Savings | "GHS 400 carried into this month" |
| Cash-flow card and payday reset | Hidden; weeks covered replaces it |
| Payday reminders | Not sent |

With no payments and no money left, Budget shows "Add your first payment" and keeps the plan visible. Expenses can still be recorded.

## Data

All changes are additive. They go in a new timestamped migration.

**`profiles`**

| Column | Type | Default |
| --- | --- | --- |
| `work_type` | `salaried`, `contract` | `salaried` |
| `income_pattern` | `fixed`, `variable` | `fixed` |
| `tax_treatment` | `payroll`, `client_withholds`, `none`, `not_sure`, or null | null |
| `monthly_budget_target` | numeric, above 0, or null | null |
| `low_month_income` | numeric, 0 or more, or null | null |

`life_stage` is left alone, since someone can be both a student and a contractor.

**`budget_cycles`**

| Column | Type | Default |
| --- | --- | --- |
| `income_mode` | `fixed`, `variable` | `fixed` |
| `income_target` | numeric or null; required when `variable` | null |
| `carried_in_confirmed` | numeric, 0 or more, or null; replaces the worked-out amount when set | null |

Saving the mode on each budget month stops a later switch from changing past months. New months copy it from the profile on the server, so an older app cannot create the wrong kind.

**`income_payments` (new)**

| Column | Rule |
| --- | --- |
| `id` | uuid, made on the phone so retries do not duplicate |
| `user_id` | references `auth.users`, deleted with the account |
| `kind` | `payment` or `opening` |
| `received_on` | date |
| `amount_received` | 0 or more for `opening`, above 0 for `payment` |
| `tax_withheld` | 0 or more, or null if unknown |
| `payer`, `note` | optional text with length limits |
| `created_at`, `updated_at` | timestamps |

Row access is limited to the owner. Index on `(user_id, received_on)`. Changes advance the budget history revision, so cached totals refresh. The separate salary rollover revision is not used.

The monthly budget is never saved as an `income_sources` row, because existing code would count it as money received. Any salary rows are kept when someone switches, but ignored in `variable` months.

## Code

**One source for income.** `utils/cycleIncome.ts` (new, sums only) returns two figures that must not be mixed up:

- `planIncome`: the monthly budget. Used for category planning, debt ratio and recurring-bill checks.
- `cycleIncome`: money available this month, up to the budget. Used for spending progress and warnings.

On a fixed salary, both equal today's `getMonthlyNetIncome`.

| Area | Files | Change |
| --- | --- | --- |
| Setup | `app/vitals/index.tsx`, `components/features/vitals/Steps.tsx`, `types.ts`, `utils.ts` | New questions, validation, draft migration and save path |
| Totals | `hooks/useBudget.ts` | Use `planIncome` and `cycleIncome`; no salary rollover in `variable` months |
| Plan checks | `budgetPlanValidation.ts`, `allocationExceeded.ts`, `budgetRecalc.ts` | `planIncome` |
| Spending checks | `cycleDeficit.ts`, `reallocationEngine.ts`, `insightsData.ts` | `cycleIncome` |
| Budget score | `budgetScore.ts` | Use funded limits and "end of your budget month" instead of payday |
| Debt and bills | `debt-dashboard.tsx`, `recurring-expenses.tsx` | `planIncome` |
| Sync | `stores/incomePaymentsStore.ts` (new) | Own part of the shared offline queue, like money projects. Waits for a pending budget reset |
| Savings vault | `stores/vaultStore.ts` | Skip `variable` months when adding leftover money |
| Home | `useHomeScreenState.ts`, `SalaryDashboardSection.tsx`, `BudgetSnapshotSection.tsx` | Varying-pay view |
| AI | `useAISuggestions.ts`, `aiContextAssembly.ts` | Send the monthly budget; use payments for the month's income |

**Server**

- `advance_due_budget_cycles`: for `variable` months, create the next month but no Savings deposit.
- `insert_budget_rollover_deposit`: refuse `variable` months in a way the app treats as finished, not as something to retry. This protects accounts also open on an older app.
- `read_variable_income_state` (new): returns carried in, received and used for each month, worked out from saved records. The phone keeps the latest result for offline use and adds unsent changes.
- `reset_budget`: also delete `income_payments`. The pay settings are kept, as the saved salary is, so the next budget month still has the right pay type.
- `read_cycle_rollovers`: leave out `variable` months, since nothing moves to Savings.

**For step 5:** release in this order: migration, AI functions (they read `income_mode` and call `read_variable_income_state_for`), app, and the `variable_income_v1` switch for a small group. Rules to keep: save the pay settings on the profile before creating a budget month, because the month copies them; never send `income_mode` from the phone; change a month's budget with an update, not an insert.

## When things go wrong

- **Offline:** payments save on the phone, count straight away and sync later.
- **Same payment sent twice:** the ID makes the second a no-op.
- **Edited on two phones:** the latest edit wins, as with income sources today.
- **Older app on another phone:** it cannot show payments and may show zero income. Prompt for an update. Server rules keep the data correct.
- **Switch to fixed pay:** starts next budget month. Payments are kept. Any buffer is shown once, with the choice to add it to Savings.

## Tax

**Version 1 only records tax.** It does not estimate what a contractor owes. Where the client holds tax back, the app says: "This may not be all the tax you owe. Check with GRA or a tax adviser."

Checked on GRA's [PAYE](https://gra.gov.gh/domestic-tax/tax-types/paye/) and [withholding tax](https://gra.gov.gh/domestic-tax/tax-types/withholding-tax/) pages on 2027-01-01:

| Case | GRA page says |
| --- | --- |
| Resident temporary worker | Taxed like any other employee |
| Casual worker | Payer deducts 5% |
| General services by an individual | 7.5% withheld |
| Works above GHS 2,000 a year | 5% withheld |
| Part-time teaching, invigilating, examining | 10%, final |

Services and works are not on GRA's list of final payments, and GRA describes a credit for non-final withholding.

**Version 2: suggest how much to set aside.** This waits for:

1. A tax professional to review the method, expenses and reliefs.
2. Confirmed instalment dates. The GRA pages checked did not give them.
3. Confirmed self-employed SSNIT rates. The SSNIT page could not be opened.
4. Entries in `docs/audits/FINANCIAL_RULE_SOURCE_LEDGER.md` and matching tests.

## Build order

Each step is checked before the next. Steps 1 to 4 stay behind a new `variable_income_v1` flag, off by default. The flag only controls who can choose varying pay; anyone already using it keeps it.

1. **Sums:** `cycleIncome.ts` and tests.
2. **Database:** migration, access rules, server functions and database tests, on a local database only.
3. **Payments:** sync, Income screen, Add payment.
4. **Budget and setup:** totals, screens, vault, AI and the new setup questions.
5. **Release:** migration first, then the app, then turn the flag on for a small group.

Optional salary is released only together with payment recording.

## Checks

- **Sums:** the example above, no income, several payments in a month, a payment larger than the budget, overspending, a month with no expenses recorded, editing an old payment, month-end dates, weeks covered.
- **Salaried regression:** existing totals, rollover and Savings deposits give identical results.
- **Database:** owner-only access, duplicate retry, no Savings deposit for `variable` months, older-app month creation, reset, account deletion.
- **App:** each setup path, unfinished setup drafts from the current version, switching both ways, offline retry, changing accounts.
- **Phone and server agree** on carried in, received and used for the same records.
- **Device:** iPhone and Android, large text, screen reader.
- **People:** watch five contract workers set up and record a payment. Ask how their last three payments arrived.

Success measures: setup completed, first payment recorded, and a second payment within 45 days. Events never include amounts, payer names or notes.

## Not in version 1

Tax estimates, invoices, expected payments, importing payments from MoMo messages, combining a fixed salary with varying pay, student setup, and new pricing.

Someone with both a salary and contract work can choose varying pay and record each salary payment.

## Owner decisions

Approved on 2027-01-01:

1. Unspent money stays as a buffer instead of moving to Savings.
2. Needs are funded first when money is short.
3. The budget month starts on the setup day, not the 1st.
4. Recording payments follows the same plan access as the rest of Budget.
