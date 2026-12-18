# iOS Unified Native Headers and Shared Button Morphs

**Status:** User-approved design; pending spec review and implementation planning.  
**Last reviewed:** 2026-11-17  
**Scope:** CediWise mobile app, iOS only.

## Revision (Last reviewed: 2026-11-27, observation from source and iPhone 17 Pro simulator)

- On iOS 26+, navigation-bar controls are now native `UIBarButtonItem`s (`components/header/nativeHeaderItems.tsx`, via Expo Router header items), not SwiftUI buttons in custom header views. Only two looks exist: clear glass, and green prominent glass for primary actions, in its own bubble.
- The bar has no custom background or blur effect, so iOS draws its own progressive scroll-edge blur. The masked blur is used only behind the header bottom slot (and before iOS 26).
- Sheet close buttons, standalone back buttons and header filter chips use Expo UI SwiftUI `Button` with `glass` / `glassProminent`.
- Cards use `components/Card.tsx` (HeroUI Native `Surface`, 24px radius) with `tone` and `padding`. Screen gutter is 20pt.
- Green header buttons are SwiftUI buttons with black content (UIKit draws white on prominent items). Header button text is weight 400. Scroll bars start at the header base.
- Not verified: iOS below 26, physical devices, Android.

## Goal

Give every app screen and presented sheet that has a header one consistent iOS header surface. Render every header control with Expo UI's native SwiftUI `Button`. On iOS 26 and later, animate corresponding leading and trailing header buttons between pushed screens with a shared-geometry morph. Present all iOS bottom sheets through Expo UI's SwiftUI `BottomSheet`. Keep the Expo Router route stack and its back gestures.

The tab bar and Android header implementation stay as they are. The existing native iOS bottom-sheet presentations stay in place.

## Current source evidence

- `app/_layout.tsx` owns the root Expo Router `Stack` inside `AppShell`. Root routes hide their native headers; `CediWiseHeader.tsx` enables a native-stack header for eligible nested stack routes and renders custom headers for other cases.
- `StandardHeader` and `ExpandedHeader` are used across feature routes. Other top-of-screen header controls are implemented separately, including the home and budget screen headers.
- `components/common/CustomBottomSheet.tsx` selects Expo UI's SwiftUI `BottomSheet` on iOS and a React Native sheet on Android. `components/AppDialog.tsx` also uses Expo UI's SwiftUI `BottomSheet` on iOS. Their sheet contents are hosted React Native views.
- Two additional sheet paths need migration: the SME filter/sort page sheet in `app/(sme)/transactions.tsx`, whose header action is “Done”, and the custom bottom-anchored modal in `components/features/vitals/Steps.tsx`, whose header action is a close icon. Neither has an Expo UI bottom-sheet presentation on iOS today. Other centered/transient dialogs without a header or bottom-sheet presentation are outside this migration.
- No Expo Router `presentation: 'modal'` route option is present in the current source. Presented React Native modals and sheets still have their own visual layer; the coordinator must not rely on its root sibling being visible above them.
- The installed `@expo/ui` version is `57.0.26`. Its local SwiftUI API exposes `Button`, `Namespace`, `matchedGeometryEffect`, and iOS 26 `glass` button styling. It does not expose SwiftUI's `matchedTransitionSource` or `navigationTransition` APIs. This design uses `matchedGeometryEffect` inside a persistent shared header host rather than relying on an Expo Router screen transition to coordinate separate SwiftUI hosts.
- Existing relevant files are modified in the working tree. Implementation must preserve those edits and build on the current versions.

## Approved architecture

### Persistent iOS header coordinator

Add an iOS-only header coordinator at the `AppShell` level, outside the Expo Router `Stack`. The coordinator owns the active header configuration and a persistent SwiftUI `Host`. The visible header is a sibling above the route stack, so route content receives the remaining space and does not draw a second navigation bar.

On iOS, hide the Expo Router native navigation bar for routes managed by the coordinator. Keep the Expo Router stack, route registration, and native interactive back gesture. The coordinator's leading back button calls the route's existing back behavior, including any custom `onPress` behavior. Android continues using current header rendering and stack options.

Each screen registers a header configuration keyed by its navigation route key while focused. Registrations also carry navigator identity and an instance token. The coordinator recursively reads the active leaf route key from root navigation state and selects only that exact registration; if no registration exists, it hides the root header. Cleanup removes a registration only when both its route key and instance token still match, so an outgoing screen cannot clear an incoming screen's header. A configuration contains:

- Visibility and route identity.
- A compact title and optional collapsed title.
- A leading control and an ordered list of trailing controls.
- Optional bottom-slot content and height.
- Optional expanded title, subtitle, and scroll progress for collapsing headers.

If an active route has no registration, or registers no header, the coordinator hides its root header rather than retaining stale controls. This prevents old titles and actions from remaining visible during auth, full-screen, or other headerless routes.

### Expo UI header controls

