# iOS Simulator installation and service diagnosis

**Reviewed:** 2026-11-27 04:45 UTC (Africa/Accra)  
**Scope:** Read-only Xcode/Simulator discovery and one Xcode first-launch setup attempt.

## Findings

- Selected toolchain is Xcode 27.0 (`27A266a`). Before setup, `xcodebuild -showsdks` exposed no iOS Simulator SDK. `xcodebuild -runFirstLaunch` completed successfully; afterward, the toolchain listed iOS Simulator 27.0.
- `/Applications/Xcode.app/Contents/Developer/Applications/Simulator.app` is absent. Spotlight did not locate another `com.apple.iphonesimulator` application. Filesystem searches found no `.simruntime` under Xcode, `/Library/Developer/CoreSimulator`, or the current user's CoreSimulator directory.
- `xcrun simctl list devices booted` continues to fail with CoreSimulatorService `Connection refused` and cannot discover simulator runtimes.
- A guarded `npx expo run:ios --device "iPhone 17 Pro"` reached Xcode/CocoaPods planning and native target compilation. The command timed out after 35 seconds before reporting build completion or installing an app.
- The guarded Docker-local Supabase check succeeds and reports `http://127.0.0.1:54321`; the iOS export after the current source change succeeds. Docker is not the simulator blocker.
- `Computer Use` is not exposed in the available tools for this session, so the simulator cannot be driven through the requested visible-control workflow.

## Recovery state

Xcode first-launch setup did not restore the Simulator application or runtime. Live iOS UI work needs a complete Xcode Simulator installation and registered CoreSimulator services on this host. No simulator device state, Docker volume, or database rows were erased or reset. The previous app captures remain historical/static evidence and do not prove the current source candidate was installed.
