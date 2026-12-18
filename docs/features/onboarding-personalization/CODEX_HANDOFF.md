# Codex handoff: onboarding

Written 2026-12-05 (moved from item 21 of the expense management handoff). Scope: `cediwise-mobile-app/`. Read `CURRENT_STATE.md` and `IMPLEMENTATION_PLAN.md` beside this file.

**Read first:** `AGENTS.md`, then sections 0 (hard rules), blocker protocol, preflight, 1-4 (environment, agents, skills, UI rules including "State transitions" and "Plain language and clarity") and 7-9 (cautions, completion rules, notes) of `docs/features/expense-management/CODEX_HANDOFF.md`. They apply here unchanged. "Section 4" below means that file's section 4. Item and scenario IDs keep their original numbers.

**Start** only when the owner says so. Do not run this alongside another agent editing the same checkout and screens.

**Depends on** item 21 (pricing screen). The owner decisions there apply: no payment method for the trial; the approved refund and cancel wording; show "Cancel anytime" only once item 22 passes.

## Work order

### Item 21 (onboarding part): plans and free trial step
    - **In onboarding (owner requirement, 2026-12-05):** today the flow is welcome (`app/onboarding.tsx`) → video demos (`components/onboarding/VideoDemoCarousel.tsx`) → `/auth`, with no plan or price information. Add a "Plans and your free trial" step before sign-up, built from the same pricing components and catalog as the pricing screen (item 21, `docs/features/subscriptions-billing/CODEX_HANDOFF.md`) (no copied prices or text).
      - Say what a new user gets now: the trial length, that it starts when they sign up (confirm where the server issues it), that no payment method is needed to start it (owner decision), and what they keep on Free when it ends.
      - Summarise each plan, its price, monthly or quarterly, and Mobile Money or Card, with a "See full details" link to the pricing screen.
      - The main action stays "Start free trial" or "Continue". No payment in onboarding; nothing is charged or selected from this step.
      - Skippable, back works, and it is shown once. A returning user who skips onboarding can still reach the pricing screen.
      - If the catalog is offline or fails, show the trial and plan features with "Prices load when you're online", never a wrong or blank price.
      - Animated entry and transitions per section 4; plain language per section 4.
    - Tests first, then device check on iOS and Android.

## Test scenarios

| ID | Setup → action → expected |
| --- | --- |
| E21f | Fresh install → onboarding shows the plans and trial step before sign-up: back, skip, kill and relaunch (shown once), offline (no wrong price), "See full details" opens the pricing screen, nothing charged |
| E21g | A non-technical tester reads the onboarding plans step, then explains back the trial length, what happens after, the prices and how to pay → recorded answers match the server rules |

## UI passes
Apply items 19 (state transitions) and 20 (plain language) from the expense handoff to all onboarding screens, not only the plans step (ledger rows `G-onboarding-personalization`, `H-onboarding-personalization`).
