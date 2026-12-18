# Mobile OTP Sunset Implementation Plan

**Spec:** [Mobile OTP Sunset and Account Recovery Design](../specs/2026-12-02-mobile-auth-otp-sunset-design.md)  
**Status:** Local implementation in progress  
**Scope:** Mobile client and public website source only; no hosted settings, migrations, deployment, or production writes.

## Ordered work

1. Add a timezone-stable date policy helper and tests for notice start and OTP cutoff boundaries.
2. Add native Google/Apple identity linking for the currently authenticated Supabase user. Check the initiating UID before and after; handle duplicate identities, canceled provider flow, session refresh, ambiguous response retry, and platform availability without logging tokens.
3. Add a mobile transition notice for the scheduled window, persistent access to account security/provider linking, and a post-cutoff signed-out recovery screen with no OTP entry point. Guard OTP send and verification in shared auth utilities after cutoff.
4. Add a public website announcement that appears starting 2026-12-25 and points to account security only after the linking flow is verified in a distributed build.
5. Update auth feature docs to distinguish local implementation from blocked backend/deployment verification.
6. Run focused tests, app checks and local simulator/browser journeys. Record source, build, device and backend evidence separately.

## Rollout blockers

- `auth-phone-firebase` has no source under this repository. Server rejection of OTP sends and challenge exchanges after 2027-02-01 cannot be implemented here until its canonical source/owner is found.
- No hosted provider configuration or deployment is included. Manual Supabase identity linking requires project-side configuration and remains unverified.
- A distributed iOS/Android build with working identity linking must be verified before the website notice directs users to that action.
