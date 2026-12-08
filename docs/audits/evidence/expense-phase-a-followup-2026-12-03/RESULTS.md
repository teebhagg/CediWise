# Expense Phase A follow-up evidence — 2026-12-03

## Environment

- One Expo listener was present on `*:8081` (PID 71838), with cwd `/Users/mac/Documents/Projects/CediWise/cediwise-mobile-app`.
- `curl -s localhost:8081/status` returned `packager-status:running` before focused Jest, TypeScript, and full Jest runs.
- CUA selected the Device Hub iPhone 17 Pro window but screenshot and accessibility reads timed out / reported no capturable window. `xcrun simctl` initially failed in the restricted sandbox; an escalated read-only query found the iPhone 17 Pro booted. `simulator-current.png` was captured through `simctl` and shows Home with the optional reminders prompt. It is environment-only evidence, not a Phase A scenario screenshot. The CUA surface still could not drive the app.

## Item 1 — edit then delete conflict

- Regression test covers a queued edit followed by a dependent delete. When the edit receives a conflict receipt, `keepEditConflict` reports all removed mutation IDs and the outbox skips the dependent delete from its stale in-memory snapshot.
- This reproduces and fixes the queue-flush race at the source/test boundary.
- Focused suite: `utils/__tests__/budgetSync.batch.test.ts` and `utils/__tests__/editConflicts.test.ts` passed.
- No app scenario screenshot or local database row/version comparison was possible; the unrelated Home capture is environment-only. User-facing completion remains Partial.

## Item 2 — failed Use mine / Delete anyway

- Source review found `EditConflictDialog` dropped any conflict result whose `syncError` was not exactly the conflict marker, despite `updateTransaction` returning failed syncs as `{ syncError }` instead of throwing. This bypassed its catch/toast path.
- Added outcome classification and inline dialog errors for terminal failures; retryable queued results are surfaced as saved locally and close the decision to avoid duplicate submission.
- Unit tests distinguish resolved, changed-again conflict, retryable queued, and terminal failure results.
- Focused suite `utils/__tests__/editConflictResolution.test.ts` passed. No rejecting-write device scenario screenshot or server-row check was possible.

## Item 3 — note cursor insertion

- Source review found a standard controlled `value`/`onChangeText` path. No selection reset, select-all-on-focus, or explicit replacement code was found in the expense note form or shared text field.
- Device reproduction was blocked; no speculative selection workaround was added.

## Item 4 — sign-out warning

- Existing fix counts persisted SME batch drafts, and learning-progress work is counted from the shared outbox. Account-scoped forced-sign-out storage behavior has unit coverage.
- `utils/__tests__/readSignOutRisk.test.ts`, `utils/__tests__/signOutStorage.test.ts`, and `utils/__tests__/signOutWarning.test.ts` passed as part of the full suite.
- No sign-out warning or account-switch screenshot was possible; the unrelated Home capture is environment-only. User-facing completion remains Partial.

## Automated verification

- Focused Phase A regression suites: 5 suites / 46 tests passed.
- Mobile TypeScript: `npx tsc --noEmit` passed.
- Full mobile Jest: 185 suites / 1,652 tests passed.

No migrations, remote actions, database writes, temporary triggers, or injected faults were made.
