# UX audit

**Last reviewed:** 2026-11-27 (financial-source and onboarding layout recheck)
**Method:** Static source review, inspection of the user-provided scroll recording, and current simulator screenshots on iPhone 17 Pro (iOS 26.3.1; CediWise 0.3.2). The recording predates the current candidate and is not an independent gesture run. This is not a production-runtime review or user study.

## Findings

### UX-001 — Tax year/source is not consistent across calculator surfaces

- **Status:** The source mismatch reported in the earlier audit was corrected in the working tree on 2026-11-25; a 2026-11-27 source recheck found the bundled learning lesson, quiz examples and PAYE glossary still contained the previous annual schedule. Those bundled learning values are now corrected and covered by `utils/__tests__/financialLiteracyPayeAccuracy.test.ts`.
- **Evidence:** Mobile, literacy and web fallback source uses the resident monthly bands published by GRA, and the active Docker-local 2026 tax row was previously read and matched those monthly widths. The current GRA pages publish annual and monthly bands effective 2026-09-01. This change does not verify remote lesson row content, hosted tax configuration, deployed clients, or device rendering.
- **Impact:** The old bundled education copy could teach incorrect current thresholds and worked examples even though the calculator fallbacks were aligned.
- **Next step:** Verify candidate UI content and the Docker lesson path; separately verify hosted configuration and remote lesson content before any production claim. See [financial rule source ledger](FINANCIAL_RULE_SOURCE_LEDGER.md).

### UX-002 — Budget screen has many competing sections and conditional prompts

- **Priority:** Medium; validate with users
- **Evidence:** The main scroll view composes personalization, optional cash-flow widget, cycle/setup alerts, sync status, reallocation/reconcile/nudge banners, overview, quick actions, MoMo status, expenses and tools. Several modal/sheet flows are mounted below it (`app/(tabs)/budget.tsx`).
- **Impact:** Static source suggests a discovery and cognitive-load risk, especially during onboarding or when multiple conditions are active. This is not proof that the rendered screen is confusing.
- **Recommendation:** Walk through first budget setup, normal expense entry, overdue cycle, failed sync, deficit and rollover on small/large screens. Keep one primary next action visible and check that conditional prompts do not stack unexpectedly.

### UX-003 — Offline and queued states need device-level comprehension checks

- **Priority:** Medium; verification gap
- **Evidence:** The feature has a sync bar, pending-sync card, retry control and pull-to-sync affordance, alongside AsyncStorage-backed local mutations.
- **Impact:** Users need to distinguish “saved on this device,” “waiting to sync,” and “saved remotely” before trusting financial history.
- **Recommendation:** Verify each state with airplane mode/network recovery and screen-reader announcements; confirm errors retain a retry path and do not imply remote success prematurely.

### UX-004 — Live-import notification copy needs user validation

- **Priority:** Low; verify copy with product owner
- **Evidence:** Source follow-up on 2026-10-27 now says `1 expense added to your budget`, includes every nonzero status count including skipped, and uses a singular title for one added transaction. Focused formatter tests pass for singular, mixed and multi-status outcomes.
- **Impact:** The earlier source mismatch and skipped-count omission are addressed. Copy has not been validated with users or through Android notification delivery.
- **Recommendation:** Confirm the wording and mixed-result presentation during a device walkthrough and with the product owner.

### UX-005 — Learn showed a glossary count that did not match its data (corrected)

- **Priority:** Low
- **Evidence:** The glossary screen rendered 71 terms while Learn and its tour description hard-coded 75. The copy now reads `GLOSSARY.length`; the simulator showed 71 on both screens after refresh. The bundled glossary still meets the documented minimum of 60, but the feature comment's former 75-term target should be confirmed before content is expanded.
- **Impact:** The stale count undermined confidence in the glossary shortcut and tour.
- **Recommendation:** Keep the UI count data-derived. Add more entries only after editorial/source review if 75 is a firm product target.

### UX-006 — iOS 26 module header overlapped its first lesson after return (fixed and rechecked)

- **Priority:** Medium
- **Evidence:** During the lesson-to-module return, the expanded title and first card briefly overlapped until another scroll update. The module now uses the shared iOS 26 scroll-offset normalization, a matching expanded-header/content inset, and remounts its short lesson list at the top when refocused. On the iPhone 17 Pro simulator, the expanded title cleared the first card both on fresh entry and after returning from a lesson; scrolling down reached the compact title and Start Module action.
- **Impact:** The stale restored scroll inset no longer leaves the module title and first card overlapping in the verified iOS 26 flow.
- **Follow-up:** Recheck this route if the list or native-header inset strategy changes. The reset intentionally returns users to the module top after opening a lesson.

### UX-007 — Batch Expense save action is visually inconsistent and hard to reach

