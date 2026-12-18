# CW-MOB-02 — Onboarding and personalization improvements

**Last reviewed:** 2026-11-26  
**Evidence basis:** [Current state](CURRENT_STATE.md), onboarding/vitals screens, routing and stores. Product specs were not treated as approved acceptance criteria.

## A. Fix existing defects

### A1. Make onboarding layout respond to live dimensions and accessibility text scaling — P2

- **Evidence:** Source was updated on 2026-11-26 to use `useWindowDimensions`, adapt the hero for increased font scale, scale line height, and allow scrolling to the legal links and primary action. Simulator screenshots cover a standard iPhone 17 Pro state only; large-text, compact-device, rotation, and visible interaction acceptance remain unverified. See the [onboarding source review](../../audits/evidence/2026-11-26-ios-onboarding-layout-source-review.md).
- **User benefit:** Avoids clipped hero copy/buttons on small, split-screen or large-text layouts.
- **Approach:** Use live window dimensions and respect Dynamic Type/font scale; keep scroll content and primary action reachable as the keyboard/safe area changes.
- **Complexity:** S.
- **Dependencies:** Expo Image/Reanimated layout and supported orientation policy.
- **Risks:** Larger text may change composition; preserve visual hierarchy without truncation.
- **Test strategy:** 320/375 px widths, large accessibility font sizes, landscape/tablet if supported, reduced motion and screenshot review.
- **Priority:** P2.

### A2. Distinguish incomplete, skipped and failed personalization persistence — P2

- **Evidence:** onboardingState and profile-vitals use local cache plus remote writes; current state is used for route decisions and remote failure may leave cache authoritative. Exact interrupted-save recovery is unverified. Relevant source: `cediwise-mobile-app/app/onboarding.tsx`.
- **User benefit:** Users avoid being routed past unfinished setup or forced to repeat completed steps.
- **Approach:** Make state transitions explicit and idempotent, keep a pending-save indicator, and offer resume/retry when remote persistence failed.
- **Complexity:** M.
- **Dependencies:** Auth routing, profile_vitals/onboarding rows, budget bootstrap and account-switch cleanup.
- **Risks:** Cross-device state may override newer local preferences if timestamps are not authoritative.
- **Test strategy:** First login, partial completion, app kill during save, offline login, second device and logout/account switch integration scenarios.
- **Priority:** P2.

## B. Refine existing capabilities and workflows

### B1. Reduce first-session steps and show setup progress — P2

- **Evidence:** Welcome, demo, auth/name, notification gate, vitals, budget bootstrap and tour are separate routes/states (app/onboarding.tsx, app/onboarding-demos.tsx, utils/authRouting.ts, app/vitals/). Source path: `cediwise-mobile-app/app/onboarding.tsx`.
- **User benefit:** Makes the path to the first useful budget understandable and reduces repeated prompts.
- **Approach:** Present a short progress model with required/optional steps, explicit skip/resume actions and a completion summary; defer nonessential permission asks until value is demonstrated.
- **Complexity:** M.
- **Dependencies:** Product decision on required fields; notification permission policy and tour state.
- **Risks:** Compressing consent or financial questions may lower comprehension/data quality.
- **Test strategy:** Moderated first-time-user walkthrough and automated route/state transitions for each skip/resume branch.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Preview how personalization affects the budget before applying — P3

- **Evidence:** Vitals and useBudgetPreferenceBootstrap connect preferences to budget setup; existing source does not establish a clear before/after review step. Relevant source: `cediwise-mobile-app/app/onboarding.tsx`.
- **User benefit:** Users understand and can correct suggested category allocations before they become the active plan.
- **Approach:** Add a preview with editable allocations and a clear apply action; make changes reversible and explain whether income/tax assumptions were used.
- **Complexity:** M.
- **Dependencies:** Budget template/bootstrap model and salary/tax configuration.
- **Risks:** Preview figures can be misleading if source income or tax config is stale.
- **Test strategy:** Calculation fixtures plus onboarding integration tests for apply, edit, skip and resume.
- **Priority:** P3.

## Requirements to resolve

- Which vitals are required versus optional, and can a user skip all personalization?
- Does dismissing the tour count as completion, and how can it be restarted?
- Should preference changes reallocate an existing budget automatically or only on user approval?
- Which step must be persisted before a user can safely reach Home?

