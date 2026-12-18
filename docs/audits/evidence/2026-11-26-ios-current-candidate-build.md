# iOS current-source Debug candidate

**Checked:** 2026-11-26 11:36 UTC (Africa/Accra)  
**Device:** iPhone 17 Pro Simulator, iOS 26.3 runtime, UDID `9532A70C-5687-4631-8F18-98EEA26171E8`  
**Build:** Debug, `com.cediwise.app`, version `0.3.2`, native build `1`

## Build and launch

- The first workspace build compiled successfully but reported native version `0.2.0`, while `app.json` declares `0.3.2`. `ios/CediWise/Info.plist` contained the literal `0.2.0`, and both Xcode configurations declared `MARKETING_VERSION = 1.0`.
- Corrected the stale native metadata to read `$(MARKETING_VERSION)` and set both Xcode configurations to the existing `0.3.2` value. The app version and build number were not incremented.
- Rebuilt with Xcode 27.0 using workspace `ios/CediWise.xcworkspace`, scheme `CediWise`, Debug configuration, the booted iPhone 17 Pro destination, and derived data at `/tmp/cediwise-ios-current-candidate-derived`. The build exited successfully.
- Verified the resulting `Info.plist`: bundle ID `com.cediwise.app`, short version `0.3.2`, build `1`. The app was installed and launched in Simulator.
- Started Metro through `scripts/start-local-supabase.mjs ios`. The launcher passed the Docker-local Auth settings check and configured `http://127.0.0.1:54321`. Metro bundled 6,333 modules in 16.4 seconds on the first development request; this is not a release/profile timing measurement.
- App logs reported no stored session and routed to onboarding. Static first-screen capture: [onboarding screenshot](2026-11-26-ios-candidate-onboarding-first-launch.png).

## Limits and observed diagnostics

- This is a Debug simulator build, not a Release/Profile candidate.
- `CODE_SIGNING_ALLOWED=NO` produced an ad-hoc app signature without bound entitlements. The Expo Notifications module then logged `ERR_NOTIFICATIONS_KEYCHAIN_ACCESS` when reading its persisted remote-token registration. This is an artifact of the unsigned test build; it is not evidence of a production notification failure. Notification device behavior remains unverified.
- Sentry logged that `Sentry.wrap` was called before `Sentry.init` in this development build; production Sentry initialization is intentionally disabled when `__DEV__` is true. No crash or app exit was observed from this warning.
- The screenshot was captured with `simctl` for launch diagnosis. No taps, swipes, text entry, or accessibility interaction were performed; it does not count as a Computer Use pass.
- Android was not started because the plan requires completing iOS UI passes first.
