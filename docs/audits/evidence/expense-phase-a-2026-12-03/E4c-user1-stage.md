# E4c account isolation — user 1 sign-out stage

- P2 was confirmed before the test group: one Expo listener PID 36271 on port 8081 with LAN binding, mobile-app cwd, `packager-status:running`. Parent stopped only local `supabase_kong_CediWise`.
- Account 1: synthetic QA account UID `3b200e22-1ac3-48de-9cb4-50c9efbdc8e9`, email `iosfix.qa3@example.test`.
- Pretest baseline: shared outbox 0 and equal to `E4b-outbox-backup.json`; SME queue 0; budget queue absent; expense drafts 0; SME draft batch 0; existing SME transactions 1.
- Created exactly one local offline expense: ID `388fb707-b623-49f4-9d59-0bc74fd104d3`, note `PA-E4C-user1-1204`, amount GH₵0.01, user ID UID1. Its queued mutation ID was `1796348861111-bd75a2818ada7` (`budget` / `insert_transaction`). UI displayed `Not synced yet`.
- Sign-out warning showed `1 change hasn't synced yet. Signing out deletes it from this phone for good. Connect to the internet and let it sync first.` The approved `Sign out and delete` action was selected once; the app reached the Welcome screen.
- Post-sign-out local state: UID1 shared outbox 0; tagged queue entries 0; SME/budget queue keys absent; expense drafts 0; SME local cache key removed by logout. Local DB read returned 0 rows in `public.budget_transactions` for the exact note.
- Evidence: `E4c-queued-user1-expense.png`, `E4c-one-queued-change-warning.png`, `E4c-signed-out.png`.
- Kong was restarted and health-checked locally under the user's earlier approval. The existing synthetic UID2 account then signed in; see `E4c-user2-stage.md` for the read-only isolation verification.
