# iOS current-source Release rebuild attempt

- **Checked:** 2026-11-26 07:27–07:30 UTC (Africa/Accra)
- **Target:** iOS Simulator Release, source package `0.3.2`.
- **Status:** Blocked; no current Release candidate produced or installed.

## Attempts and results

- `xcodebuild -workspace ios/CediWise.xcworkspace ...` failed before compilation with `ios/CediWise.xcworkspace is not a workspace file`. The directory and `contents.xcworkspacedata` exist and reference the app and Pods projects. Xcode also reported that CoreSimulatorService had become invalid.
- `xcodebuild -project ios/CediWise.xcodeproj ... -destination 'generic/platform=iOS Simulator'` compiled the JS bundle and native dependencies but failed in the app Swift compile with `no such module 'Expo'`. This is the expected limitation of bypassing the CocoaPods workspace; it does not establish a source regression.
- `xcodebuild -list -project ios/CediWise.xcodeproj` can enumerate the CediWise target and scheme. The workspace itself remains unreadable through the current Xcode process.
- The earlier iOS Release artifact at `/private/tmp/cediwise-ios-simulator-release/Build/Products/Release-iphonesimulator/CediWise.app` was built and installed by command, but it predates the latest Profile permission-status copy. It is stale and has no UI verification.

## Limits and next step

No simulator interaction occurred. Restore the host/Xcode/CoreSimulator session, resolve workspace discovery, rebuild from the current source with the CocoaPods workspace, install that artifact, and verify it through Computer Use before counting any iOS UI pass.
