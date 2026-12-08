---
name: Spotlight Tour Implementation
overview: Implement an onboarding spotlight tour using react-native-spotlight-tour with two tour variants—home tour (profile, setup CTA, Learn tab, glossary, lessons) for users without profiles; budget tour for newly-created profiles. Design-consistent styling, skip option, and fluid navigation without enforced component pressing.
todos: []
isProject: false
---

# Spotlight Tour Implementation Plan

## Context Summary

- **App flow**: `index` (auth check) → `getPostAuthRoute` → `/(tabs)` or `/vitals`; vitals finish → `/(tabs)/budget`
- **User states**:
  1. **Without profile** (skipped vitals): lands on `/(tabs)` Home with `DiscoveryHeroCard` prompting "Set up profile"
  2. **Just-created profile**: lands on `/(tabs)/budget` after completing vitals wizard
- **Design tokens** (from [app/globals.css](cediwise-mobile-app/app/globals.css), [CustomTabBar](cediwise-mobile-app/components/CustomTabBar.tsx)): background `#020617`, primary `rgb(29 111 61)`, accent `#10b981` / `#22C55E`, muted `#94A3B8`, card `rgb(21 21 24)`, border `rgb(40 40 42)`, font Figtree

---

## Architecture

```mermaid
flowchart TB
    subgraph Entry ["Entry points"]
        HomeTab["Home tab (no profile)"]
        BudgetTab["Budget tab (just created)"]
    end

    subgraph TourProvider ["TourContext + SpotlightTourProvider"]
        HomeSteps["Home tour steps"]
        BudgetSteps["Budget tour steps"]
        CediTourBox["CediTourBox - styled UI"]
    end

    subgraph Storage ["AsyncStorage"]
        TourKeys["@cediwise_tour_home_seen, @cediwise_tour_budget_seen"]
    end

    HomeTab -->|"setupCompleted=false, tour not seen"| HomeSteps
    BudgetTab -->|"?tour=budget or first visit post-vitals"| BudgetSteps
    HomeSteps --> CediTourBox
    BudgetSteps --> CediTourBox
    CediTourBox -->|"onStop / Skip"| TourKeys
```



---

## 1. Add Dependency and Types

- Add `react-native-spotlight-tour` (v4) to [package.json](cediwise-mobile-app/package.json); `react-native-svg` is already present
- No native rebuild needed; library is pure JS + Reanimated

---

## 2. Tour Storage Utility

Create `utils/tourStorage.ts`:

- `readTourSeen(userId: string, tourId: 'home' | 'budget'): Promise<boolean>`
- `writeTourSeen(userId: string, tourId: 'home' | 'budget'): Promise<void>`
- Keys: `@cediwise_tour_home_seen:${userId}`, `@cediwise_tour_budget_seen:${userId}`

---

## 3. CediTourBox Component

Create `components/tour/CediTourBox.tsx` – a styled wrapper around `TourBox` from the library:

- **Background**: `#151518` (card), border `rgb(40 40 42)`, radius `2.25rem` (matches `--radius`)
- **Title**: `#ffffff`, Figtree-Medium, 18px
- **Body text**: `#94A3B8` (slate-400), Figtree-Regular, 15px
- **Next button**: primary `#1d6f3d`, text white; min touch 48dp
- **Back button**: ghost/muted style, 48dp touch target
- **Skip button**: `showPause={true}`, `pauseText="Skip"`, `pauseStyle` – subtle text link `#94A3B8`, right-aligned
- **Props**: `title`, `children` (body), `backText`, `nextText`, spread `{...props}` from render

---

## 4. Tour Context and Provider

Create `contexts/TourContext.tsx`:

- `TourContext`: `{ startHomeTour, startBudgetTour, hasSeenHomeTour, hasSeenBudgetTour }`
- `TourProvider` wraps children and:
  - Wraps content in `SpotlightTourProvider` with:
    - `overlayColor="#020617"`
    - `overlayOpacity={0.65}`
    - `onBackdropPress="continue"` (tap overlay advances; no enforced pressing)
    - `motion="fade"` (fluid)
    - `floatingProps`: `middleware: [offset(10), shift(), flip()]`, `placement: "bottom"`
    - `onStop`: persist tour completion via `writeTourSeen`
  - Manages two step arrays: `homeTourSteps`, `budgetTourSteps`
  - Exposes `startHomeTour()` and `startBudgetTour()` via context
  - Loads `hasSeenHomeTour`, `hasSeenBudgetTour` from AsyncStorage on mount (userId from auth)

---

## 5. Tour Step Definitions

**Home tour** (for users without profile on Home tab):


| Step | AttachStep target                        | Message                                                                |
| ---- | ---------------------------------------- | ---------------------------------------------------------------------- |
| 0    | Profile avatar (header)                  | "Your profile lives here. Tap anytime to edit."                        |
| 1    | DiscoveryHeroCard / "Set up profile" CTA | "Start here to add income and budget prefs for personalized insights." |
| 2    | Learn tab icon (tab bar)                 | "Explore lessons and glossary here—no profile needed."                 |
| 3    | Glossary shortcut card (Learn screen)    | "Browse Ghana-specific glossary terms A–Z."  |
| 4    | Modules / lessons section (Learn screen) | "Take lessons on budgeting, saving, and more. Tap a module to start."  |
| 5    | Tab bar                                  | "Switch between Home, Budget, Learn, and Invest anytime."              |


**Navigation during tour**: Use TourStep `before` on step 3 to call `router.replace('/(tabs)/literacy')` and await a short delay (e.g. 400ms) so the Learn screen mounts before the spotlight attaches to the Glossary card.

