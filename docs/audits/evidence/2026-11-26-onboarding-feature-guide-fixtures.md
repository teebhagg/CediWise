# Onboarding and revisioned feature-guide fixture evidence

**Checked:** 2026-11-26 11:04 UTC (Africa/Accra)  
**Target:** Docker-local `supabase_db_CediWise`, database `postgres`, Unix socket (`inet_server_addr() IS NULL`). No hosted Supabase project was queried or changed.

## Implementation

- Added `public.user_feature_guide_state` through migration `20261126120000_user_feature_guide_state.sql`. It stores one status per account, stable guide key, and revision. Authenticated users can read, insert, and update only their own rows; delete policy denies deletion. Existing first-run `user_onboarding_state` records are unchanged.
- Added the batch-expense guide as a returning-user feature. Home offers it only after setup and the personalized first-run guide are completed or dismissed. An interrupted guide resumes; dismissing hides the current revision; a higher revision is eligible again. Profile has a replay entry. Local account cache survives a remote failure, and the newest revision/update wins when local and remote states differ.
- “What’s new” is separate from the Announcements inbox and its unread count.

## Local fixture and RLS results

- Added five deterministic, `example.test` Auth identities with profiles:
  - Fresh signup: no onboarding row and setup incomplete.
  - Partial setup: state 1 is `in_progress` and setup incomplete.
  - Returning user: setup and personalized first-run guide complete, no current feature-guide row.
  - Completed guide: setup and first-run guide complete; batch guide revision 1 is complete.
  - Eligible new feature: setup and first-run guide complete, no batch guide row.
- Seed ran twice. The second run inserted zero duplicate Auth users or email identities; profile and state records remained at their expected counts. Only a specific fixture-owned guide row is cleared so the eligible persona stays reproducible. Existing `cediwise-dev@example.test` and `reports-admin@example.com` were not targeted by the seed.
- Under `SET LOCAL ROLE authenticated`, an owner read one visible feature-guide row. A cross-owner update affected zero rows. The RLS check was rolled back and left the seeded guide state unchanged.
- Migration `20261126120000` is recorded in the local migration ledger. The normal Supabase CLI migration listing remains unavailable in this environment because of the existing local config/port issue; migration application and SQL verification were performed directly against the verified Docker-local database.

## Source checks and limits

- Feature-guide state logic: 11 focused Jest tests pass, covering first-run eligibility, incomplete setup, interruption, dismiss/complete, new revisions, future revisions, and local/remote merge ordering.
- Mobile TypeScript passes. Focused ESLint passes for the new guide route, Home guide integration, card, state utility, and logic tests.
- The iOS JavaScript export passes with 6,176 modules at `/tmp/cediwise-feature-guide-ios-20261126/_expo/static/js/ios/entry-69eb49aaf1ecebea650cd5e5907a7713.hbc`. This is not a native build or a simulator run.
- Computer Use tools are not present in this session. The guide has not been opened visibly on iOS or Android, so layout, navigation, dismissal, replay, account-switch, offline recovery, and persistence through actual app restarts remain unverified. Android stays pending until the iOS-first runs can be completed.
