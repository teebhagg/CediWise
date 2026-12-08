# CW-MOB-14 — Notifications and reminders improvements

**Last reviewed:** 2026-12-05  
**Evidence basis:** `docs/features/notifications-reminders/CURRENT_STATE.md`; `cediwise-mobile-app/services/notifications.ts`, notification preference/profile UI, `cediwise-mobile-app/stores/notificationsStore.ts`, `supabase/functions/generate-reminders/`, and Docker-local schema inspection. Source behavior is separated from device delivery, hosted state, and provider evidence.

**Implementation status:** A1 explicit fail-closed consent and its additive local schema are implemented; hosted migration and device permission/restart checks remain pending. B1 settings now explain the fixed Monday/Thursday local schedule, distinguish pushed announcements, show the next computed reminder time, and report OS permission state. C1 adds bounded local diagnostics and a setup retry control. Focused reminder, permission and response-deduplication tests and TypeScript pass; native scheduling, token rotation, cold-start taps and provider delivery remain pending.

## A. Fix existing defects

### A1. Make reminder scheduling fail closed when consent cannot be read — P1

- **Evidence:** The former fail-open path was replaced with an explicit `N-REMINDER === true` requirement in `services/notifications.ts` and an exact-true filter in `supabase/functions/generate-reminders/index.ts`. Missing Supabase, missing profile/preference, and read errors now suppress scheduling. `20261125130000_add_notification_preferences.sql` adds a default-empty JSONB object with a type constraint; it is applied to Docker-local Supabase only. Focused regression coverage and the full mobile Jest suite pass. Simulator consent, restart, hosted migration, and provider delivery remain unverified.
- **User benefit:** Prevents unexpected reminders when a user's opt-out state is unavailable.
- **Approach:** Schedule only on explicit account opt-in; persist the profile preference when the user enables Notifications; preserve the existing cadence. A failed preference write prevents the enable flow from succeeding.
- **Complexity:** S.
- **Dependencies:** Profile preference schema, local notification scheduler, onboarding and settings controls.
- **Risks:** Fail-closed behavior may suppress wanted reminders during outages; explain the unresolved preference and allow an explicit local choice.
- **Test strategy:** Unit coverage for explicit true/false/missing/malformed values; add profile query error and permission integration checks; device checks that opt-out survives restart and timezone change. Only pure consent-value unit cases are complete so far.
- **Priority:** P1; raise to P0 only if an unauthorized schedule after opt-out is confirmed and presents a material consent breach.

## B. Refine existing capabilities and workflows

### B1. Show cadence and distinguish local reminders from server push — P2

- **Evidence:** **Verified:** `services/notifications.ts` currently encodes Monday/Thursday reminders and stores a `twice_weekly` preference; the notification store handles inbox/push state separately. Source path: `cediwise-mobile-app/services/notifications.ts`.
- **User benefit:** Users understand what they enabled, when it will happen and how to stop it.
- **Approach:** Present reminder days, local-versus-push type, next scheduled time and the active preference on the settings surface; make the control reachable from the reminder itself.
- **Complexity:** S.
- **Dependencies:** Settings route, preference model, Expo notification scheduling.
- **Risks:** Device timezone/DST shifts may make a displayed time inaccurate; derive it from the scheduler's actual next trigger.
- **Test strategy:** UI tests for current preference and permission states; timezone/DST device walkthrough and accessible label/announcement checks.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Add delivery and recovery diagnostics without message-content logging — P2

- **Evidence:** **Needs Validation:** token rotation, duplicate schedules, deep-link recovery and provider delivery status are not established by source review alone. Relevant source: `cediwise-mobile-app/services/notifications.ts`.
- **User benefit:** Makes missed, duplicated or stale reminders easier to diagnose.
- **Approach:** Track schedule creation, last successful local trigger registration, token refresh and deep-link target using event IDs and minimal metadata; add safe retry/re-registration controls.
- **Complexity:** M.
- **Dependencies:** Expo token lifecycle, `notificationsStore`, profile preferences and `generate-reminders` operation.
- **Risks:** Diagnostic events can become sensitive tracking; exclude message contents and minimize identifiers/retention.
- **Test strategy:** Simulate denied permission, token rotation, duplicate event, cold-start deep link, network failure and recovery on supported OS versions.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Fail closed only for server-originated messages

- **Downside of A1 as implemented:** Requiring a readable server preference suppresses local reminders that the user enabled on the device when the profile read fails.
- **Alternative:** Treat a device-stored opt-in plus OS permission as consent for local reminders, synced to the profile when possible. Keep fail-closed behavior for server push and `generate-reminders`.

## Requirements to resolve

- Does a reminder require explicit opt-in, and should a remote preference read failure suppress local scheduling?
- Are Monday/Thursday reminders the intended product cadence, and should users choose days or frequency?
- Which messages are local reminders versus server push, and what delivery guarantees are promised?

