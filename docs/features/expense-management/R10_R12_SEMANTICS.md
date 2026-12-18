# R10 and R12 — intended semantics (for owner confirmation)

**Last reviewed:** 2026-12-08
**Status:** Draft. No code has been changed. The owner must confirm each decision before the calculations change.
**Evidence basis:** `docs/features/expense-management/CODEX_HANDOFF.md` (R10, R12 scenario rows); `docs/features/savings-vault/IMPROVEMENTS.md` (“No confirmed calculation defect… depends on the intended meaning of ‘vault’”); `docs/features/FEATURE_INVENTORY.md` (CW-MOB-05, CW-MOB-09).

## R10 — Savings vault: what the balance means

**Current behaviour (source-observed in the vault notes):** The vault accumulates a starting balance plus rollover deposits. Cycle-end rollover adds the unspent amount to the vault.

**Scenario the handoff requires:** Deposits, rollover twice, and a cycle change must leave the balance equal to the sum of deposits. Wording must not suggest money can be withdrawn unless the app can do it.

**Decisions needed from the owner:**

1. **What is the vault?** Options:
   - *A record of set-aside money only* (no withdrawals; wording says “saved”). Lowest risk; matches today's maths.
   - *A goal with withdrawals* (adds withdraw and spend paths). Changes the data model and needs a migration; a product decision.
   - **Recommended:** a record of set-aside money only, with wording that never implies withdrawal.
2. **Should a cycle change ever reduce the balance?** Recommended: no. Deposits only add; corrections go through an explicit edit.

**Acceptance check once confirmed:** balance equals the sum of deposits after two rollovers and a cycle change; copy never says “withdraw” or “spend” for the vault.

## R12 — Recurring items: what “due” and “paid” mean

**Scenario the handoff requires:** An item due today, with the app closed for several cycles, must match the owner's decision. The UI must never imply a plan was paid.

**Current behaviour:** Recurring expenses are planned obligations (CW-MOB-05). The app estimates recurring spend per month and does not record payment unless the user records it. The owner's decision on catch-up for missed cycles is not written down in the repo.

**Decisions needed from the owner:**

1. **Catch-up after the app was closed for several cycles.** Options:
   - *Create one reminder for the current due date only.* Simple; older missed cycles are not shown.
   - *Create one entry per missed cycle, unpaid.* Complete history; can flood the list after a long absence.
   - **Recommended:** one entry for the current due date, plus a single “missed” summary count. No entries are marked paid automatically.
2. **Wording for an unpaid due item.** Recommended: “Due” and “Not recorded as paid”, never “Paid”.

**Acceptance check once confirmed:** after several closed cycles the app shows one due item and a missed count; no item is marked paid without a user action.

## Next step

Owner confirms or changes the recommended options above. Only then do the calculation and copy changes.
