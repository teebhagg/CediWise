# Feature CW-MOB-03 — Home overview

**Last reviewed:** 2026-12-02

**Smart tip (2027-01-01, local source):** free accounts see one tip from `hooks/useSmartTip.ts` when no other Home prompt is showing. Paid plans see theirs on Budget.
**Status:** Main authenticated tab is present and composes profile, budget, onboarding, MoMo, inbox, connectivity, and feedback state.

## 1. Purpose and problem solved

**Verified:** Gives users a summary and entry point into budgeting, recent transactions, savings, learning/discovery, notifications, and profile actions.

## 2. Target user and expected outcome

**Inferred:** Returning personal-finance users should see the next useful action and their current budget context without navigating into every feature.

## 3. Current capabilities and journey

**Verified:** The Home tab loads profile/budget state, derives active cycle totals and recent expenses, exposes pull-to-refresh, routes “see all” to Expenses, shows setup prompts when vitals/budget are incomplete, and includes announcement unread count, connectivity banner, optional vault/vitals/discovery/activity cards, MoMo status/intro, and periodic feedback prompt.

## 4. Screens, components, hooks, state, and persistence

- Screen: `cediwise-mobile-app/app/(tabs)/(home)/index.tsx`.
- Composition: `components/features/home/DiscoveryHeroCard.tsx`, `MonthlyActivitiesCard.tsx`, `VaultHeroCard.tsx`, `VitalHeroCard.tsx`, `VitalHeroSkeleton.tsx`, `useHomeScreenState.ts`.
- State: budget, profile-vitals, notification inbox, tour, connectivity, update checks, MoMo tracking, feedback prompt; data comes from Supabase and the domain stores.

## 5. Rules, validation, calculations, and edge cases

**Verified:** The home state helper selects the most recent cycle for summary data, computes recent expenses from that cycle, and derives tax/income summary from budget income. Onboarding tours are gated by onboarding status and loaded screen zones. **Needs Validation:** visibility rules for each conditional card and stale/partial data combinations.

## 6. Loading, empty, success, error, and offline states

**Verified:** Home has skeleton/loading states, first-budget setup guidance, an offline banner, pull-to-refresh, and an expense modal. **Needs Validation:** which budget, profile and Vault partial failures appear as stale data versus empty cards.

**Implementation, 2026-11-28:** Home identifies an unavailable or potentially outdated unread count and offers an inbox-only retry; the badge is scoped to the signed-in user. Budget local-load and remote-hydration failures, profile refresh failures, and Vault refresh failures are now exposed with targeted retry actions. Known values remain visible on remote failure, account switches clear prior-user data, and missing budget/Vault summaries no longer display as zero. Focused tests pass. Earlier iOS normal Home and expense-sheet interactions were observed without failure injection. An earlier Android attempt encountered a black/reconnecting emulator; the later Pixel 9 Pro API 36.0 offline check and confirmed inbox retry recovery are recorded below.

**Android A1 verification, 2026-11-28:** On Pixel 9 Pro API 36.0, Home rendered cached budget totals while airplane mode was enabled and showed the Offline indicator plus an inbox “Updates couldn't refresh” message with “Try again.” A Home pull-to-refresh surfaced a fetch-failed toast; visible budget values remained populated rather than becoming zero. After restoring network, tapping the inbox retry cleared the error card and left the unread badge visible. This confirms Android offline presentation, value retention, and inbox retry recovery for the observed state; it does not confirm all per-domain failure paths. A tax-configuration sync error toast also appeared on initial launch; its cause was not investigated here.

**iOS large-text accessibility check, 2026-11-28:** On iPhone 17 Pro / iOS 26.3.1, increasing text size exposed clipping in the budget metric row, budget-health labels, Add expense label, and Savings Vault text. A second simulator run confirmed that summary metrics and health labels now stack, and that the Vault description/badge and Monthly activities content fit when scrolled into view. Follow-up review found that the simulator text-size setting had remained elevated; it was reduced and the Home screenshot now shows normal text. The Add expense action now uses the layout-preserving Pressable; its plus and caption appear centered together at normal text. A large-text screenshot of the corrected action and domain-specific failure/retry behavior remain unverified.

**Updated Android build, 2026-11-28:** Pixel 9 Pro API 36.0 built and installed the updated app successfully. The updated Home rendered with the expected budget/Vault data and action rows. At font scale 1.3, the budget figures, health labels, calculator action, Add expense label and Vault title remained visible; the font scale was restored to 1.0. A development warning toast about a React state update before mount also appeared during startup; it came through the ExpoRoot warning path and was not traced in this Home layout pass. The earlier offline/reconnect result above was collected before this latest shared-button sizing change.

**C1 source slice, 2026-11-28:** Home can show the count and total of locally available budget transactions created since the previous Home visit, scoped to the signed-in account, with a link to Expenses. The visit boundary is local AsyncStorage state; this changes no financial records and needs no schema migration. First visit, unavailable visit storage, and an empty interval suppress the card. Sync outcomes, cycle changes, and unread product updates are not included. Automated scenarios and simulator/emulator verification are pending and are grouped into the complete integration pass after A, B, and C are implemented.

**Home verification update, 2026-12-01:** Focused Home/A1 tests pass (9 suites, 76 tests), focused ESLint and mobile TypeScript pass, and the iOS and Android development builds succeed. Local Supabase REST responds HTTP 200 on loopback and the configured LAN host. On iPhone 17 Pro / iOS 26.3.1, the rebuilt app displayed the authenticated local account, budget values and recent QA LOAD transactions. A prior session showed the “Since your last visit” summary (5 expenses, ₵110.80); the current visit marker has advanced, so the summary-card action was not directly verified. Add expense opened with amount/category/note/date fields and was closed without saving; its plus and label appear centered at normal text size. On Pixel 9 Pro API 36.0, the rebuilt app launched to first-run budget setup with a stored QA account and no configured budget. No financial transaction was entered or saved. Full mobile Jest passed 1,486/1,488 tests; the two failures are in non-Home feature files and recorded in IMPLEMENTATION_PLAN.md. `VitalHeroCard` now uses the shared platform Pressable; the architecture test still reports eight controls in other feature files. Remaining device/integration gates are listed in IMPLEMENTATION_PLAN.md.