**Budget tour** (for just-created profile on Budget tab):


| Step | AttachStep target                   | Message                                                       |
| ---- | ----------------------------------- | ------------------------------------------------------------- |
| 0    | Budget overview / main content area | "Your budget overview. Track needs, wants, and savings here." |
| 1    | Quick actions or primary CTA        | "Record expenses and manage your cycle from here."            |
| 2    | Tab bar (Budget icon)               | "Return here anytime to check your budget."                   |


Use `floatingProps` per step for placement (e.g. `placement: "top"` when spotlight is in lower half).

---

## 6. AttachStep Integration in Screens

**[app/(tabs)/index.tsx](cediwise-mobile-app/app/(tabs)/index.tsx)** (Home):

- Wrap profile `Pressable` in `AttachStep index={0}` when `!setupCompleted`
- Wrap `DiscoveryHeroCard` in `AttachStep index={1}` when `!setupCompleted`
- Tab bar is in [CustomTabBar](cediwise-mobile-app/components/CustomTabBar.tsx) – either pass tour step index via context or use a ref-based attach; preferable: wrap the Home tab icon container in `AttachStep index={2}` from within tab layout using a shared tour step index prop

**AttachStep placement strategy**:

- `(tabs)/index.tsx`: `AttachStep index={0}` (avatar), `AttachStep index={1}` (DiscoveryHeroCard)
- `(tabs)/_layout.tsx`: `CustomTabBar` needs AttachSteps for Learn tab icon (step 2) and tab bar (step 5). Either pass AttachStep wrappers into CustomTabBar via a ref/callback pattern, or render CustomTabBar with tour-aware wrappers around individual tab icons. The library’s AttachStep wraps a single component; the tab bar can expose tour step refs or we wrap each tab’s pressable in AttachStep when the tour is for home.
- `(tabs)/literacy.tsx`: `AttachStep index={3}` (Glossary Pressable), `AttachStep index={4}` (Modules header or first ModuleCard container). Both only visible when Learn tab is active; step 3’s `before` ensures we navigate to Learn before showing.

**Tab layout complexity**: `SpotlightTourProvider` needs to wrap the entire tab navigator so `AttachStep` children can live in different screens. Provider goes in `(tabs)/_layout.tsx` around `TabLayoutContent`.

---

## 7. Tour Trigger Logic

**Home tour**:

- When `(tabs)/index.tsx` mounts: if `!setupCompleted && !hasSeenHomeTour && user?.id`, call `startHomeTour()` after a short delay (e.g. 500ms) to allow layout
- Use `useEffect` + `useTourContext`
- Step 3 uses TourStep `before` to call `router.replace('/(tabs)/literacy')` and await ~400ms so the Learn screen mounts before spotlight attaches to Glossary and Modules

**Budget tour**:

- Vitals finish: change `router.replace("/(tabs)/budget")` to `router.replace("/(tabs)/budget?tour=budget")` in [app/vitals/index.tsx](cediwise-mobile-app/app/vitals/index.tsx) (handleFinish)
- In `(tabs)/budget.tsx`: on mount, if `searchParams.tour === 'budget'` and `!hasSeenBudgetTour`, call `startBudgetTour()` after layout
- Mark tour seen in `onStop` (handled by TourProvider)

---

## 8. Provider Wiring

- Add `TourProvider` inside `(tabs)/_layout.tsx`, wrapping `TabLayoutContent`, so it has access to `useAuth` / `userId`
- Add `SpotlightTourProvider` inside `TourProvider` (TourProvider owns steps and start/stop, SpotlightTourProvider is the library primitive)
- Actually: `TourProvider` will wrap `SpotlightTourProvider` and inject the step config; `TourProvider` needs the auth context to read userId for storage

Layout order: `UpdateCheckProvider` > `TourProvider` (uses `useAuth`) > `SpotlightTourProvider` (steps from TourProvider) > `Tabs` with `CustomTabBar`

---

## 9. File Summary


| File                              | Action                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| `package.json`                    | Add `react-native-spotlight-tour`                                                             |
| `utils/tourStorage.ts`            | New – read/write tour seen                                                                    |
| `components/tour/CediTourBox.tsx` | New – styled TourBox                                                                          |
| `contexts/TourContext.tsx`        | New – TourProvider, SpotlightTourProvider, step config, start/stop                            |
| `app/(tabs)/_layout.tsx`          | Wrap with TourProvider; add AttachStep for Learn tab icon (step 2) and tab bar (step 5)       |
| `app/(tabs)/index.tsx`            | AttachStep 0 (avatar), 1 (DiscoveryHeroCard); trigger home tour                               |
| `app/(tabs)/literacy.tsx`         | AttachStep 3 (Glossary card), 4 (Modules/lessons section); conditional when `!setupCompleted` |
| `app/(tabs)/budget.tsx`           | AttachStep 0, 1; trigger budget tour when `?tour=budget`                                      |
| `app/vitals/index.tsx`            | Add `?tour=budget` to `router.replace("/(tabs)/budget")`                                      |


---

## 10. Design and UX Checklist

- **Skip**: TourBox `showPause={true}`, `pauseText="Skip"`, calls `stop()` → persists seen
- **No enforced pressing**: `onBackdropPress="continue"`
- **Colors**: overlay `#020617`, tooltip bg `#151518`, primary `#1d6f3d`, muted `#94A3B8`
- **Touch targets**: 48dp for Skip, Back, Next
- **Fluid**: `motion="fade"`, `offset(10)`, strategic placement via `floatingProps`
- **Simple and catchy**: Short copy; home tour ~6 steps (profile → setup → Learn → glossary → lessons → tabs); budget tour ~3 steps

