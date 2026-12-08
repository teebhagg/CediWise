# iOS budget category menu source change

- **Checked:** 2026-11-26 08:03 UTC (Africa/Accra)
- **Source:** `cediwise-mobile-app/app/budget/categories.tsx`
- **Change:** The iOS Options action now uses Expo UI's SwiftUI `Menu` with native `Button` menu rows for Add new category and Manage. Android retains its existing HeroUI popover and handlers.
- **Verification:** `npx tsc --noEmit` passes. Focused ESLint reports no errors; it retains two existing unused-variable warnings in this screen (`setShowReconcileSheet`, `setShowRebalancePreview`). `git diff --check` passes for this file.
- **Limit:** No current iOS/Android build or visible Computer Use run is available, so native popup placement, VoiceOver labels, selection and Android regression remain unverified. Do not mark the control double checked until both platform runs pass on the same candidate.
