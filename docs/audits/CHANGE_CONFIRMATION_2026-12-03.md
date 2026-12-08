# Change confirmation with screenshots

Last reviewed: 2026-12-03. Local Docker database only. Paths are relative to this folder.

## Changes with screenshot evidence

### Budget totals stay hidden after saving

Seen on screen, both platforms (debug build). Single totals owner added afterwards: seen on iOS only. (before (iOS), after (Android))

<img src="evidence/e2e-2026-12-02/ios-budget-totals-hidden.png" width="240" alt="ios-budget-totals-hidden"> <img src="evidence/e2e-2026-12-02/android-totals-after-save.png" width="240" alt="android-totals-after-save">

### Back / swipe returned to sign-in

Android seen on screen. iOS swipe-back checked live; no after screenshot. (before, after)

<img src="evidence/e2e-2026-12-02/signin-after-android-back.png" width="240" alt="signin-after-android-back"> <img src="evidence/e2e-2026-12-02/android-after-back-fixed.png" width="240" alt="android-after-back-fixed">

### Expenses header overlap

Seen on screen, both platforms. (before, after)

<img src="evidence/e2e-2026-12-02/ios-expenses-overlap.png" width="240" alt="ios-expenses-overlap"> <img src="evidence/e2e-2026-12-02/ios-expenses-fixed.png" width="240" alt="ios-expenses-fixed">

### Expenses redesign: HeroUI search, Expo UI chips, icons, pinned Export

Seen on screen, both platforms. (after)

<img src="evidence/e2e-2026-12-02/ios-expenses-buttons.png" width="240" alt="ios-expenses-buttons"> <img src="evidence/e2e-2026-12-02/android-expenses-compact.png" width="240" alt="android-expenses-compact">

### Onboarding stepper removed

Android screenshots; not captured on iOS. (after)

<img src="evidence/e2e-2026-12-02/android-intro-no-stepper.png" width="240" alt="android-intro-no-stepper"> <img src="evidence/e2e-2026-12-02/android-name-no-stepper.png" width="240" alt="android-name-no-stepper"> <img src="evidence/e2e-2026-12-02/android-setup-no-outer-stepper.png" width="240" alt="android-setup-no-outer-stepper">

### Tax notice has card corners

Seen on screen, iOS only. (after)

<img src="evidence/e2e-2026-12-02/ios-tax-notice-card.png" width="240" alt="ios-tax-notice-card">

### iOS budget setup header overlap

Checked live on iOS; no after screenshot. (before)

<img src="evidence/e2e-2026-12-02/ios-budget-setup-header-overlap.png" width="240" alt="ios-budget-setup-header-overlap">

## Changes WITHOUT screenshot evidence

| Change | How it was checked |
| --- | --- |
| Pull-to-refresh hint hides when the list scrolls | Typecheck and tests only |
| Offline queue flush and Expenses reload on reconnect | Typecheck and tests only |
| Plain AI error, empty-name message, plurals, pending count refresh | Typecheck and tests; tax-notice wording seen above |
| Migration `20261130120112` index removed | Applied locally; 36 database tests passed |
| Two failing tests fixed | Jest 1607/1607 at the time |

## Still open from the E2E audit

VAT counted in SME net profit (owner decision); lesson verification line shown to users (owner decision); slow save spinner; slow totals under load (cause in the freezes not identified).

## Feature improvement plans: NOT completed

Counts are checkboxes in each `IMPLEMENTATION_PLAN.md`. They show what the documents record, not a fresh verification. This session did not implement plan items.

| Feature | Recommendations | Tasks ticked | Tasks open |
| --- | --- | --- | --- |
| account-settings-support | 3 | 0 | 42 |
| admin-communications | 5 | 23 | 19 |
| admin-learning-tax | 6 | 0 | 22 |
| admin-operations | 5 | 8 | 10 |
| ai-assistance | 4 | 0 | 16 |
| authentication | 4 | 3 | 20 |
| budget-tracking | 12 | 2 | 38 |
| debt-management | 6 | 14 | 8 |
| expense-management | 5 | 5 | 11 |
| financial-literacy | 6 | 18 | 4 |
| home-overview | 3 | 10 | 3 |
| investment-tbill | 5 | 6 | 10 |
| momo-import | 5 | 0 | 20 |
| notifications-reminders | 4 | 5 | 9 |
| onboarding-personalization | 4 | 13 | 5 |
| salary-and-tax | 5 | 0 | 16 |
| savings-vault | 5 | 6 | 2 |
| server-managed-mobile-configuration | 7 | 26 | 8 |
| sme-ledger | 9 | 22 | 11 |
| spending-insights-cash-flow | 4 | 0 | 14 |
| subscriptions-billing | 15 | 38 | 8 |
| web-marketing | 3 | 0 | 12 |
| web-services | 3 | 3 | 9 |
| **Total** | 128 | 202 | 317 |
