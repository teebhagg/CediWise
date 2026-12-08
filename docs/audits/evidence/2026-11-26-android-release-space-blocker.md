# Android Release build blocked by disk capacity

- **Checked:** 2026-11-26 07:39–07:46 UTC (Africa/Accra)
- **Command:** `SENTRY_DISABLE_AUTO_UPLOAD=true ./gradlew :app:assembleRelease`
- **Target:** Android Release, mobile source package `0.3.2`.
- **Result:** Failed before APK creation. Hermes emitted `LLVM ERROR: IO failure on output stream: No space left on device` while creating the release JS bundle; Gradle then failed to update build state files for the same reason. Sentry upload was skipped.
- **Disk evidence:** macOS data volume reported 4.3 GiB available. Existing generated `android/app/build` output occupied 1.7 GiB, `ios/build` 1.2 GiB, and the shared Gradle cache 25 GiB. These directories were not removed or cleaned because the checkout contains user changes and the task requires preserving work.
- **Impact:** No current Android Release APK was produced or installed. Historical emulator interactions on earlier source remain historical and do not verify this candidate.
- **Next step:** Restore disk headroom without deleting user data, or produce a documented emulator-only x86_64 build if the remaining space is sufficient; then record and install the artifact before UI verification.
