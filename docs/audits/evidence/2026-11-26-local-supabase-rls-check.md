# Docker Supabase data and RLS check

- **Date:** 2026-11-26, 04:04 UTC (Africa/Accra)
- **Target:** Docker container `supabase_db_CediWise`; local PostgreSQL only. No hosted project was queried or modified.
- **Container:** Healthy; observed running for 42 hours at the time of the check.
- **Rows:** `budget_transactions` 1,052 total, including 1,050 `QA-LOAD-20261124` fixtures plus 2 retained rows; `sme_transactions` 720 `QA-LOAD-20261124` fixtures; active `tax_config` rows 1 (`ghana`, 2026, monthly).
- **Owners:** Two local Auth users exist. The fixture account `cediwise-dev` owns the current 1,052 budget rows and 720 SME rows; the second local account currently owns no rows in either table.

## Effective RLS checks

Both financial tables have RLS enabled and an `ALL` policy scoped to `user_id = auth.uid()` (`budget_transactions_self` and `sme_transactions_self`). The database grants `anon` table privileges, so the effective RLS result was checked rather than inferred from grants alone.

| Table | `cediwise-dev` visible rows | Second local user visible rows | `anon` visible rows | Second-user update/delete for owner rows |
|---|---:|---:|---:|---|
| `budget_transactions` | 1,052 | 0 | 0 | `UPDATE 0`, `DELETE 0` |
| `sme_transactions` | 720 | 0 | Not rerun for SME | `UPDATE 0`, `DELETE 0` |

The read tests ran as PostgreSQL's `authenticated`/`anon` roles with local JWT subject claims. Cross-owner update and delete statements ran inside a transaction that was rolled back. The second account has no fixture rows, so reciprocal isolation between two populated owners is still unverified. No row content was changed.

## Migration-status tool limitation

The Docker database's `supabase_migrations.schema_migrations` table reports applied migrations through `20261125130000` (`add_notification_preferences`) plus the local `99999999999999` schema-drift marker. A full pending-file comparison was not completed. `npx supabase migration list --local` selected CLI v3 and rejected the existing `[inbucket]` key in the modified `supabase/config.toml`; the installed CLI reports v2.90.0, and `supabase migration list --local` could not connect to `127.0.0.1:54322` from the restricted shell. Direct Docker SQL was used for the checks above. No config edit, migration push, or database write was made.

## Remaining data verification

- Seed a second owner's own budget and SME rows with an idempotent local-only fixture, then repeat reciprocal read/update/delete isolation checks.
- Add the planned onboarding, announcement audience/read-state, notification permission, update-policy, and 499/500/501 row-boundary fixtures without deleting existing data.
- Verify app-displayed totals and paginated results against independent SQL for both owners and rows beyond 500.