Represent header controls with a typed descriptor rather than arbitrary interactive React Native nodes. Each descriptor provides a stable slot or shared-transition identifier, an accessible label, a system symbol or non-interactive custom label content, an action, and disabled state where needed. Render it as an Expo UI SwiftUI `Button` inside the persistent host. Use 44-point hit targets and retain current haptic behavior.

Use native SF Symbols for controls that have a direct system equivalent. Custom non-interactive content such as an avatar can remain a React Native child hosted inside the native SwiftUI button. Interactive behavior must be owned by the Expo UI `Button`, not a nested React Native `Pressable`.

On iOS 26 and later, use the Expo UI glass button style for header controls. On earlier iOS versions, use a supported non-glass native button style with the same layout and accessible labels.

### Shared button morph

Keep one SwiftUI `Namespace` alive in the persistent header host. The source/destination contract is explicit: buttons share a morph only when they have the same unique `morphId`. Reordered actions continue matching by `morphId`; duplicates within either header are treated as unmatched; controls with no `morphId` crossfade. The leading back control uses a shared navigation-leading identity across routes. Trailing buttons receive a shared identity only when they represent the same intended action across those routes.

Subscribe through the focused screen's native-stack navigation prop to `transitionStart`, `transitionEnd`, and `gestureCancel`; the installed Expo Router native-stack event types expose these events. On `transitionStart`, read the active leaf route key and load its registered config as the incoming state while retaining the previous config. If the destination has not registered yet, wait for its registration before starting the morph. At `transitionEnd`, discard the outgoing config. For a closing transition, reverse source/destination roles. On `gestureCancel`, discard the attempted destination and restore the active source config. Scope each event by navigator identity and target route key so nested stacks cannot finalize each other's transitions. Tab switches and route replacements without a stack transition update the header with a crossfade.

Enable the shared-geometry morph on iOS 26 and later. On earlier iOS versions, keep the same unified header and Expo UI buttons with the platform's ordinary route transition. The coordinator listens to native-stack `transitionStart`, `transitionEnd`, and `gestureCancel` events through a per-navigator transition adapter supplied by route registrations. A gesture cancellation restores the source config without leaving duplicate or stale buttons. The adapter keys events to navigator and route keys so a nested stack cannot finalize a transition owned by another navigator.

### Existing scroll headers and one-off headers

Update `StandardHeader` and `ExpandedHeader` to register with the coordinator on iOS rather than drawing a separate bar. Preserve their current public behavior on Android.

For expanded headers, keep the large title, subtitle, and scrollable page content in the owning screen. Register the compact title and scroll value with the coordinator so the persistent header can respond to the same collapse progress. Keep optional search or other bottom-slot content associated with the active header and preserve its measured/reserved height.

Migrate one-off top-of-screen headers, including the home and budget headers, to the same registration and control APIs. Screen-specific title and summary content may remain in the screen body when it is part of the expanded layout; its header actions must be rendered through the shared Expo UI button system.

Screen content must not reserve the header height twice. Routes that previously used a custom in-flow header must be adjusted to account for the sibling root header. Full-screen routes that do not currently show a header remain full-screen.

### Presented headers and bottom sheets

The root header is rendered above the Expo Router stack and is not assumed to cover a separately presented native modal. Presented content that has a header renders the same Expo UI header-button renderer inside that presentation's own layer. Modal-local actions use native buttons; sheet-local close controls do not participate in route-to-route morphs. Preserve labels such as the SME filter sheet's “Done” action when migrating it to the common presentation.

Retain Expo UI's existing iOS `BottomSheet` presentation in `CustomBottomSheet` and `AppDialog`. Migrate the SME filter/sort page sheet and the Vitals bottom-anchored form sheet to `CustomBottomSheet`'s iOS native path. Preserve each flow's controlled visibility, content, dismissal callbacks, and close action label. The common sheet's native close button accepts a presentation-specific label so “Done” remains “Done” in the SME filter flow. Replace the Vitals custom pan-dismiss gesture with the system sheet drag interaction. Preserve keyboard access to focused inputs and the visible save/confirm actions when the sheet resizes.

Keep React Native sheet content inside the existing `RNHostView` boundary. Use the shared native Expo UI button behavior for sheet header dismissal controls. Keep the existing non-sheet React Native modal paths on Android; do not change centered transient overlays such as the billing-sync spinner or country picker.

No other dialog actions or in-sheet content controls are part of the header-button migration.

## Interaction and accessibility requirements

- Every displayed header button has an accessibility label that describes its action; icon-only controls remain understandable to VoiceOver.
- Header controls retain at least a 44-point interactive area and their current action semantics.
- The active route owns the header configuration. Focus changes, nested navigators, tab switches, screen replacement, and interactive back cancellation must not leave stale titles or actions.
- A sheet dismissal button closes the sheet through the existing controlled/uncontrolled state contract. System drag dismissal continues updating that state.
- A presentation-local header remains visible above its sheet or modal content even when the root header is underneath the presentation.
- Existing route titles, custom back handlers, action order, scroll-collapse behavior, and bottom-slot content remain functionally equivalent.

