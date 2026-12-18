# Notification response processing: source and test evidence

- **Checked:** 2026-11-26 07:22 UTC (Africa/Accra)
- **Status:** Source fix and automated tests pass; simulator/emulator behavior is not verified.
- **Scope:** Cold-start `getLastNotificationResponseAsync()` and warm response listener could both route one tap. The last selected response was also never cleared, so initialization could replay it later.

## Change

[`services/notifications.ts`](../../../cediwise-mobile-app/services/notifications.ts) now sends both paths through one response processor. [`utils/notificationResponseDeduper.ts`](../../../cediwise-mobile-app/utils/notificationResponseDeduper.ts) keys a response by request identifier, notification occurrence time, and action identifier; persists a rolling set capped at 100; guards concurrent calls in memory; and clears Expo's last selected response after handling or recognizing a duplicate. Separate occurrences of a repeating reminder remain distinct. Persistence must succeed before navigation so a failed local write cannot silently lose the tap.

## Automated verification

- Focused Jest: 5 tests pass, including concurrent warm/cold copies, process recreation, distinct repeated occurrences, duplicate taps, and storage failure retry.
- Full mobile Jest: 92 suites / 1,017 tests pass, including 4 notification-permission cases.
- `npx tsc --noEmit`: pass.
- Focused ESLint on the implementation, test, and ambient Expo declaration: pass with no warnings.
- `git diff --check` on the changed notification files: pass.

## Limits

- No notification tap, permission change, or announcement deep link was exercised through Computer Use in this run.
- The user opened the emulator and confirmed the host had been unlocked. Subsequent Computer Use `getState()` calls timed out after 30 seconds and 60 seconds; the latter reset the CUA kernel. No notification tap or permission UI interaction was captured. The iOS-first UI pass remains blocked by the CUA host bridge.
- A local iOS Release build succeeded with `SENTRY_DISABLE_AUTO_UPLOAD=true` and was installed by command, but it predates the latest Profile permission-status copy and was not launched. Sentry documents this setting as disabling automatic source-map upload for local builds ([Sentry documentation](https://docs.sentry.io/platforms/react-native/sourcemaps/#disable-automatic-upload)). No Sentry upload was made.
