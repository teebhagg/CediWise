# Computer Use continuation: Expenses on both platforms

**Observed:** 2026-11-26, 08:50–09:07 UTC (Africa/Accra)  
**Purpose:** Continue the required iOS-first visual and interaction checks after the user opened the emulator.  
**Devices:** iPhone 17 Pro Simulator, iOS 26.3.1; Pixel 9 Pro API 36 emulator (`emulator-5554`).  
**App/build identity:** Mobile package reports 0.3.2. The iOS simulator was using the local development server; native build number was not recaptured. The Android installed build identity was not recaptured.  
**Account/data:** Local `cediwise-dev` fixture account. No test expense was saved in this continuation.

## iOS observations

- Opened Home → Expenses through the app UI. The screen showed the standard compact `Expenses` title, separate chevron/calendar/plus controls, and filter chips below the title row. The visible header surface continued through the chips; no separate divider line was visible in the screenshot.
- The initial Expenses view showed **70 expenses · ₵1,706.65**. Tapping **Needs** changed the visible state to **40 expenses · ₵1,015.30**. This is one transition in one visit, not two independent verification runs.
- Opened an existing fixture expense for editing. The half-height sheet showed a grabber, `Edit Expense`, bucket controls, a category pop-up, amount and note fields, and an Update action. Closed with the exposed sheet `Cancel` accessibility action. No values were changed or submitted.
- A prior unsaved scratch batch entry was discarded through the app's explicit **Discard drafts** choice. It was never saved.
- The Expenses plus menu had previously been implemented as a nested accessory. It is now represented directly as a native SwiftUI header menu spec so the menu and its choices belong to the native header control. The edited source passed `npx tsc --noEmit` and targeted ESLint. The current header menu could not be reopened for device verification after this source change.

## Android observations

- Android Studio showed the Pixel 9 Pro emulator on Expenses, with the compact header, Back label, separate calendar and plus buttons, filter chips, and a long fixture list.
- The plus menu visibly contained **Single Expense** and **Batch Expense**. The **Log Expense** screen was then visible with Needs/Wants/Savings, QA categories, Amount, Note, and Save. No amount or note was entered and nothing was saved.
- This is one visible pass only. Batch entry, native date picker, system Back, gesture dismissal, and a second restored-state run remain unverified in this continuation.

## Computer Use limits and follow-up

- iOS `app.drag` and `app.scroll` returned `AXError.cannotComplete`; tapping the Expenses plus by coordinate also returned `AXError.cannotComplete`. `cua.getState()` timed out, while direct iOS app observation and semantic taps worked intermittently.
- Android Studio's accessibility tree did not expose controls inside the emulator view. Coordinate taps returned `windowNotFoundAtPosition(...)`. A final window action reported: “The Mac is locked and automatic unlock could not unlock it.”
- Screenshots were returned inline by Computer Use and are preserved in the task transcript; no local screenshot files were written. Do not count an observation as a gesture pass.
- The header-menu source change requires fresh iOS UI passes. Resume with iOS first when Computer Use can reliably deliver gestures; then complete the two Android runs. Do not mark any affected row Double checked until four current-candidate passes have evidence.
