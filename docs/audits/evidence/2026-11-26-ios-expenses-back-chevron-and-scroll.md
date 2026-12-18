# iOS Expenses back chevron, scroll behavior, and local fixture recovery

**Checked:** 2026-11-26, approximately 21:42–22:11 UTC (Africa/Accra)  
**Device:** iPhone 17 Pro Simulator, iOS 26.3.1  
**App:** CediWise 0.3.2, local iOS development candidate  
**Evidence class:** simulator screenshots, source inspection, and Docker-local queries; not Computer Use and not release sign-off

## iOS back-chevron render checks

The Expenses route uses a custom back callback, so the app keeps its HeroNative chevron instead of replacing it with the stack's default Back text. The coordinator now hides the shared circular toolbar background for this chevron. Calendar and Plus remain distinct right-side actions.

| Run | Reset | Visible result | Evidence |
|---|---|---|---|
| 1 | Opened the Expenses route in the running simulator | A green left chevron renders by itself; no “Back” label and no surrounding circle. Calendar and Plus remain separate. | [Pass 1 screenshot](2026-11-26-ios-expenses-back-chevron-pass1.png) |
| 2 | Restarted the app process, then opened the Expenses route again | Same icon-only chevron and separate right-side actions. | [Pass 2 screenshot](2026-11-26-ios-expenses-back-chevron-pass2.png) |

These two screenshots repeat the appearance across independent launches. They do not verify tapping Back, stack return state, edge-swipe navigation, or the required four Computer Use runs.

## Supplied recording: why content appears to move

The supplied `Screen Recording iPhone 17 Pro 25-11-2026 at 12.45.47 PM.mp4` is 11.17 seconds. Its sampled frames show the Home page moving from its expanded position to the compact header state:

- [Expanded header sample at 1 second](2026-11-26-user-recording-scroll-expanded.png)
- [Compact header sample at 7 seconds](2026-11-26-user-recording-scroll-collapsed.png)

The dashboard cards and actions inside those cards are children of the scrolling page, so they move with it. The title, bell/profile header actions, and bottom tab bar are navigation chrome and stay anchored. The downward movement during pull-to-refresh is elastic overscroll and should settle after release. The floating gear is the Expo development overlay, not part of CediWise. These are expected ownership and scroll behaviors in this recording; no reproducible header/action drift was shown. The recording predates the current candidate, so it does not prove current gesture behavior or snap recovery.

The current iOS header source keeps its native title/action row stationary while scroll progress animates the expanded title and glass. Current-candidate scroll gestures still require two visible iOS runs followed by Android regression runs. The requested Computer Use plugin is approved by the user but no Computer Use control tool is exposed in this session; simulator screenshots and shell-driven deep links do not substitute for those runs.

## Full intro video frame

Opened `cediwisemobileapp://onboarding-demos` in the current iOS simulator and captured the first step after 5.5 seconds. The running slide uses `VideoView contentFit="contain"`; the capture shows the entire portrait demo recording, including the phone outline and all visible content. The source clips are 3:4 or 3:4-equivalent (1080×1440 and 1440×1920). Contain leaves side fill when the card is wider than the source; this preserves the frame. `cover` in the checked-in `HEAD` version crops part of the source to fill that wider box.

- [Current intro full-frame capture](2026-11-26-ios-intro-full-video-frame-current.png)
- No change was necessary: the current `contain` behavior matches the requested uncropped frame. This is a static render check; playback controls and navigation interactions were not exercised.

## Docker-local Supabase recovery and fixture refresh

Docker Desktop had stopped responding to API and database requests. Following the user's instruction, the stale unprivileged Docker UI/backend processes were stopped and Docker Desktop reopened. `supabase start` restored the local stack without resetting the database volume. Auth health returned HTTP 200, and local DB reads succeeded. `.env.local` was not changed and no hosted Supabase write was made.

The guarded local QA fixture scripts were rerun; each reported zero duplicates and preserved existing rows:

- `mobile_history_boundaries.sql`: no duplicate boundary rows added.
- `mobile_onboarding_personas.sql`: five test personas and their guide states retained; no duplicate users or identities.
- `mobile_announcement_inbox.sql`: no duplicate campaigns/receipts added.
- `mobile_app_version_policy.sql`: ten inactive policy scenarios retained; active iOS/Android minimum versions remain unchanged.

Queried totals after recovery:

