# iOS Unified Native Headers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render all iOS screen and sheet header controls with Expo UI SwiftUI buttons, unify route headers in a persistent host, morph matching controls on iOS 26+, and use Expo UI native bottom sheets.

**Architecture:** Keep Expo Router's native stack and swipe-back, but add a persistent iOS header coordinator as a sibling to the stack. Route headers register typed action configurations; a single Expo UI host renders the active header and retains source/destination configurations through native-stack transitions. Reuse Expo UI BottomSheet for existing and migrated sheet presentations; keep Android rendering and sheet paths unchanged.

**Tech Stack:** Expo Router 57, React Native 0.86, `@expo/ui` 57.0.26 SwiftUI `Host`/`Button`/`Namespace`/`matchedGeometryEffect`/`BottomSheet`, React Navigation native-stack transition events, React Native Reanimated scroll values.

**Spec:** `docs/superpowers/specs/2026-11-17-ios-unified-native-headers-design.md`

## Global Constraints

- Scope is iOS only; Android headers, Android sheets, and the tab bar retain current behavior.
- On iOS, the root coordinator is the only route-header surface; retain Expo Router routes and native swipe-back.
- Every displayed iOS header control is an Expo UI SwiftUI `Button` with a descriptive accessibility label and at least a 44-point hit area.
- Match source and destination controls only by unique `morphId`; duplicate IDs are unmatched, and controls without an ID crossfade.
- Use Expo UI's glass button style and shared-geometry morphs on iOS 26+; use ordinary Expo UI button styling and route transitions on earlier iOS.
- Preserve route titles, control order/actions, haptics, expanded-header collapse behavior, measured bottom slots, sheet dismissal semantics, and keyboard access.
- Sheet-local controls render inside their presentation layer and do not morph with route controls.
- Do not add or run automated tests; run the mobile app TypeScript check and verify UI behavior in the opened iPhone 17 Pro iOS 26.3.1 simulator.
- Do not stage, commit, or push. Preserve existing worktree changes.

## File Map

- Create `cediwise-mobile-app/components/header/headerTypes.ts` for typed route/header/button descriptors and stable action identity rules.
- Create `cediwise-mobile-app/components/header/IOSHeaderButton.tsx` for the SwiftUI button renderer, accessibility, hit-area, haptics, glass fallback, and optional shared-geometry identity.
- Create `cediwise-mobile-app/components/header/IOSUnifiedHeader.tsx` for the persistent SwiftUI host and route transition rendering.
- Create `cediwise-mobile-app/contexts/IOSHeaderCoordinatorContext.tsx` for identity-safe route registrations, active leaf selection, transition lifecycle, and config updates.
- Modify `cediwise-mobile-app/app/_layout.tsx` to place the iOS header coordinator and stack as siblings and hide managed native-stack headers only on iOS.
- Modify `cediwise-mobile-app/components/CediWiseHeader.tsx` and `BackButton.tsx` to register standard/expanded route headers on iOS and preserve current Android behavior.
- Modify live header call sites under `cediwise-mobile-app/app/` and live one-off header components under `cediwise-mobile-app/components/` to supply typed descriptors and account for the sibling header's reserved height.
- Modify `cediwise-mobile-app/components/common/CustomBottomSheet.tsx` and `cediwise-mobile-app/components/AppDialog.tsx` to render native sheet header dismissal controls through the shared Expo UI button primitive, with customizable labels.
- Modify `cediwise-mobile-app/app/(sme)/transactions.tsx` and `cediwise-mobile-app/components/features/vitals/Steps.tsx` to use `CustomBottomSheet` on iOS while retaining Android presentation behavior.

---

### Task 1: Define native header contracts and button primitive

**Files:**
- Create: `cediwise-mobile-app/components/header/headerTypes.ts`
- Create: `cediwise-mobile-app/components/header/IOSHeaderButton.tsx`
- Inspect: `cediwise-mobile-app/node_modules/@expo/ui/build/swift-ui/` for installed Button, Namespace, and matchedGeometryEffect prop types.
- Modify: `cediwise-mobile-app/components/BackButton.tsx`

