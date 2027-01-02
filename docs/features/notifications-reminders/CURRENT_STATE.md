# CW-MOB-14 — Notifications, inbox, and reminders

**Last reviewed:** 2027-01-01 (server jobs only; the rest 2026-12-05)

**Server jobs (2027-01-01, local source, not deployed or scheduled):** the budget warning and weekly reminder jobs passed from local pg_cron. The warning appeared on the simulator and opened Budget; Expo itself was simulated. `sendExpoPushNotifications` returns phones that no longer have the app, and `ai-budget-nudge` switches them off. See [the audit](../../audits/AI_AUTOMATION_AUDIT_2026-12-30.md).

**Rent project reminders (2026-12-31, local source):** `services/moneyProjectReminders.ts` schedules up to three local reminders at 6 pm the day after payday while a rent project is active and reminders are on. They show no amounts. Logging out, stopping the project, deleting the account or turning reminders off cancels them. Covered by a unit test; delivery on a device has not been checked.
**Evidence status:** Client and local Edge Function source reviewed. Explicit reminder opt-in is implemented in source; its additive schema migration is applied to Docker-local Supabase only. Profile now distinguishes on-device Monday/Thursday 8 PM expense reminders from pushed announcements, shows the next computed reminder time when both local slots are registered, and provides a notification setup retry action. Local bounded diagnostics store event IDs, timestamps, event types and coarse deep-link destinations without message text. Focused reminder, permission and response-deduplication tests pass; TypeScript and diff checks pass. Simulator permission flows, notification taps, inbox pagination/read state, remote schedules, provider delivery and hosted migration state remain unchecked.

## 1. Purpose and problem solved

Keeps users informed through local reminders, remote push notices and an in-app announcement inbox.

## 2. Target user and expected outcome

Authenticated users who want expense reminders and important product/account updates. Expected outcome: opt into useful reminders, tap a notification to reach the intended screen, and review announcements later.

## 3. Current capabilities and journey

Post-auth notification gate lets a user enable or skip. Push registration stores an Expo token; Profile contains notification settings and displays whether OS permission is allowed, not requested, denied, or unavailable. Local expense reminders are fixed to Monday and Thursday, not user-selectable. Remote announcements appear in the separately labeled Announcements inbox with read/unread state and optional deep links. Push navigation validates that links begin with a local slash. A persisted, bounded response-key guard now prevents the same warm listener/cold-start response from navigating twice and clears Expo's stored last response. Background reminder generation is represented by Supabase functions.

## 4. Screens, components, hooks, state, services, persistence

- Screens: cediwise-mobile-app/app/notifications/index.tsx; inbox.tsx; profile controls in app/(tabs)/(home,budget,learn,business)/profile/index.tsx.
- Client: services/notifications.ts; notificationMessages.ts; reminderScheduleLogic.ts; stores/notificationsStore.ts.
- Backend/data: `profiles.notification_preferences` (new additive JSONB column), push_devices, announcement_campaigns, user_announcement_reads, scheduled_reminders; supabase/functions/generate-reminders and send-announcement.
- Integrations: Expo Notifications/Push, device OS permissions, Supabase and notification deep links.

## 5. Business rules, validation, calculations, edge cases

Fixed reminder frequency is twice_weekly; days are Monday and Thursday. Legacy frequency values trigger cancellation/migration. Scheduling evaluates schedule version, current ISO week, notification IDs and pending AI reminders. Reminder scheduling requires `notification_preferences["N-REMINDER"] === true`; missing data, profile, Supabase, or a failed query fails closed. The Profile Notifications toggle saves this explicit consent and checks OS permission. The server reminder generator queries only explicit `N-REMINDER=true` profiles.

## 6. Loading, empty, success, error, offline

Gate has loading, enable, skip and recoverable error states. Inbox has loading, empty, refresh, detail and read state; refresh errors are surfaced as a toast. Push registration and remote inbox require network/provider access. Local reminder scheduling is device-side but depends on OS permission and scheduler. No device delivery or permission-revocation test was performed.

## 7. Dependencies

Depends on Auth, profile preferences, Expo project IDs, OS permission state, device token lifecycle, Edge Function jobs, campaign tables and app routing. Home displays unread count; account settings owns some user-facing controls; admin communications creates campaigns.

## 8. Functional limitations and confusing flows

Users cannot choose reminder days/frequency; Monday/Thursday is fixed. Local reminders and remote announcements use different persistence/delivery paths. An enabled state can differ between OS permission, server preference and local schedule. No complete user-facing notification history for reminders was found; C1 diagnostics are local and bounded to the most recent 20 events.

## 9. Defects and failure modes