**Final Home verification update, 2026-12-01:** On Pixel 9 Pro API 36.0, local Supabase returned HTTP 200 and the emulator could connect to the host gateway. Add expense opened at full height at normal text; at font scale 1.3 the footer actions stacked and stayed visible. Offline Profile and Vault warnings appeared; after restoring connectivity, tapping each retry cleared its warning. A synthetic local ₵0.01 expense appeared in “Since your last visit”; tapping the card opened Expenses and displayed that row. The QA row was deleted and its exact database count returned to zero. The emulator font scale is restored to 1.0. Budget history totals remained unavailable after an interrupted offline refresh, so successful budget retry recovery is still unverified.

**Home prompt-order update, 2026-12-02:** “What’s new” now appears first in the Home prompt stack. The reminder opt-in waits until “What’s new” is dismissed or snoozed, and also waits for feedback/MoMo prompts and routine recovery blockers to clear. On iPhone 17 Pro / iOS 26.3.1, the “Import MoMo expenses” What's New card appeared first; selecting “Remind me later” removed it and displayed the expense-reminder card at the top. Focused prompt-priority tests pass (9/9), ESLint and TypeScript pass. This verifies the sequential display path on the simulator; broader B1 prompt-combination E2E/review remains tracked in the plan.

**What's New and tour verification, 2026-12-02:** On iPhone 17 Pro / iOS 26.3.1, the Home card/reminder sequence was confirmed, and “Not now” closed the reminder without either prompt returning during the session. The personalized tour was reset on the synthetic `local-ocr-test` account and exercised from Home through its recent-activity step, then through Budget overview, category tools, and spending. On Android Pixel 9 Pro API 36.0, the same Home → Budget tour completed through its snapshot, recent-activity, budget-overview, categories, and spending steps; the final Finish closed the overlay. Back/Next/Finish behavior, highlighted targets and readable tooltip copy were visually checked. A stale active-run reference is now cleared when the dev-only tour reset is used. Five focused guide/onboarding suites pass (26 tests), TypeScript passes, and focused ESLint passes for guide UI/storage files. A regression test covers concurrent initial-display and snooze metadata writes. The What's New “See how” action was not tapped on-device; its labeled callback and route contract are covered by component/source tests. Device-level combinations with feedback/MoMo and the fresh full-route standards/spec review remain open. The existing TourContext ESLint check still flags two setState-in-effect errors and one dependency warning.

The iPhone 17 Pro / iOS 26.3.1 simulator relaunched into Home, but its current QA account shows first-run budget setup and a profile-stale warning. Tapping profile retry left the warning visible. Recent app logs show the development client trying port 8082 while Metro listens on 8081; iOS retry recovery was not confirmed. The implementation plan tracks this separately from healthy local Supabase availability. C1.2a’s returning-account link is now verified on Android; broader C1.4 cross-feature E2E/review and B1.4 device prompt-collision/review gates remain open.

## 7. Dependencies and integrations

Depends on Budget, Onboarding, MoMo, Vault, Notification inbox, feedback capture, update checking, connectivity, PostHog, and Expo Router.

## 8. Limitations and confusing flows

The screen has many conditional cards, banners, tours, feedback prompts, and modals. **Inferred:** Several prompts may compete for attention during setup or a sync problem; source alone cannot establish that the rendered hierarchy is confusing. The overview’s financial correctness inherits budget hydration and tax configuration limits.

## 9. Confirmed defects and unverified failure modes

- **Source changed, 2026-11-28:** Home waits for the signed-in account's budget load, shows unavailable instead of zero for missing budget totals, and provides a local budget retry after a read failure. The store retains the last loaded state and queue on failure, clears them on account switch, and rejects corrupt saved state or queue instead of treating it as empty. Focused failure tests pass; the error and retry UI have not been exercised on a device.
- **Needs Validation:** The latest iOS render did show cached data while remote calls failed, but device-side recovery/reconnect was not exercised because the simulator backend was unreachable. Android likewise showed the no-budget setup state without a configured budget account.

## 10. Performance, accessibility, security, and testability

**Needs Validation:** Home's prompt and visit-summary policy now have deterministic utility tests. A full screen-reader/focus-order and large-text Add expense review remain outstanding. The full mobile suite has two failures (one shared native-control architecture check and one offline subscription-cache expectation); neither is a new Home-specific test failure.

## 11. Missing capabilities and requirements to confirm

Confirm the primary Home action for users with a complete budget, priority ordering for simultaneous alerts, whether empty dashboard cards should be hidden or offer setup actions, and the freshness timestamp users need to trust totals.

## 12. Proposed improvements

- **Quick wins:** Define card visibility/priority rules and document what refresh confirms.
- **Medium effort:** Add scenarios for first run, no transactions, overdue cycle, offline queue, unread announcement, and simultaneous prompts.
- **Substantial:** Introduce a user-validated dashboard information hierarchy with explicit freshness and recovery states.

## Source map

`cediwise-mobile-app/app/(tabs)/(home)/index.tsx`; `components/features/home/useHomeScreenState.ts`; `components/features/home/`; `stores/budgetStore.ts`; `stores/notificationsStore.ts`; `hooks/useConnectivity.ts`; `contexts/TourContext.tsx`.