- **Priority:** Medium
- **Evidence:** User-provided iPhone 17 Pro screenshots (2026-11-25) show an empty disabled “Save All (0)” control with a green rectangular backdrop behind its rounded button, and the save action moves with the long form, leaving a large unused lower area in the native sheet. A validation message also consumes form space above the add action.
- **Impact:** The overlapping button surfaces make the disabled state look broken, and users can lose sight of the batch completion action while entering or reviewing expenses.
- **Source fix:** The batch form and draft history now scroll inside the native sheet while “Save All” remains in a fixed footer. The caller no longer overrides the disabled button’s color, avoiding a second green background layer.
- **Verification:** TypeScript, focused ESLint, full mobile Jest, and an arm64 iOS Release build pass. The candidate was installed and the Expenses route was captured, but its empty state says there is no budget cycle. Docker Supabase is unreachable and Computer Use is not exposed, so the batch sheet itself was not shown or interacted with. See [candidate evidence](evidence/2026-11-26-ios-batch-expense-layout-fix.md).
- **Follow-up:** Complete two independent visible iOS runs, then two Android regression runs, once the test account has a budget cycle and Computer Use is available.

### UX-008 — Onboarding progress indicator overlapped Skip

- **Priority:** Low
- **Evidence:** The current iPhone 17 Pro capture showed the fourth progress segment extending under the Skip action. The top row reserved 88 points while Skip itself occupied that width plus the 16-point screen inset.
- **Impact:** The overlap made the progress/navigation row look crowded and could confuse two adjacent tap targets.
- **Source fix:** Skip now uses a narrower 64/72-point width depending on screen width. Progress controls are sized into the remaining centered width, with the top-row gap and side inset included in the layout calculation. Focused tests cover 280-, 320-, and 402-point screens.
- **Verification:** The current iOS Release candidate was installed and statically captured; all four segments are visibly clear of Skip. TypeScript, focused ESLint, and all 96 Jest suites / 1,049 tests pass. No taps or animations were exercised because Computer Use is unavailable.
- **Follow-up:** Verify segment taps, slide swipes, Skip, and reduced-motion behavior in two independent visible iOS runs before Android regression checks.

### UX-009 — Scrollable card actions move with their content

- **Priority:** Informational; no defect reproduced from the supplied clip
- **Evidence:** In the user-provided 11.17-second iPhone recording, the dashboard cards and their in-card actions translate with the Home scroll view. The compact title, header actions, and tab bar remain anchored. The temporary downward shift occurs during elastic pull-to-refresh overscroll. In source, the native row is explicitly kept stationary in `components/header/IOSUnifiedHeader.tsx`; scroll progress is used for the expanded title and header surface. This is normal scroll behavior for actions owned by a card, distinct from navigation/header actions that must remain pinned.
- **Impact:** A card action moving with its card can appear to “move” if the expected distinction between page content and navigation chrome is unclear. A control that is intended to stay fixed must be owned by the header or another fixed overlay, not by the list content.
- **Recommendation:** Keep row actions with their rows and navigation actions in the pinned header. Recheck pull-to-refresh release, collapse/snap settlement, and return-to-top in two current-candidate visible iOS runs, then repeat on Android. Do not change scroll ownership based on this clip alone.
- **Verification limit:** The supplied recording is a single historical observation. Two current simulator captures verify the back-chevron appearance only; no current-candidate scroll gesture or frame-by-frame motion trace has been recorded.

### UX-010 — Announcement inbox rows collapsed to content width (fixed; interaction checks pending)

- **Priority:** Medium
- **Evidence:** The iOS inbox used `PlatformPressable`, whose iOS style reset includes `w-auto`; announcement rows did not provide an explicit width. Their cards could shrink around the icon/time and leave titles difficult to read. `app/notifications/inbox.tsx` now sets the pressable and HeroNative card to full width and removes the card's default padding for the compact row layout.
- **Impact:** Campaign titles and descriptions were clipped into a narrow column, weakening scanability and making the row appear broken.
- **Verification:** After an app restart and local route open, the iPhone 17 Pro simulator showed full-width announcement cards, title previews, timestamps, unread markers, and chevrons. See [current screenshot](evidence/2026-11-26-ios-announcements-row-width-current.png). This is a static render check; detail opening, read persistence, pagination, account switching, accessibility, and gesture checks remain open.

## 2026-11-18 iOS header and scroll walkthrough

- **Test state:** The earlier walkthrough used an empty business, “Test Catering.” In the current repeat, the iOS simulator showed “Animation Fixture Shop” from the CediWise local Supabase fixture. A read-only query found 18 income rows totaling GH₵15,420 and 18 expense rows totaling GH₵5,643, matching the displayed Business totals. No fixture rows were written during this repeat.
- **Scroll coverage:** Source search found 13 routes with `ExpandedHeader`. All 12 routes available in the tested app state were brought to their top and lower scroll endpoint and returned toward the top where a scroll range existed. The thirteenth route (Cash Flow Tool) is blocked by its false feature flag and route guard. Short/empty routes are marked as having no scroll range. Header alignment, compact title, top controls, back navigation and scroll-edge blur/fade were checked from screenshots and accessibility trees.

