# Docker-local mobile update policy fixture check

**Checked:** 2026-11-26 10:50 UTC (Africa/Accra)  
**Target:** `supabase_db_CediWise`, database `postgres`, Unix socket (`inet_server_addr() IS NULL`). The QA fixture's local migration sentinel was present when the earlier seed transaction ran. No hosted Supabase project was queried or changed.

## Results

- The active iOS row remains version `0.3.2`, with `requires_update = false`.
- The active Android row remains version `0.3.2`, with `requires_update = false`.
- Ten deterministic `[QA fixture]` rows are present and inactive: below minimum, equal minimum, above minimum, optional update, and malformed version for both platforms.
- No QA fixture row is active. The rows are safe for client reads but cannot trigger the mandatory update gate.
- Read-only onboarding inspection found `cediwise-dev@example.test` retains its existing onboarding state (`state_1=invalidated`, `state_2=dismissed`). `reports-admin@example.com` has no onboarding-state row. No onboarding state was changed during this check.

## Limits

This verifies Docker-local fixture data only. It does not verify client policy evaluation, store navigation, or a visible upgrade gate. Onboarding persona accounts/states remain to be prepared without overwriting either existing account's progress.
