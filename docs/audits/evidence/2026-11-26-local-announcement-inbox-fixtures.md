# Docker-local announcement inbox fixtures and RLS

- **Checked:** 2026-11-26 07:22 UTC (Africa/Accra)
- **Target:** Docker container `supabase_db_CediWise`, database `postgres` only.
- **Status:** Seed and authenticated audience checks pass; app UI pagination and read persistence remain pending.

## Fixture set

[`mobile_announcement_inbox.sql`](../../../supabase/tests/fixtures/mobile_announcement_inbox.sql) inserts additive, inert QA rows. It refuses to run unless the local schema marker and audience migration exist, both test accounts exist and are distinct, and neither account is a dashboard admin. It never calls a delivery function or provider and contains no update/delete statements.

The fixture adds 55 broadcast announcements for pagination, one account-targeted announcement per account, two selected-group announcements with reciprocal eligibility/exclusion, four recipient snapshots, and seven read receipts. Titles and bodies identify these as local QA data. Existing records are preserved.

## Verification

- Initial run inserted 55 broadcast campaigns, 2 targeted campaigns, 4 recipient rows, and 7 read receipts; all in-transaction assertions passed.
- Idempotent rerun inserted zero rows in every table and passed the same assertions.
- Under `authenticated` role with owner A (`cediwise-dev`), RLS returned 57 visible campaigns, 1 eligible recipient, and 4 read receipts. Owner A's targeted and selected-group campaigns were visible; owner B's targeted and excluded group campaigns were absent.
- Under `authenticated` role with owner B (`reports-admin`), RLS returned 57 visible campaigns, 1 eligible recipient, and 3 read receipts. Owner B's targeted and selected-group campaigns were visible; owner A's targeted and excluded group campaigns were absent.
- Both account queries were rolled back after inspection. Fixture writes went only to the Docker-local database.

## Limits

- This validates database visibility and pagination-sized data, not the mobile inbox UI, next-page gesture, unread badge, deep links, or read persistence from the app.
- Local `app_versions` still has active iOS/Android `0.3.2` rows with `requires_update=false`; no mandatory policy was activated.
- Simulator/emulator UI verification remains blocked separately by the Computer Use bridge timeout.
