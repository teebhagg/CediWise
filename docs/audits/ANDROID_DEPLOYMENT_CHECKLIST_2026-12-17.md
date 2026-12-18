# Android deployment checklist

Last reviewed: 2026-12-17

**Verdict: not ready to deploy.** The app builds, passes typecheck and Jest, and the core local flows ran on the Android emulator. The items below are blockers for a Play release. Items marked "verified" were observed in this session; everything else is still open.

## Blockers

| # | Item | Evidence | Next step | Owner |
| --- | --- | --- | --- | --- |
| A1 | Production backend not verified | `EXPO_PUBLIC_SUPABASE_URL` for the release build in `.env.local` is `ihvnyefiazsksxsrauiv`, which no longer resolves from the Mac or the emulator. The production project `etilowirjbuyknsfdtpt` is ACTIVE_HEALTHY. No release build has been run against production. | Build the `production` EAS profile against `etilowirjbuyknsfdtpt`; check migration parity and deployed functions with `supabase/docs/OPERATOR_PREFLIGHT.md` before any live write | Release owner |
| A2 | Release build uses cleartext HTTP only in a local test build | The local release test needed `usesCleartextTraffic` in the generated manifest. That change was reverted. Confirm no cleartext setting reaches a store build. | Check the generated manifest in the EAS build output | Release owner |
| A3 | Email code sign-in is development-only | `utils/auth.ts` gates it behind `__DEV__` and a localhost Supabase URL. Production sign-in is phone OTP or Google. | Test phone OTP and Google on a real device against production | QA |
| A4 | Phone sign-in function source not in repo | `auth-phone-firebase` is invoked by the app but has no source under `supabase/functions/` (carried over from the TestFlight readiness doc, B2). | Confirm it is deployed and matches what the app expects | Backend owner |
| A5 | Android SMS and MoMo import need a separate release check | `AGENTS.md` requires a policy, release and device-readiness check before SMS or MoMo import is released. `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT` is `false` in every EAS profile. The MoMo entry card still shows on Home. | Decide whether the Home card ships; complete the policy check before enabling live import | Product + Legal |
| A6 | Chat module crash not explained | The `defaultBlue` error (`budget-chat-v1` / `react-native-gifted-chat`) appeared once on first launch of a debug build and did not reproduce after a cache-cleared rebuild. No import cycle was found by static analysis. | Reproduce on a clean install of a release-like build; if it recurs, fix the import order in the chat module | Mobile owner |
| A7 | Work is uncommitted | The working tree has many modified and untracked files, including the Android test edits made during this session. | Review, split and commit before building a store artifact | Mobile owner |

## Verified on the Android emulator

- Typecheck (`npx tsc --noEmit`) passes.
- Full Jest suite passes: 263 suites, 2210 tests.
- Release APK builds and installs; it launches, and Home, Budget and Business render.
- Local development build (dev email sign-in against local Supabase, Mailpit inbox): email code sign-in works, budget setup works, and an expense saves and appears in the Budget list.
- The "Offline" badge went away once the build pointed at a reachable backend.

## Not verified

- Production sign-in on any device (phone OTP, Google, Apple).
- Paystack payments, push notifications, receipt scanning, account deletion.
- MoMo and SMS import on Android.
- Home screen content for a fully set-up account on the release build.
- Play Store listing, data-safety form, and release signing.

## Release steps (after blockers clear)

1. Commit the reviewed changes on a release branch.
2. Build the `production` EAS profile; confirm the bundled Supabase URL is `etilowirjbuyknsfdtpt`.
3. Install the build on a physical Android device; sign in with phone OTP and Google; add and edit an expense; sync offline changes.
4. Upload to an internal testing track; test the same flows on the Play-installed build.
5. Complete the Play data-safety and content forms, then promote.
