# Local Supabase mobile routing evidence

**Checked:** 2026-11-26 11:36 UTC (Africa/Accra)  
**Purpose:** Prevent mobile fixture testing from silently using the hosted URL configured in `cediwise-mobile-app/.env.local`.

## Findings and correction

- The checked-in checkout's `.env.local` currently points at the hosted development Supabase project. No requests or writes were sent to that hosted URL during this work.
- Added `cediwise-mobile-app/scripts/start-local-supabase.mjs`. It reads the Docker-local API URL and public anonymous key from `supabase status --workdir <repo-root> --output env` in memory, rejects non-loopback API hosts, checks the local Auth settings endpoint, and passes only the public anonymous key to Expo. It never passes the local service-role key. It leaves `.env.local` unchanged.
- The script maps iOS Simulator requests to `http://127.0.0.1:54321` and Android Emulator requests to `http://10.0.2.2:54321`.
- Both `node scripts/start-local-supabase.mjs ios --check` and the Android equivalent passed the Docker-local API health check. The Android mapping is expected for the emulator; it has not been reached from the emulator through Computer Use.
- The first local iOS export reused the Metro transform cache and still contained the hosted URL. It was discarded as invalid local-target evidence. The launcher now clears the Metro cache before exporting or starting.
- The cleared-cache iOS export passed with 6,176 modules at `/tmp/cediwise-ios-local-supabase-verified-20261126/_expo/static/js/ios/entry-dbee47a74f060e652328db3b6e0fd4b5.hbc`. A binary string check found `127.0.0.1:54321` and found neither the hosted development nor production project URL.
- The cleared-cache Android export completed at `/tmp/cediwise-android-local-supabase-verified-20261126/_expo/static/js/android/entry-32b9e158391922a11b1bc513c889750e.hbc`. The launcher verified the Docker-local API and selected `http://10.0.2.2:54321`; the 15,080,161-byte bundle contains that Android target and neither hosted project URL. It also contains the `127.0.0.1:54321` iOS mapping literal from the shared platform configuration. Metro reported 6,196 modules.
- iOS Info.plist allows local networking; Android debug manifests enable cleartext local traffic. These are source/config checks, not device requests.
- The current iOS Debug app was installed and launched with this local-configured Metro process. Metro bundled 6,333 modules in 16.4 seconds on its first development request and the app reached onboarding. This confirms the dev bundle path, not a database read; no local OTP or authenticated app-data request was exercised.
- The static iOS export remains a JavaScript-only artifact and was not installed. The running Debug app received its bundle from Metro.
- A first-launch screenshot is recorded at [iOS onboarding capture](2026-11-26-ios-candidate-onboarding-first-launch.png). It is diagnostic only and not a Computer Use interaction pass.

## Remaining limits

- No local-auth OTP or app-data read has been exercised through the mobile client.
- The Android `10.0.2.2` API route still requires a request from the emulator after iOS Computer Use runs. The exported bundle has not been loaded on the emulator.
- The local export is JavaScript-only. It does not establish native binary or release/profile behavior.

## Current service check — 2026-11-26 13:01 UTC

- The fresh iOS Release build was checked separately and contains the local iOS URL, no hosted Supabase domain, and only an anon-role JWT. See [iOS local Release build evidence](2026-11-26-ios-local-release-build.md).
- During that build/launch pass, Docker Desktop status was unavailable and its restart command timed out while existing helper/backend processes remained. Ports 54321/54322 accepted TCP connections, but `/auth/v1/settings`, a request using the verified local anon key, and a read-only Postgres query did not return before timeout.
- The local-target app was launched only to verify the unauthenticated welcome render. No OTP, fixture read, or financial mutation was attempted. Previous database fixture/RLS checks remain historical until the Docker-local health check and authenticated checks are repeated.