## Scope boundaries

Included:

- All iOS screen headers, including native-stack headers, custom tab-screen headers, expanded/collapsing headers, and one-off top-of-screen header actions.
- Header back, profile, settings, and other screen actions.
- Dismiss controls in the headers of the existing native bottom sheets.
- iOS Expo UI bottom-sheet conversion for the SME filter/sort sheet and Vitals bottom-anchored form sheet.
- iOS 26+ shared geometry morphs and pre-iOS 26 fallback styling.

Excluded:

- Android header or bottom-sheet behavior.
- The tab bar and non-header controls in screen bodies.
- Replacing Expo Router or migrating entire screen contents to SwiftUI.
- Changing existing sheet content or controlled visibility semantics. The two migrated surfaces adopt Expo UI's native sheet drag behavior and detents appropriate to their current content; do not remove actions or reduce keyboard access.

## Acceptance criteria

1. On iOS, every in-scope route header is rendered through the persistent coordinator; no route displays both the coordinator and an Expo Router native bar.
2. Every in-scope header control, including the sheet close control, is an Expo UI SwiftUI `Button`; Android controls remain on their current implementation.
3. On the iOS 26.3.1 iPhone 17 Pro simulator, pushing and popping representative routes visibly morphs controls with matching `morphId`s. Reordered controls remain paired by ID, duplicate IDs do not animate, and unmatched controls crossfade. Interactive back cancellation leaves the correct source header visible.
4. Headerless routes, root routes, tab changes, and nested stacks show the correct title, actions, visibility, and screen spacing without stale configuration or duplicate top padding.
5. Expanded headers preserve title/subtitle behavior, collapse progress, and optional bottom slots.
6. Every in-scope iOS bottom sheet, including the SME filter/sort and Vitals form sheet, presents through Expo UI's SwiftUI `BottomSheet`. They retain their content, visible action availability during keyboard presentation, and controlled dismissal behavior. Android sheet behavior is unchanged.
7. Presented sheet/modal headers render in their presentation layer and do not depend on the root header being above the native presentation.
8. Header controls retain action semantics, haptics where already present, and VoiceOver labels.
9. No automated tests are added or run for this work. Verification uses the opened iOS simulator for UI behavior and the mobile app's TypeScript check for static integration errors.

## Manual verification plan

Use the opened iPhone 17 Pro simulator on iOS 26.3.1 to inspect:

- A root screen to a nested screen, then push, tap back, swipe back, and cancel a swipe-back gesture.
- A route with multiple trailing actions and a route with an expanded/collapsing header.
- A tab switch and a headerless full-screen route.
- A native bottom sheet opened by its trigger, dismissed by its header button, dismissed by a swipe, and exercised with keyboard-aware content.
- The SME filter/sort sheet and the Vitals bottom-anchored form sheet on iOS; verify the native sheet presentation, title/close button, keyboard state, and system drag dismissal.
- VoiceOver labels and minimum header-button hit areas.

Run the mobile app's TypeScript check after the implementation. Do not infer production or older-iOS runtime behavior from this simulator session.

## Known risks and mitigations

- Moving route headers outside individual stack screens can cause duplicate padding or title jumps. Migrate header registration and content spacing together, and verify each header style on the simulator.
- Nested navigators and interactive pops can change focus at different points in a transition. Select by the deepest active route, scope events by navigator and route keys, retain both configs until transition completion, and handle cancellation explicitly.
- Native presentations cover the root header sibling. Render modal-local header controls within the presentation rather than assuming the root header overlays the sheet.
- Migrating the Vitals form sheet to SwiftUI changes its custom pan gesture to the system drag interaction. Preserve keyboard and action access during detent changes.
- The SME page sheet's “Done” action must remain visible and keep its current behavior when represented as a native sheet header close action.
- Some current action elements use arbitrary React Native content. Migrate interactive behavior into the outer Expo UI `Button`; keep only non-interactive display content as hosted React Native children.
- iOS versions below 26 cannot use the glass style or the requested morph. Use the same Expo UI buttons and header layout with ordinary transitions on those versions.
- The shared morph is implemented with Expo UI's `matchedGeometryEffect`, not Apple's `navigationTransition` API. Verify the visual transition in the requested iOS 26 simulator before extending the pattern across every route.

## Documentation and references

- Expo UI SwiftUI components and `Host`: https://docs.expo.dev/versions/v57.0.0/sdk/ui/swift-ui/
- Expo UI SwiftUI button: https://docs.expo.dev/versions/v57.0.0/sdk/ui/swift-ui/button/
- Expo UI SwiftUI modifiers: https://docs.expo.dev/versions/v57.0.0/sdk/ui/swift-ui/modifiers/
- Expo UI SwiftUI bottom sheet: https://docs.expo.dev/versions/v57.0.0/sdk/ui/swift-ui/bottomsheet/
- Apple SwiftUI matched geometry: https://developer.apple.com/documentation/swiftui/view/matchedgeometryeffect(id:in:properties:anchor:issource:)
