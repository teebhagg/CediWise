# Docker-local CediWise database health and fixture recheck

- **Checked:** 2026-11-27, 03:55 UTC (Africa/Accra)
- **Target:** Docker container `supabase_db_CediWise`, database `postgres`
- **Evidence type:** Docker container state and read-only SQL; no app UI or hosted database was used

## Health and data

- Docker reported the CediWise Postgres, Studio, metadata, Storage, Realtime, Auth, Inbucket, Vector, and Analytics containers as `Up`; services with configured health checks reported `healthy`. REST and Kong reported `Up` without a health state.
- Exact table counts: `budget_transactions` 2,552 rows across two owners; `sme_transactions` 2,220 rows across two owners.
- Counts by anonymized owner ordinal: Budget 1,052 / 1,500; Business 720 / 1,500. No owner IDs, row contents, credentials, or email addresses were returned.
- `relrowsecurity` is true for both `budget_transactions` and `sme_transactions`. Prior effective-RLS results remain in [the boundary fixture evidence](2026-11-26-local-boundary-fixtures.md); this recheck only reconfirmed the table flags, not cross-owner behavior.

## Recovery and CLI notes

- Docker is responsive and the known fixture counts are present, so no container or volume was stopped, reset, or reseeded. A separate Tourizilla Supabase database is also running in Docker and was left untouched.
- `/opt/homebrew/bin/supabase --version` reports `2.90.0`. The direct CLI parses this project config but the sandbox cannot access Docker without elevated permission. `npx supabase status` reports that `[inbucket]` is unsupported; `npx supabase --version` could not reach npm because registry DNS returned `ENOTFOUND`, so the version selected by `npx` could not be established. The official [Supabase CLI config reference](https://supabase.com/docs/guides/local-development/cli/config#local-development-config) documents `[local_smtp]` for newer CLI releases and `[inbucket]` for older releases. The existing config was not edited because the active local OTP setup uses the running Inbucket service and the selected `npx` CLI could not be resolved reliably.

## Limits

- The app was not connected during this read-only recheck, so displayed totals, account switching, history paging, and app-client RLS remain unverified here.
- Container health and database counts do not prove that the iOS simulator can launch or that local writes reconcile in the app.
