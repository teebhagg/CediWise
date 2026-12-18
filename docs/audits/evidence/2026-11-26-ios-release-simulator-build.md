# iOS Release simulator candidate

- **Built:** 2026-11-26 06:58–07:06 UTC (Africa/Accra)
- **Target:** iPhone 17 Pro simulator UDID `9532A70C-5687-4631-8F18-98EEA26171E8`, iOS 26.3 runtime.
- **Result:** `xcodebuild` Release simulator build succeeded after setting `SENTRY_DISABLE_AUTO_UPLOAD=true`. The built app reports `CFBundleShortVersionString=0.2.0` and `CFBundleVersion=1`.
- **Candidate artifact:** `/private/tmp/cediwise-ios-simulator-release/Build/Products/Release-iphonesimulator/CediWise.app`.
- **Installation:** `xcrun simctl install` returned exit code 0 for bundle `com.cediwise.app`. No launch or UI interaction was performed.
- **Bundle check:** The built `main.jsbundle` contains the persistent notification response key and `clearLastNotificationResponse`, confirming the notification fix is in this binary.
- **Scope limit:** This is a simulator Release build, not a store-signed distribution build. Sentry source-map upload was intentionally disabled for this local build; no Sentry upload was attempted. Subsequent `simctl` access failed because CoreSimulatorService returned “Connection invalid.” Computer Use also reported the host Mac locked, so the installed candidate cannot yet be visually inspected.

- **Superseded:** This artifact predates the latest Profile permission-status copy. A current-source rebuild attempt on 2026-11-26 failed to load the CocoaPods workspace while CoreSimulatorService was invalid; building the project directly failed with `no such module 'Expo'`. See [current-source rebuild evidence](2026-11-26-ios-current-source-rebuild.md). Do not use this earlier artifact as current release-candidate evidence.

Sentry documents `SENTRY_DISABLE_AUTO_UPLOAD=true` as its local source-map upload opt-out: [React Native source maps](https://docs.sentry.io/platforms/react-native/sourcemaps/#disable-automatic-upload).
