# Local Supabase fixture and iOS Expenses reload — 2026-11-26

**Target:** local Docker project `CediWise` only. No hosted project was contacted or modified.

## Evidence

- Docker reports `supabase_db_CediWise` as `Up ... (healthy)`; the local Supabase Auth health endpoint returned HTTP 200. The sandbox-only probe could not open Docker’s socket; a user-authorized local diagnostic confirmed the services were healthy.
- Read-only query against local Postgres found 2,552 `public.budget_transactions` across two distinct `user_id` values (date range 2026-05-15 to 2026-12-14) and 8 `public.budget_cycles` across two distinct `user_id` values. No record contents or user identifiers were exported.
- The installed iOS Debug app was opened to `cediwisemobileapp://expenses`. The visible screen showed the standard compact Expenses title, chevron-only back, separate calendar and plus controls, filter chips, and 70 entries in the selected December 2026 section.
- Screenshot: [iOS Expenses after reload](2026-11-26-ios-expenses-header-reloaded-live.png). SHA-256: `1e8dba80df29512ec2f71a259638b95fdefc3d0f3e210c6c1082e6d9db3bb802`.

## Limits

This is a privileged local aggregate and a static simulator screenshot. It does not prove authenticated RLS isolation, record ownership through the app client, pagination past row 500, or menu/date-picker/sheet/scroll interactions. No restart or reseed was needed because Docker was healthy and the fixture dataset was present.
