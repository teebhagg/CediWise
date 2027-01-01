# Money projects (learning paths, version 2)

**Date:** 2026-12-30
**Status:** Approved by the owner. The first project is built in local source as of 2026-12-31, not committed or deployed.
**First project:** Save for my rent advance.

## Purpose

Modules teach a topic. A money project helps someone finish one money task with their own numbers. It ends when the task is done, not when the reading is done.

## Decision needed first

CediWise has no savings goals. The savings vault is an approved deposit tracker, and goals were ruled out of its scope (`docs/features/savings-vault/CURRENT_STATE.md`). A rent project needs somewhere to keep a target and record progress.

| Option | How it works | Trade-off |
| --- | --- | --- |
| **1. Budget category (recommended)** | The project adds a "Rent advance" category to the Savings part of the budget. Money put aside is recorded there. | Uses what exists, and the plan shows in the budget. Needs a budget to be set up. |
| 2. Goals in the vault | Add targets and deposits to the vault. | Reopens an approved scope decision and is a larger change. |
| 3. Separate tracker | The project keeps its own amounts, outside the budget. | Simplest, but the same money can be planned twice. |

The rest of this document assumes option 1.

## The user's journey

1. **Your rent.** Monthly rent (filled in from setup if known), months of advance, date due, and amount already saved.
2. **What to know.** One screen: the legal rule and the sum that gives the monthly target. The full lesson is one tap away.
3. **Your plan.** "₵300 a month for 8 months", checked against money left in the budget. If it does not fit, show the shortfall and two choices: move the date, or lower another category. Never say it is affordable when the budget is missing or out of date.
4. **Add it to my budget.** Shows exactly what will change. Nothing is saved until the user confirms.
5. **Check in.** After payday: "You planned ₵300 for rent. Did you put it aside?" Yes, a different amount, or not this month. The answer is recorded once per month. "Not this month" spreads the rest over the months left, without blame.
6. **Done.** When the recorded total reaches the target. The user can also stop at any time and keep the history.

CediWise records what the user says they saved. It does not hold or move money, and the screens say so.

## Rules

- Monthly amount = (rent x months - already saved - recorded) / months left, rounded up to the nearest cedi. The final month asks only for what remains.
- Due date must be at least one month away; otherwise show the full amount left with no monthly plan.
- If the user enters more than six months' advance, show the Rent Act note from the lesson. Do not block them.
- One active project of each type.
- Savings recorded this way count as budget use for the month, so they are not also added to the vault as leftover money. Tests must prove this.

## Parts

| Part | Job |
| --- | --- |
| `utils/moneyProjects/rentAdvance.ts` | Sums and next step only. No storage or screens. |
| `money_projects` table (new migration) | Type, target, amount already saved, due date, linked category, status. Row access limited to the owner. |
| `stores/moneyProjectsStore.ts` | Loads, caches for each account and queues offline changes, like existing stores. |
| `literacy/project/[projectId]` screens | The six steps above. |
| Check-in reminder | A local notification after payday, only for people who allowed reminders. The same question appears in the app for everyone. |

Recorded savings are ordinary budget entries in the linked category, so progress is counted from the budget and never stored twice.

## The three current paths

They stay until their project version is ready, so nothing disappears. The section is renamed "Money projects" when the first project ships.

## When things go wrong

- No budget: the plan still works, and step 4 offers budget setup.
- Offline: changes are saved on the phone and sent later.
- Linked category deleted: say so and offer to add it again. Earlier entries are kept.
- Budget reset: the project is kept and asks to be linked again.

## How we will know it works

- **Tests:** the sums, a missed month, the final month, budget reset, account switching, offline retry, one entry per month, and no double counting with the vault.
- **Device:** iPhone and Android, large text, screen reader, reduced motion.
- **Use:** how many people who start add the plan to their budget, and how many record a second month. Events carry the step name, never amounts.
- **People:** watch 5 or 6 users try it before building a second project. Ask first: "Tell me about the last time you saved for something big. What got in the way?"

## Not in this version

Automatic transfers, sharing with friends, streaks or points, AI-written plans, and more than one project type.

## Before release

A qualified person must check the rent rule. The lesson has no recorded reviewer, and it notes that changes to the law have been discussed.
