# Onboarding demo controls and video frame — 2026-11-26

**Result:** the requested button variants and complete video framing are present in source. The first-slide layout was measured on iOS and refreshed on both platforms. The video now scales within a fixed, non-scrollable screen. Current device evidence is static; it does not satisfy the required four Computer Use passes.

## Source behavior

- [VideoDemoCarousel.tsx](../../../cediwise-mobile-app/components/onboarding/VideoDemoCarousel.tsx) renders Skip as a HeroNative `Button` with `variant="ghost"`. Previous and Next use `SecondaryButton`, which passes `variant="outline"` to the platform HeroNative adapter. The Previous slot is hidden from accessibility and input on step one. Reanimated animates Next between full and half row widths and fades/translates Previous into place.
- [SecondaryButton.tsx](../../../cediwise-mobile-app/components/SecondaryButton.tsx) uses `PlatformButton`; its platform implementation resolves to HeroNative `Button` on iOS and Android.
- [VideoSlide.tsx](../../../cediwise-mobile-app/components/onboarding/VideoSlide.tsx) uses `VideoView contentFit="contain"`, so the entire source frame remains visible. It shows the slide poster and “Preparing preview” while the native player is not ready. [VideoDemoCarousel.tsx](../../../cediwise-mobile-app/components/onboarding/VideoDemoCarousel.tsx) measures the available space and displays the 3:4 frame centered at up to 96% screen width with a 50-point continuous corner curve; it no longer wraps the intro in a vertical `ScrollView`.

## Device evidence

**Fresh iOS reload capture (22:32 UTC):** after terminating and relaunching the installed `0.3.2` Debug app, the immediate capture still showed `Downloading 100%...`. Metro reported `packager-status:running`; explicitly reopening `cediwisemobileapp://onboarding-demos` then rendered the live intro route. The new screenshot confirms text-only ghost Skip, full-width outlined Next, and the complete video frame. This is a static visible render only: no touch was sent, the Previous transition was not exercised, and the transient splash was not timed as a launch benchmark. SHA-256: `b928381b2ecef4c42c6b2114ec3ad38bfb39168f33473526692526aab7f9cdf2`. See [fresh relaunched iOS capture](2026-11-26-ios-intro-reloaded-current-live.png).

**iOS live render after Skip target update (23:21 UTC):** reopening `cediwisemobileapp://onboarding-demos` on the booted iPhone 17 Pro simulator displayed the current source with ghost Skip, full-width outlined Next, and the complete contained video frame. Skip's 44-point minimum is verified in the current source; a screenshot cannot measure its native hit target, and no tap or Previous transition was driven. SHA-256: `1234da790cc3dc401482f48af3ce2af6f8d0f271cb96e8cd4aaeceedb5e243ac`. See [current iOS reload capture](2026-11-26-ios-onboarding-skip-44pt-reloaded.png).

**Intermediate full-bleed render (23:40 UTC; superseded):** a static iOS capture showed the video at full screen width. The following user request asked for a smaller video and a non-scrollable screen, so that width was reduced while retaining the full source ratio.

**Current iOS responsive render (23:48 UTC):** after terminating the app, the dev client was reopened through its local Metro server and the intro deep link was opened. The capture shows the centered 3:4 video at the requested smaller size, with 50-point continuous corners; progress, Skip, step label, icon, title, caption, and Next all fit in the screen. `VideoDemoCarousel` contains no vertical `ScrollView`. Screenshot SHA-256: `19841630f6f7f2f123064b73e09df1710632b9b2b216da1703fbfefc8ec5a745`. This is a static render and source check only; no tap, swipe, or no-scroll gesture test was driven.

**Current Android responsive render (23:55 UTC):** after reloading the local Debug app through Metro, the Pixel 9 Pro API 36 emulator showed the playing video in the centered 3:4 frame, progress/Skip, the complete title and caption, and Next together. Source has no vertical `ScrollView`; the screenshot itself cannot prove gesture behavior or that the page refuses vertical drag. Screenshot SHA-256: `649efbbd0bb6505d14cb28dce3d72e70eaf54133a9c4917d66174d04b2c2f003`. This is an ADB capture, not a Computer Use pass.

**Android vertical-drag follow-up (23:58–00:08 UTC):** on the current sizing candidate at step 2, Android recorded `Input dispatching timed out` while waiting 5,051 ms for an `ACTION_DOWN` at `(640, 900)`. The emulator displayed “CediWise isn’t responding”; the captured dialog and still-visible step 2 are [here](2026-11-27-android-intro-anr-gesture-check.png). A process snapshot shortly after showed 1,103,970 KB total PSS, 744,761 KB native-heap PSS, 762,716 KB native-heap allocation, and 94,219 KB Dalvik PSS. After restarting only the app process and reloading its Metro bundle, I relaunched the intro and used ADB to swipe vertically up and down; both left the app on step 1 with the title and controls stationary while the video kept playing. See the [post-drag capture](2026-11-27-android-intro-vertical-drag-stable.png) and [reloaded render](2026-11-27-android-intro-responsive-reloaded.png). This is partial ADB evidence, not Computer Use. The ANR and high process memory remain Debug-emulator observations; the protected ANR stack was not read, so no source-level cause or release performance conclusion is claimed.

