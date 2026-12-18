# iOS local-target Release build evidence

**Checked:** 2026-11-26 13:01 UTC (Africa/Accra)  
**Build:** CediWise 0.3.2 / native build 1, Release simulator configuration  
**Device:** iPhone 17 Pro Simulator, iOS 26.3  
**Evidence type:** Release build, embedded-target inspection, simulator install/launch, and screenshot. This is not a Computer Use interaction pass or a performance sign-off.

## Build and target checks

- The first Release build compiled native targets but failed in the Sentry React Native source-map upload phase because this local machine has no Sentry auth token. The retry used `SENTRY_DISABLE_AUTO_UPLOAD=true`; it did not change project configuration or upload source maps.
- `.env.local` is configured for a hosted Supabase project, so that first artifact was not installed or launched. Its `main.jsbundle` was discarded by rebuilding with the local iOS endpoint and a public anon-role key extracted in memory from the previously verified Docker-local iOS export.
- The resulting build passed `xcodebuild` and was installed/launched with `simctl`.
- Bundle inspection found `http://127.0.0.1:54321`, no hosted `*.supabase.co` endpoint, and only an `anon` JWT role. The bundle is 12,346,112 bytes; SHA256 is `d11fa75de340cce446a3ff323618815f56ca1ea4931bd3613f87a51e8cb24df5`.
- No service-role key was passed to the build. The local anon key was not printed or stored in this evidence file.

## Visible render

- [Current iOS Release welcome screenshot](2026-11-26-ios-release-onboarding-local-target.png)
- The screenshot shows the welcome hero, headline, description, Get Started action, and Terms/Privacy links on the iPhone 17 Pro viewport without clipping. It was captured through `simctl`; no tap, swipe, VoiceOver, layout-size variant, or other visible interaction was performed.
- The launch is not a performance measurement: it was a single simulator launch, and no matched baseline or repeated cold/warm sample set was collected.

## Docker-local service state and limits

- During the current verification, `docker desktop status` could not retrieve engine status. `docker desktop restart --detach --timeout 120` failed because existing Docker Desktop UI/helper/backend processes did not exit before the deadline.
- The local ports 54321 and 54322 accepted TCP connections, but the Auth settings request timed out; a request using the anon key from the previous verified local export also received no response. A read-only Postgres query over port 54322 timed out after the TCP handshake, so the database protocol and tables were not verified in this run.
- The app bundle is constrained to the Docker-local endpoint, so it cannot address the hosted Supabase project. No OTP submission, fixture read, or financial write was attempted. The network was not packet-captured, and a database health/read/write check did not pass in this run.
- Restore Docker Supabase, verify the health endpoint and project target, then repeat authenticated fixture and UI flows before treating local data evidence as current.

## Checks

- `npx tsc --noEmit` — passed.
- Focused ESLint for `PlatformButton.ios.tsx`, `IOSActionButton.tsx`, primary/secondary buttons, and onboarding files — passed.
- Full Jest — 94 suites and 1,037 tests passed.
- App-wide `npm run lint` — failed with 110 errors and 26 warnings; see the mobile verification checklist. This failure is separate from the focused files above.
