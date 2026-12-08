# Docker-local mobile history boundary fixtures

- **Checked:** 2026-11-26, 06:37 UTC (Africa/Accra)
- **Target:** Docker container `supabase_db_CediWise`, database `postgres`; local-schema marker `99999999999999` present.
- **Fixture owner:** `reports-admin@example.com` (synthetic local QA account; zero financial rows before seeding).
- **Fixture script:** [`supabase/tests/fixtures/mobile_history_boundaries.sql`](../../../supabase/tests/fixtures/mobile_history_boundaries.sql)
- **Safety:** Script requires the local schema marker and the expected test owner. Inserts use deterministic IDs and `ON CONFLICT DO NOTHING`; no existing rows are updated or deleted.

## Seed verification

The first run inserted 1,500 `budget_transactions` and 1,500 `sme_transactions`. A second run inserted zero rows in both tables. The retained `cediwise-dev` dataset remained at 1,052 Budget and 720 SME transactions.

| Table | Boundary set | Rows | Expected 500-row pages | SQL result |
|---|---:|---:|---|---|
| Budget | 499 | 499 | 499 | Page 1: 499 |
| Budget | 500 | 500 | 500 | Page 1: 500 |
| Budget | 501 | 501 | 500 + 1 | Page 1: 500; page 2: 1 |
| SME | 499 | 499 | 499 | Page 1: 499 |
| SME | 500 | 500 | 500 | Page 1: 500 |
| SME | 501 | 501 | 500 + 1 | Page 1: 500; page 2: 1 |

All fixture rows intentionally share a timestamp/date, so this exercises the app's stable date-plus-ID order at page boundaries. SQL confirmed the same `occurred_at` / `transaction_date` and ID ordering used by [`utils/budgetHydrate.ts`](../../../cediwise-mobile-app/utils/budgetHydrate.ts), [`utils/smeSync.ts`](../../../cediwise-mobile-app/utils/smeSync.ts), and [`utils/cursorPagination.ts`](../../../cediwise-mobile-app/utils/cursorPagination.ts). Totals for the fixture owner are 1,500 Budget rows / GHS 1,500.00 and 1,500 SME rows / GHS 15,000.00.

## Effective RLS verification

Queries ran as PostgreSQL's `authenticated` role with local JWT subject claims:

| Authenticated owner | Budget rows visible | SME rows visible |
|---|---:|---:|
| `cediwise-dev` | 1,052 | 720 |
| `reports-admin` | 1,500 | 1,500 |

With `reports-admin` claims, attempts to update and delete `cediwise-dev`'s rows returned `UPDATE 0`, `UPDATE 0`, `DELETE 0`, `DELETE 0`; the verification transaction was rolled back. This confirms reciprocal row visibility and cross-owner mutation isolation for the two populated owners at the database layer.

## Limits

- This is Docker-local SQL evidence. It does not establish hosted or production state.
- No app account switch, displayed total, history scroll, or pagination interaction was visible during this check. Those UI checks remain pending and require Computer Use.
- Announcements, guide state, push permissions, update policy variants, and test dispatch destinations are not part of this financial history fixture.