**Interfaces:**
- `HeaderButtonSpec` contains `id`, optional `morphId`, `accessibilityLabel`, optional `systemImage`, optional non-interactive `content`, `onPress`, optional `disabled`, and optional `haptic`.
- `ScreenHeaderConfig` contains `routeKey`, `navigatorKey`, `instanceToken`, `visible`, `title`, optional `collapsedTitle`, optional `leading`, ordered `actions`, optional `bottom`/`bottomHeight`, and optional expanded-title/scroll-progress fields.
- `IOSHeaderButton` receives a `HeaderButtonSpec`, a stable SwiftUI namespace, and whether iOS 26 styling is available; it renders an Expo UI `Button` with a 44-point minimum target.
- Back controls preserve custom callbacks and native-stack back behavior through the coordinator's injected `onPress` callback.

- [ ] Inspect the locally installed Expo UI declaration and examples for `Button`, `Namespace`, `matchedGeometryEffect`, and `buttonStyle('glass')`; use only the installed signatures.
- [ ] Add the typed descriptors without changing existing route actions yet.
- [ ] Implement the iOS button renderer with SF Symbol support, a hosted non-interactive content slot, accessibility labels, disabled behavior, stable IDs, haptics, and iOS-version-specific style.
- [ ] Adapt the iOS BackButton path to expose its accessible label, icon, and callback as a descriptor while keeping the Android component intact.
- [ ] Confirm in source that interactive children are not nested inside the Expo UI button.

### Task 2: Add persistent coordinator and transition-aware host

**Files:**
- Create: `cediwise-mobile-app/contexts/IOSHeaderCoordinatorContext.tsx`
- Create: `cediwise-mobile-app/components/header/IOSUnifiedHeader.tsx`
- Modify: `cediwise-mobile-app/app/_layout.tsx`

**Interfaces:**
- Context method `registerHeader(config): () => void` stores a registration by route key and instance token; cleanup only removes the matching instance.
- Context method `updateHeader(routeKey, instanceToken, patch): void` updates scroll progress/bottom content without replacing another route's registration.
- The coordinator selects the deepest focused route registration, tracks native-stack `transitionStart`, `transitionEnd`, and `gestureCancel` by navigator and target route keys, and exposes source/destination configs to the single persistent host.
- `IOSUnifiedHeader` owns one SwiftUI `Namespace` for its lifetime and renders both transition configs until completion; matching is keyed by unique `morphId` and leading-back identity.

- [ ] Implement the registration store with monotonically unique instance tokens and idempotent unregister/update operations.
- [ ] Read the active leaf route from navigation state and ignore registrations owned by inactive nested navigators.
- [ ] Subscribe transition adapters to `transitionStart`, `transitionEnd`, and `gestureCancel`; defer a morph until the incoming route has registered; scope cleanup by navigator and route keys.
- [ ] Implement gesture-cancel restoration and crossfade fallback for tab changes/replacements without a native-stack transition.
- [ ] Render the persistent `Host`/`Namespace` once, with source and destination configs retained during morphs and hidden when the active route has no header.
- [ ] Place provider, `Stack`, and persistent header in the iOS-only root layout branch; preserve the current Android root layout and root route options.
- [ ] Set route stack `headerShown: false` on iOS for routes managed by the coordinator while preserving Android's current options.

### Task 3: Move standard, expanded, and one-off route headers into the coordinator

**Files:**
- Modify: `cediwise-mobile-app/components/CediWiseHeader.tsx`
- Modify: live routes found by `rg -l 'StandardHeader|ExpandedHeader|CediWiseHeader' cediwise-mobile-app/app`
- Modify: live one-off headers including `cediwise-mobile-app/components/features/ai/AIUnifiedChatPanel.tsx`, `cediwise-mobile-app/components/templates/chat-v1/header.tsx`, `cediwise-mobile-app/components/features/vitals/AISuggestionsScreen.tsx`, and any referenced home/budget screen header components.
- Modify: affected route body spacing where former in-flow headers are removed.

**Interfaces:**
- `StandardHeader` and `ExpandedHeader` keep their public prop behavior on Android; on iOS they register a `ScreenHeaderConfig` and render only screen-owned expanded title/body content.
- Header action arrays are converted to `HeaderButtonSpec[]`, preserving their original order, labels, callback semantics, and haptics.
- Shared IDs are assigned only to equivalent actions. At minimum, the budget tab/settings navigation control pair uses `morphId: "budget-settings"`; unrelated actions receive distinct/no morph IDs.
- Expanded-header scroll updates use `updateHeader` so collapse progress reaches the persistent host without changing screen body ownership.

