# Tour Feature — Implementation Plan

**Date:** 2026-02-28  
**Status:** Implemented  
**Based on:** Tour feature audit

---

## Phase 1: Critical Fixes (P0–P1)

### 1.1 Guard Budget Tour Against Missing Zones (P0)

**Goal:** Prevent budget tour from advancing to steps whose zones are unmounted or hidden.

**Changes:**

- `contexts/TourContext.tsx`: Add logic to skip or delay budget tour if target zones don't exist.
- `app/(tabs)/budget.tsx`: Compute `tourZonesReady` (e.g. `!budget.isLoading && !showPostVitalsSkeleton && derived.cycleIsSet && derived.hasIncomeSources`); only start budget tour when ready. If not ready within ~3s, skip tour and mark seen.
- Optionally: Add `onTourStepNotFound` handler in TourContext to safely skip or end tour when advancing to a missing step.

---

### 1.2 Fix Home-Setup Copy for New Users (P1)

**Goal:** Ensure home-setup step copy matches the content (Discovery vs VitalHero).

**Changes:**

- `app/(tabs)/index.tsx`: When `!setupCompleted`, use Discovery copy ("Add income and budget prefs to get personalized insights."). When `setupCompleted`, use VitalHero copy ("Your financial overview at a glance.").
- Either split TourZone content or pass `setupCompleted` and render conditional copy.

---

### 1.3 Mitigate Reanimated Shared Value Warning (P1)

**Goal:** Remove or reduce the "reading shared value during render" warning from react-native-lumen.

**Status:** Documented as known issue. react-native-lumen reads `isScrolling.value` in `onLayout` useCallback deps; fix requires patching the dependency (e.g. `patch-package`) or upstream fix.

**Options:**

1. **If react-native-lumen is maintained by you:** Fix `onLayout` in TourZone to avoid reading `isScrolling.value` on JS thread (e.g. use `useDerivedValue` + `useAnimatedReaction` or move check into worklet).
2. **If it's a dependency:** Fork and patch, or file an upstream issue. Use `patch-package` if needed.
3. **Workaround:** Document as known issue; low priority if performance is acceptable.

---

## Phase 2: Design System (P2)

### 2.1 Introduce Tour Design Tokens

**Goal:** Replace hardcoded colors and magic numbers with design tokens.

**Changes:**

- Create `constants/tourTokens.ts`: `tourCardBackground`, `tourCardBorder`, `tourTitleColor`, `tourBodyColor`, `tourPrimaryButton`, `tourPrimaryButtonDisabled`, `tourSkipColor`, `tourZoneBorder`, `tourCardRadius`, `tourCardOffsetX`.
- `components/tour/CediTourCard.tsx`: Use tokens instead of hardcoded values.
- `contexts/TourContext.tsx`: Use token for zone border color.
- Replace `translateX: -35` with `tourCardOffsetX`.

---

### 2.2 Accessibility Improvements (P2)

**Goal:** Improve screen reader and motion accessibility.

**Changes:**

- `components/tour/CediTourCard.tsx`: Add `accessibilityState={{ disabled: completed === false }}` on Next button; add `accessibilityHint` for Back, Skip, Next.
- Optionally: Respect `reduceMotion` and skip/simplify tour animations.

---

## Phase 3: Architecture & Polish (P3)

### 3.1 Introduce TourDefinition Model

**Goal:** Make tour structure explicit and easier to maintain.

**Changes:**

- Create `types/tour.ts`: `TourDefinition`, `TourStep`, `TourBoundary`.
- Create `constants/tourSteps.ts`: `HOME_TOUR_STEPS`, `BUDGET_TOUR_STEPS`, `STEPS_ORDER`.
- Refactor `contexts/TourContext.tsx` to use `TourDefinition`; move "last step" / "end tour" logic into step metadata.

---

### 3.2 Add Error Boundary for Tour

**Goal:** Prevent full app crash when Lumen or tour logic fails.

**Changes:**

- Create `components/tour/TourErrorBoundary.tsx`: Catch errors, log, fallback to "Tour unavailable" or hide tour UI.
- Wrap `TourProvider` (or tour overlay) with `TourErrorBoundary`.
- Optionally: Add escape hatch to disable tour in settings if it keeps failing.

---

### 3.3 Extract Magic Numbers

**Goal:** Replace remaining magic numbers with named constants.

**Changes:**

- `constants/tourTokens.ts`: Add `TOUR_START_DELAY_MS = 500`, `TOUR_CARD_OFFSET_X = -35`.
- `contexts/TourContext.tsx`: Replace `setTimeout(..., 500)` and `translateX: -35` with constants.

---

## Implementation Order

| Step | Task                           | Phase | Est.    |
| ---- | ------------------------------ | ----- | ------- |
| 1    | Budget tour guards             | 1.1   | 2–3 hrs |
| 2    | Home-setup copy fix            | 1.2   | ~30 min |
| 3    | Reanimated fix (if applicable) | 1.3   | 1–2 hrs |
| 4    | Tour design tokens             | 2.1   | 1–2 hrs |
| 5    | Accessibility improvements     | 2.2   | 1 hr    |
| 6    | TourDefinition model           | 3.1   | 2–3 hrs |
| 7    | Tour error boundary            | 3.2   | 1 hr    |
| 8    | Extract magic numbers          | 3.3   | ~30 min |

---

## Success Criteria

- [ ] Budget tour never advances when target zones are missing.
- [ ] home-setup copy matches content (Discovery vs VitalHero).
- [ ] Tour uses design tokens for colors/radii/offsets.
- [ ] Buttons have `accessibilityState` and `accessibilityHint`.
- [ ] Tour structure driven by `TourDefinition`.
- [ ] Tour wrapped in error boundary with safe fallback.
- [ ] Reanimated warning removed or documented (if feasible).