- **Fixed in source, runtime pending:** preference lookup failures and missing preference values now fail closed for local and generated expense reminders. `notification_preferences` defaults to `{}` and has an object constraint. Existing accounts therefore start opted out until an explicit user action is saved.
- The Profile UI still uses one Push alerts switch for reminders and announcement alerts. It explains the Monday/Thursday cadence and now reports current OS permission status, but separate per-purpose preferences remain incomplete.
- The local migration is recorded in Docker's `supabase_migrations` ledger. The Supabase CLI could not parse the checkout's existing `inbucket` config option; the reviewed additive migrations were applied through `psql` to `supabase_db_CediWise`. No hosted project was targeted.
- **Needs Validation:** token rotation/deactivation, push delivery receipt, deep-link handling from cold start, duplicate schedules, timezone/DST behavior and schedule job reliability.
- **Fixed in source, runtime pending:** response keys include request ID, occurrence time, and action ID; up to 100 are retained locally; concurrent listener/startup copies are deduplicated. Five focused unit tests and the full 92-suite / 1,017-test suite pass. This does not yet prove native notification behavior on iOS or Android.
- **Verified in Docker-local Supabase:** 55 broadcasts, two account-targeted campaigns, two selected-group campaigns, four recipient snapshots and seven read states support pagination and audience checks. Both test users see only their own targeted/group messages under authenticated RLS; no provider was invoked. See `docs/audits/evidence/2026-11-26-local-announcement-inbox-fixtures.md`.
- No delivery defect was reproduced.

## 10. Performance, accessibility, security, testability

Notifications expose account/user identifiers and announcement content; validate token ownership, preference enforcement and deep-link allowlist. Screen labels are present on core enable/skip/inbox row controls, but permission dialogs and modal focus need OS-level validation. Existing pure schedule tests exist; provider/device delivery was not tested. No performance timing was measured.

## 11. Missing capabilities and requirements to confirm

The implementation plan treats only an explicit `N-REMINDER=true` as consent and fails closed on missing/error states. Confirm whether reminders and announcements need separate user controls, timezone semantics, quiet hours, delivery failure recovery, and retention of read announcements.

## 12. Proposed improvements

- **Quick wins:** Align preference failure behavior with an explicit consent rule; explain fixed Monday/Thursday cadence and distinguish local reminders from push announcements.
- **Medium effort:** Add device tests for permission changes, timezone/week boundary, cold-start deep links and token rotation.
- **Substantial:** Provide a unified notification preference center and observable delivery/diagnostic history.

## Source map

cediwise-mobile-app/services/notifications.ts; services/reminderScheduleLogic.ts; stores/notificationsStore.ts; app/notifications/; app/(tabs)/(home,budget,learn,business)/profile/index.tsx; supabase/functions/generate-reminders/; supabase/functions/send-announcement/.

## Verification update — 2026-12-01

- **iOS Device Hub:** Profile showed the new local-versus-push cadence copy. OS notifications were “Not requested yet”; permission was left unchanged, so scheduled time and retry states were not exercised.
- **Android:** Pixel 9 Pro API 36 emulator was visible in Android Studio, but ADB could not start under the current sandbox and the embedded-device interaction did not reach Profile. No Android notification flow was validated.
- **Hosted CediWise project:** Read-only Supabase inspection of `CediWise Project` (`etilowirjbuyknsfdtpt`) found no migration `20261125130000` in its migration ledger and no `profiles.notification_preferences` column. `generate-reminders` is active at deployed version 5; its deployed source selects and filters on `notification_preferences`, so runtime generation is not verified and is expected to error against the observed schema. No function was invoked and no remote writes were made.
- **Project mapping:** The checkout's `supabase/.temp/project-ref` is `ihvnyefiazsksxsrauiv`, which differs from the connected CediWise project ref above. Confirm the intended project mapping before any migration or deployment.
- **Local migration listing:** `supabase migration list --local` could not run because the CLI attempted to write telemetry under `/Users/mac/.supabase`, outside the writable workspace. No migration was applied.
- **Provider and schedule jobs:** No production reminder job or provider send was triggered. Delivery receipts, cron execution and token rotation remain unverified.

**Section 6 rank 3 source recheck (2026-12-05):** The prior A1 owner decision remains explicit opt-in: local and generated reminders require `notification_preferences["N-REMINDER"] === true`. The local scheduler returns false and cancels existing schedules when the profile read errors, returns no row, or lacks an explicit true value. The current regression test covers true/false/missing/malformed preference values, but no test simulates a Supabase profile-read error and asserts that no new notification is scheduled. No mobile test or device run was performed in this recheck; Expo/Metro on 8081 remains stopped at the owner's request. The failed-read behavior stays Partial pending that focused check.

