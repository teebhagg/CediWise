# iOS header motion: source fix evidence

- **Checked:** 2026-11-26 06:58 UTC (Africa/Accra)
- **Status:** Source fix present; UI verification is blocked and native Release build is still running.

## Cause and change

`components/header/IOSUnifiedHeader.tsx` applied the compact-row scale/translation animation to the whole native header row. That moved the title and action buttons while the list scrolled and shifted the buttons' hit targets. The whole-row transform has been removed. The expanded title and filter/chip area retain their collapse/blur behavior; the compact native title and action controls stay anchored.

## Verification and limit

- Mobile TypeScript and the full 91-suite / 1,013-test Jest suite pass after the change.
- No fresh screenshot, scroll gesture, or tap was captured for this source revision. Computer Use currently reports the host Mac locked. Do not mark the visual fix verified until the iOS UI pass and Android regression passes run on the candidate.