- [ ] Inventory every live `StandardHeader`, `ExpandedHeader`, custom top header, and standalone `BackButton` in app screens; omit unreferenced components from migration.
- [ ] Convert `CediWiseHeader` so route registrations include route key, navigator key, instance token, title, back action, actions, and bottom-slot configuration.
- [ ] Convert tab-screen and feature-screen header actions to descriptors; preserve confirmation dialogs, analytics, navigation, and haptic callbacks.
- [ ] Convert live one-off headers to the registration/button API and leave non-header body actions unchanged.
- [ ] Move or reserve former in-flow header height exactly once so lists/forms begin beneath the root header; keep full-screen routes headerless.
- [ ] Preserve `ExpandedHeader` title/subtitle and collapse progress; route bottom-slot content and its measured height through the registration.
- [ ] Search every remaining iOS header implementation and confirm it does not render an RN `Pressable`/`Touchable`/`Button` as an interactive header control.

### Task 4: Use native Expo UI buttons for sheet headers and migrate two sheet surfaces

**Files:**
- Modify: `cediwise-mobile-app/components/common/CustomBottomSheet.tsx`
- Modify: `cediwise-mobile-app/components/AppDialog.tsx`
- Modify: `cediwise-mobile-app/app/(sme)/transactions.tsx`
- Modify: `cediwise-mobile-app/components/features/vitals/Steps.tsx`

**Interfaces:**
- `CustomBottomSheet` accepts an optional presentation-local `closeAccessibilityLabel` defaulting to its current close label; the close action uses the Expo UI button renderer on iOS.
- `AppDialog` uses the same iOS Expo UI button primitive for any displayed sheet header dismiss action while preserving Android behavior.
- The SME filter sheet passes label `Done`, keeps controlled visibility and its existing filter/sort content, and renders through `CustomBottomSheet` on iOS.
- The Vitals recurring-expense form uses `CustomBottomSheet` on iOS with its existing title, close callback, content, and system drag-to-dismiss; Android retains its current modal/gesture path.

- [ ] Add a native Expo UI close button inside each existing iOS Expo UI sheet header, with accessible labels and minimum hit targets.
- [ ] Preserve `CustomBottomSheet` controlled/uncontrolled visibility callbacks and keyboard resizing behavior.
- [ ] Replace the SME `pageSheet` presentation with `CustomBottomSheet` for iOS and retain the “Done” label; keep its existing Android page-sheet path.
- [ ] Replace the Vitals iOS bottom-anchored custom modal/pan gesture with `CustomBottomSheet`; keep the Android modal implementation.
- [ ] Confirm existing headerless/centered transient overlays and non-header sheet body controls remain outside this change.

### Task 5: Type-check and verify on the opened iOS simulator

**Files:**
- Review the complete diff for this task; do not alter unrelated dirty files.

**Interfaces:**
- No new tests are added or run. Static verification uses the mobile app TypeScript compiler; UI verification uses the already-open iPhone 17 Pro simulator on iOS 26.3.1.

- [ ] Run `npx tsc --noEmit` from `cediwise-mobile-app` and fix errors introduced by these changes without rewriting unrelated type errors.
- [ ] Reload the app in the open simulator; inspect a root-to-nested push, tap back, swipe-back, and canceled swipe-back for paired shared-button morphs and correct final header state.
- [ ] Inspect a multi-action route, a collapsing header, a tab change, and a headerless route for title/action/spacing correctness.
- [ ] Open, button-dismiss, swipe-dismiss, and focus keyboard content in an existing Expo UI sheet; repeat for SME filters and the Vitals form sheet.
- [ ] Confirm the sheet-local button labels and accessible names, and check that a 44-point button target remains in source styles.
- [ ] Review `git diff --` only for the files changed by this task; verify unrelated worktree edits remain untouched and nothing is staged.

## Self-review

- Spec coverage: coordinator and transition lifecycle are Task 2; all route headers and spacing are Task 3; header buttons and morph IDs are Tasks 1–3; existing and migrated native sheets are Task 4; simulator and TypeScript evidence are Task 5.
- Placeholder scan: no `TBD`, `TODO`, or deferred implementation steps are present.
- Type consistency: the descriptor/config fields and coordinator registration/update signatures are defined in Tasks 1–2 and reused by Tasks 3–4.
