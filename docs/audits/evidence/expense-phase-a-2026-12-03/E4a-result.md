# E4a SME draft sign-out warning

- Simulator: iPhone 17 Pro, local QA account `iosfix.qa3@example.test`.
- P2 was confirmed immediately before the cleanup/verification group: one Expo listener PID 31380 on port 8081, cwd `cediwise-mobile-app`, `/status` reported `packager-status:running`.
- Starting baseline: no SME drafts, SME queue empty, shared outbox empty, budget queue absent, expense batch drafts empty; one pre-existing SME transaction.
- Created only synthetic income draft `PA-E4A-signout-draft-1204` for GH₵0.01. Its local ID was `08423952-5cab-4c43-a28f-88bf9279876e`.
- Logout warning displayed: “Unsynced data” and “1 draft isn't saved. Signing out deletes it from this phone for good. Save it first to keep it.” The choices were “Sign out and delete” and “Stay signed in.”
- Selected “Stay signed in.” The app remained on the signed-in Profile screen; local SME state still contained the single synthetic draft.
- Removed only the synthetic draft using its labeled Remove control. The batch form then showed no `ADDED (1)` entry or tagged description.
- Post-cleanup local-state read: SME `draftBatchTransactions` 0; SME queue 0; shared outbox items 0; budget queue keys absent; expense batch drafts 0. The pre-existing SME transaction count remained 1.
- Evidence: `E4a-pretest-baseline.md`, `E4a-warning-one-draft.png`, `E4a-stayed-signed-in-profile.png`, `E4a-restored-no-synthetic-draft.png`.
- Limits: local UI and simulator AsyncStorage evidence only; no server-side data was changed. The post-cleanup screenshot shows the blank batch-entry form with no draft row.