| Route | Scroll result |
| --- | --- |
| Home tab | Expanded left title collapsed to the compact left title; scrolled through the financial summary, Vault and Monthly activities. Tax calculator and Vault actions opened their routes; Add expense opened the half-height Batch Expense sheet and closed without saving. |
| Budget tab | Scrolled through overview, quick actions, expenses and tools; compact title stayed left and Settings stayed reachable. Returned to the top. |
| Learn tab | Scrolled from the glossary shortcut through the final module cards and returned to the expanded title. Glossary shortcut count now shows 71. |
| Business dashboard | Scrolled through tax management, VAT status, monthly summary and quick actions. New Sale and Expense opened their forms and returned without saving. |
| Business transactions | Empty transaction list had no body scroll range. Filters & sort sheet opened, expanded, and closed without changing filters. |
| VAT threshold | Content fit the viewport; no body scroll range. Back navigation worked. |
| Spending Insights | Empty state fit the viewport; no body scroll range. |
| Profile & Settings | Scrolled from profile/plan details to Tours, Logout and Delete Account, then returned to the top. Destructive/account controls were not activated. |
| Financial Glossary | Scrolled the 71-term list from 50/30/20 Rule through Vodafone Cash and returned to the top. A definition sheet opened and dismissed. |
| Learning module | Scrolled lesson list to its final lesson and Start Module action, then returned to the top. Rechecked after the fix: returning from a lesson lands at the expanded top with the title clear of the first card; lower scroll reaches the compact title and Start Module. |
| Lesson | Scrolled from lesson title/content to the final quiz action and returned. Quiz was opened without submitting answers. |
| Budget Builder calculator | Input and disclaimer fit the viewport; no body scroll range. Returned without saving. |
| Cash Flow Tool | Not opened: `SURVIVE_THE_MONTH_CASH_FLOW_UI_ENABLED` is false and the route guard keeps the feature unavailable. |

- **Hero-button coverage (source updated; device check pending):** The historical walkthrough confirmed that Home Tax & salary calculator, Savings Vault, and Add expense actions navigated through the then-current SwiftUI button adapter. The shared PlatformButton, PrimaryButton, and SecondaryButton now use HeroNative Button on iOS and Android; the iOS filter chips use the same adapter. Discovery-card and recurring-bills buttons also use these shared wrappers. SwiftUI buttons remain for native navigation chrome, menus, and the date-picker trigger. None of the HeroNative versions has been visually or interactively checked on the current candidate.
- **Expanded-header alignment:** On iOS 26 the shared header now measures the actual Skia title and subtitle line counts. Its expanded height is the 44 pt toolbar plus 36 pt per title line, 20 pt per subtitle line, a 6 pt title/subtitle gap when a subtitle exists, and an 8 pt bottom inset. A one-line title with a one-line subtitle resolves to 114 pt; title-only routes no longer reserve an empty subtitle row. All route body insets read the registered height, with a 12 pt first-content gap. Non-iOS-26 platforms retain the 164 pt fallback.
- **Header motion and snap:** The iOS 26 title, surface, and glass use the measured height and shared scroll range. The cubic ease-out reaches the compact endpoint at the same offset used by native `snapToOffsets`; body padding uses that same measured height. For the common one-line title/subtitle case, the collapse range and snap endpoint are 70 pt. These values are source-derived; the updated dynamic sizing has not yet been validated through a clean simulator collapse cycle.
- **Recording cross-check:** In the supplied screen recording around 00:35–00:38, Learn's title overlaps the Financial Glossary shortcut while the tab settles. Earlier iPhone simulator screenshots showed the expanded Learn title/subtitle clear of the glossary card; a long edge swipe reached the compact Learn title at the same toolbar baseline as Business. The title layer remains clipped to the header region, and the first-content gap is now 12 pt. The intermediate snap settlement has not been measured frame-by-frame.
- **Pixel-step limit:** The native macOS CUA scroll action rejects pixel distances. A 12 px drag on a Business card was interpreted as a tap and opened VAT Threshold; a 25 px drag produced no visible movement, while a 50 px Business drag and a long Learn edge swipe collapsed their headers. Exact one-pixel checkpoints and the new snap release behavior remain unverified through this input path.
- **Current header recheck:** After dynamic sizing hot-reloaded, the simulator showed the Learn header accessibility label over Business content, omitted the visible title/subtitle, and retained a large blank band. The same stale route mismatch persisted after the coordinator was changed to publish height-only updates. The final content-sized header and collapse cycle need a clean app reload and runtime recheck.
- **Budget header control width:** The expanded Budget screenshot showed a single circular Settings control after the hidden `InlineSyncPill` was removed from the native action array while inactive. It now matches the single-control width used by Business. The change typechecked and the narrower control was rechecked on the simulator.
- **Not covered:** VoiceOver/TalkBack, reduced motion, large text, small-screen sizing, offline/recovery, production data, and user comprehension.

## Accessibility and interaction checks still needed

- VoiceOver/TalkBack labels, focus order, modal focus return and announcement of sync/result status.
- Large text, 320–375 px widths, keyboard overlap and scrolling on iOS/Android.
- Color contrast and non-color indicators for budget health, tax comparisons and threshold states.
- Reduced-motion behavior for tours, charts and transitions.

No measured accessibility or usability score is claimed by this source review.
