# Build plan: "Save for my rent advance"

**Date:** 2026-12-31. **Design:** `docs/superpowers/specs/2026-12-30-money-projects-design.md` (approved, budget category option).
Local work only. Nothing is committed, pushed or deployed without the owner's go-ahead.

1. **Sums** (`utils/moneyProjects/rentAdvance.ts`): target, monthly amount, budget fit, progress from budget entries, reminder dates. Tests first cases: normal month, partial month, missed month, final month, due soon, no budget, no double count with the vault.
2. **Table** (`supabase/migrations/20261231090000_money_projects.sql`) and database test: owner-only access, one active project of each type.
3. **Store** (`stores/moneyProjectsStore.ts`): cached for each account, saved through the shared offline outbox, cleared on account deletion.
4. **Screens** (`literacy/project/rent-advance.tsx`): setup steps, then the project home with check-in and finish.
5. **Entry points:** Learn tile, project card on the list.
6. **Reminder:** local, one evening after payday, only with reminders on. No amounts in the message.
7. **Checks:** full tests, types, lint, simulator at normal and large text, feature docs.

## What the code changed about the design

- Budget categories get a new ID every budget month, so the project finds its category by name ("Rent advance", Savings), not by ID.
- The phone only holds recent entries, so older ones are read from the server and joined with unsynced local ones by entry ID.
- Entries keep the note "Rent advance", so they still count if the category is deleted.