| Platform | Candidate and device | Actual result | Evidence and limit |
|---|---|---|---|
| iOS | `0.3.2` local Debug build; iPhone 17 Pro Simulator, iOS 26.3 | Fresh route capture at 23:48 UTC shows the 3:4 video scaled to a centered 96%-max frame with 50-point continuous corners; all first-slide copy and the Next action fit without scrolling. Skip is ghost and Next is outline. Previous is not visible on step one. | [Current fixed-layout iOS capture](2026-11-26-ios-onboarding-video-fixed-nonscroll.png), [prior Skip target capture](2026-11-26-ios-onboarding-skip-44pt-reloaded.png). Reopened through the local dev client using `simctl`; no touch or gesture was driven because the Computer Use service is not exposed. |
| Android | `0.3.2` local Debug dev client; Pixel 9 Pro API 36 emulator; local Metro through ADB reverse | Current candidate static capture shows the 96%-max responsive frame, full video playing, and all first-slide text/actions visible. After app-process restart, ADB vertical drags in both directions left the page on step 1 with the controls fixed. A separate step-2 attempt was blocked by an input-dispatch ANR. ADB does not satisfy Computer Use. | [Reloaded Android responsive render](2026-11-27-android-intro-responsive-reloaded.png), [post-drag unchanged step](2026-11-27-android-intro-vertical-drag-stable.png), [ANR during gesture follow-up](2026-11-27-android-intro-anr-gesture-check.png). Older Next/swipe screenshots are not current-candidate sign-off evidence. |

### Required independent-run checklist

| Run | Status | Evidence boundary |
|---|---|---|
| iOS 1: normal tap journey | **Blocked** | `simctl` static capture only; no Computer Use bridge. |
| iOS 2: recovery/gesture variant | **Blocked** | No independent iOS touch or gesture run. |
| Android 1: normal tap journey | **Blocked for Computer Use; partial ADB check** | After app-process restart, vertical drags in both directions left step 1 and its controls stationary; see the post-drag capture above. Current Next/Previous/Skip tap journey was not run. |
| Android 2: independent gesture journey | **Blocked** | Computer Use unavailable. The separate current-candidate step-2 drag attempt encountered an app ANR before response; see the capture above. |

Do not mark this feature Double checked until the four required Computer Use runs pass on the same candidate. A current tool inventory and plugin-directory search still expose no Computer Use bridge; Node REPL has no `computer` service and macOS AppleScript could not obtain the Simulator application. The Mac was reported unlocked, so this remains a tool-bridge limitation.

## Local services and data

- Docker Engine `28.3.2` responded. The CediWise database and core Auth, Storage, Realtime, Inbucket, Studio, and Kong containers were healthy. The local Auth health endpoint returned HTTP 200 with GoTrue `v2.197.0`. The Edge Runtime had exited with code 255; it was started separately and now reports `running`.
- The local fixture account was `cediwise-dev@example.test`; its previously verified transaction fixture remains intact. The app rendered the populated Home values after a clean process relaunch.
- The Docker daemon/database were not restarted and fixtures were not reseeded. A read-only `OPTIONS` request to the local `send-announcement` route returned HTTP 405, so actual function method/auth behavior remains unverified. Android used the existing local database URL at `10.0.2.2:54321`; iOS uses the guarded local launcher. No hosted database write was made.

## Android debug-only performance observation

The Pixel 9 Pro emulator showed a system-process “isn't responding” dialog once during this development-client run. Android logs recorded an 8.365-second slow dispatch in `system_server`; selecting Wait restored the intro. At that time CediWise measured 1,129,484 KB total PSS, 387,313 KB SwapPss, and an 800,381 KB native-heap allocation. After force-stopping only the app process (app data preserved), the pre-bundle process sample was 119,912 KB PSS; after the JS bundle loaded on Home it rose to 1,002,621 KB PSS, and the later post-intro/auth sample was 1,133,683 KB PSS. These are development-emulator observations, not release/profile measurements; the cause of the system ANR and the retained native allocation is not established.

- [System ANR capture](2026-11-26-android-system-anr-dialog.png)
- [Wait recovery capture](2026-11-26-android-anr-wait-selected.png)
- [Android Home after local bundle load](2026-11-26-android-main-ready-after-metro.png)

The elevated development memory and system ANR must be rechecked on a matched Release/profile build before attribution or sign-off. Instruments, Macrobenchmark/Perfetto, repeated cold/warm samples, and memory-leveling checks remain outstanding.

## Automated checks

- `npx tsc --noEmit`: passed.
- Focused ESLint for `VideoDemoCarousel.tsx` and `VideoSlide.tsx`: passed.
- Full Jest: **98 suites / 1,060 tests passed**; ten focused layout-helper tests also pass.
- The latest responsive-size and fixed-layout change is verified by ten layout-helper tests, full Jest (98 suites / 1,060 tests), TypeScript, focused ESLint, scoped `git diff --check`, and a static iOS relaunch capture. It is not a tap-target, swipe, or no-scroll gesture pass.
- `git diff --check` scoped to the two onboarding source files: passed. The repository-wide command still reports an unrelated pre-existing trailing-space line in `docs/features/momo-import/IMPROVEMENTS.md:3`; it was not changed.

## Log hygiene

Expo's generated `.expo/dev/logs/start.log` emitted configured environment values during local Metro startup. The generated log was sanitized; a follow-up check found zero values from the two local environment files remaining in that log. The original values were not changed. Because those values also appeared in this session's tool output, assess and rotate any non-local credentials among them. No credential was used to access a hosted service or rotated by this run.
