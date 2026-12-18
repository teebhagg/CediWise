# Home Screen Simplification: The "Vital Hero" Design

Documenting the redesign of the mobile app home screen to improve clarity, vitality, and minimalist aesthetics.

## Problem Statement

The current home screen is cluttered with complex salary/tax inputs and redundant overview sections, leading to a fragmented user experience. The goal is to consolidate vitals into a single, high-fidelity "Hero" component and move secondary management controls to specialized screens.

## User Experience States

### 1. Ghost State (Loading)

- **Goal**: Provide visual continuity and reduce perceived wait time.
- **Components**:
  - `VitalHeroSkeleton`: A glassmorphic shimmer card matching the `VitalHeroCard` dimensions.
  - `PulseAnimations`: Gentle alpha-shimmer on headline and segment bars.
- **Logic**: Shown while `authLoading` is true or initial data fetching is in progress.

### 2. Discovery State (Setup Pending)

- **Goal**: Encourage users to complete their profile without overwhelming them with empty data.
- **Components**:
  - `DiscoveryHeroCard`: A variation of the Hero card with an inviting message.
  - `SetupAction`: Large, vibrant button link to the Vitals Wizard (`/vitals?mode=edit`).
- **Logic**: Shown when `setupCompleted` is false.

### 3. Active State (Setup Complete)

- **Goal**: Provide an at-a-glance summary of financial health.
- **Components**:
  - `VitalHeroCard`:
    - **Net Income**: High-contrast typography (Figtree-Bold).
    - **Budget Health Bar**: Segmented horizontal bar showing Needs vs. Wants vs. Savings distribution.
    - **Recent Activities**: Top 3 latest expenses (Icon + Name + Amount).
- **Logic**: Shown when `setupCompleted` is true and data is loaded.

## Technical Changes

### Components

- **[NEW]** `VitalHeroCard.tsx`: Main container for Discovery/Active states.
- **[NEW]** `VitalHeroSkeleton.tsx`: Shimmer-based loading state.
- **[NEW]** `BudgetHealthBar.tsx`: Linear segmented bar component.
- **[MODIFY]** `HomeOverviewSection.tsx`: Potentially deprecated or merged into `VitalHeroCard`.
- **[MODIFY]** `SalaryDashboardSection.tsx`: Content moved/simplified; complex inputs moved to Vitals screen or a dedicated Salary screen.

### State Management

- Refactor `useHomeScreenState.ts` to expose cleaner state flags for the three UI states.

## Aesthetics

- **Design System**: Glassmorphism (blur-30, border-white/10).
- **Colors**: Emerald-500 (Needs/Income), Amber-500 (Wants), Sky-500 (Savings).
- **Typography**: Figtree (Weights 400, 500, 700).
- **Interactions**: Haptics on all CTA buttons.