| Local owner | Budget rows / total | Business rows / total |
|---|---:|---:|
| `cediwise-dev` | 1,052 / GHS 25,921.72 | 720 / GHS 588,493.20 |
| `reports-admin` | 1,500 / GHS 1,500.00 | 1,500 / GHS 15,000.00 |

The five onboarding aliases, 59 announcement campaigns, and ten inactive update-policy scenarios remain local fixtures. This verifies that the local data is available after recovery, not that every app route displays it correctly. No reset, hosted operation, or user-record deletion occurred.

## UUID validation and pending budget sync recovery

After Docker and the app had restarted, Metro logged repeated failures for five queued `upsert_category` writes. The queue entries had reached 31–33 retries and carried canonical UUID strings rejected by `utils/uuid.ts`, whose old expression accepted only RFC UUID versions 1–5 and variant bits 8–b. PostgreSQL accepts the canonical 8-4-4-4-12 hexadecimal representation without those bit restrictions.

The simulator's local budget snapshot and Docker Supabase were compared by owner and exact row identity before changing the validator. Every locally rejected ID was already present in the corresponding database table: 6 cycles, 3 income sources, 33 categories, and 962 transactions. The simulator's 1,052 transaction IDs all matched the 1,052 database rows. This ruled out a required data migration and identified validation as the failure point.

`utils/uuid.ts` now validates canonical UUID shape while keeping malformed strings, non-strings, and incomplete UUIDs rejected. The regression test includes a canonical identifier whose version/variant bits are not RFC 4122 values. The focused test first failed against the old guard, then passed after the change. PostgreSQL also accepted the regression identifier as a `uuid` value.

After terminating and relaunching the installed iOS Debug app against the already-running local Metro server, the five queued category writes drained to zero. Local and remote counts remain 50 categories and 1,052 transactions. Exact transaction IDs and compared fields match; category IDs and fields match after the queue completed. No cache, queue, or database rows were cleared.

- [Home after the current-bundle relaunch](2026-11-26-ios-uuid-sync-reload-home.png)
- Focused UUID Jest: 15/15 pass; full mobile Jest: 97 suites / 1,053 tests pass.
- TypeScript: `tsc --noEmit` passes. Focused ESLint passes for `utils/uuid.ts`, `utils/__tests__/uuid.test.ts`, and `app/notifications/inbox.tsx`.
- Full `npm run lint` remains failing with 110 errors and 26 warnings elsewhere in the app tree. This is an open code-quality blocker; it is not a release sign-off.

## Announcements row width recheck

The earlier inbox card collapsed because `PlatformPressable` applies an `w-auto` iOS width reset. The announcement row and its HeroNative `Card` now explicitly use full width; the card padding is overridden so the compact row layout aligns with the screen gutter. After the app relaunch, a deep link opened the list and the simulator capture showed full-width rows with title previews, timestamps, unread dots, megaphone icons, and chevrons.

- [Announcements after app relaunch](2026-11-26-ios-announcements-row-width-current.png)
- This verifies the rendered layout only. Opening details, read-state persistence, pagination, account switching, and interaction/gesture coverage remain pending.

## Expenses standard-header recheck

After the same iOS app relaunch, opened `cediwisemobileapp://expenses`. The current simulator render shows the standard compact `Expenses` title row, distinct Calendar and Plus actions, and All/Needs/Wants/Savings chips within the header surface. The list begins below the chips; there is no expanded title area. The native navigation shadow is disabled in source. The screenshot cannot verify the Plus menu, native sheet, filter selection, or scroll/blur gesture behavior.

- [Current Expenses header and filters](2026-11-26-ios-expenses-standard-header-current.png)

## Current Computer Use boundary

The native Computer Use connector is not exposed in the current tool set. The simulator was controlled with `simctl` for app process restart, deep links, and screenshots. Those captures confirm rendered state but do not count as visible tap, swipe, scroll, accessibility, or four-run Computer Use passes. Keep these checklist items blocked until the Computer Use surface becomes available; do not infer release readiness from the static captures or automated tests.

## Open verification items

- Run two independent Computer Use interactions per feature on iOS, then Android. This tool is not exposed in this session.
- Exercise chevron tap/back return and edge gesture; scroll/pull-to-refresh/collapse recovery; intro playback, swipes, dots, Skip, and animated action widths.
- Keep Appium/simulator screenshots, current build identity, and gestures as separate evidence classes.
