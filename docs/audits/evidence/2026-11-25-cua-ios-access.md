# iOS Computer Use access attempts

- **Requested surface:** the open iOS Simulator for CediWise

| Time (UTC, Africa/Accra) | Attempt | Result |
|---|---|---|
| Approximately 2026-11-25 02:41 | `cua.getState()` | Timed out after 60 seconds and reset the CUA kernel. No device state returned. |
| Approximately 2026-11-25 03:14 | Retried `cua.getState()` in a fresh runtime | Timed out after 65 seconds and reset the kernel. No device state returned. |

**Classification:** blocked UI access, not an app pass or app failure. Neither attempt produced a tap, swipe, scroll, keyboard entry, Back action, or screenshot. All iOS Computer Use cases remain blocked; Android has not started because the test order is iOS first.

Available prior screenshot-only files (not interaction evidence):

- `/private/tmp/cediwise-ios-after-start.png`
- `/private/tmp/cediwise-ios-after-tax-sync.png`
- `/private/tmp/cediwise-ios-after-wait.png`
- `/private/tmp/cediwise-ios-budget-link.png`
