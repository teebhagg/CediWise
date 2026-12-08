# Update gate optional-check startup regression

- **Checked:** 2026-11-27, 04:02 UTC (Africa/Accra)
- **Evidence type:** source trace and automated tests; no simulator or Play UI run

## Root cause

The mandatory-policy query was raced against an eight-second timeout, but `useUpdateCheck.check()` awaited Android's optional `checkAndPromptUpdate()` after the policy query returned. Startup waits for that entire `check()` promise. If the native Play update call never settles, the navigation gate can remain closed beyond the documented policy timeout.

## Change

Optional Play prompting now starts in the background and reports a rejected promise through the existing logger. It no longer extends mandatory policy readiness. The mandatory decision, cache behavior, eight-second policy timeout, and immediate update action are unchanged.

## Verification

- Added a regression test proving the optional flow does not return a promise to startup, even if its provider promise remains unresolved.
- Added a rejection-path test proving asynchronous optional-check errors are reported.
- Focused Jest: update startup, version policy, and in-app update suites — **28 tests passed**.
- Focused ESLint and `tsc --noEmit` passed.

## Limits

This verifies the scheduling boundary only. Android Play dialog behavior, iOS store behavior, modal recovery, and older/equal/newer binary states still require the planned current-candidate iOS-first visible runs. The iOS simulator is unavailable in this environment.
