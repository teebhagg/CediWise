Track 3: Recompute Engine

Date: 2026-04-08
Status: Draft
Scope: cediwise-mobile-app

Overview
- This track introduces a dedicated recompute engine that applies budget personalization changes on load, after vitals data has been persisted and remote data is available.
- Goal: ensure budgets reflect latest user preferences without breaking existing budgets, avoid surprising budget swings, and provide a safe rollback path.

Problem
- Previously, budget personalization was written but not consistently recomputed on load, risking stale allocations when users re-open the app.
- We need deterministic rules for when to recompute: new users, users with updated preferences, or users who skip onboarding.

Approaches (2-3 options)
- Approach A: Auto-Apply on Load (default)
  - Recompute automatically if there is no active budget cycle and preferences exist.
  - Pros: UX is frictionless; budgets updated immediately.
  - Cons: Potential budget changes without explicit consent; require rollback.
- Approach B: Prompt on Load
  - Recompute and present a consent dialog to apply changes.
  - Pros: User consent; builds trust.
  - Cons: Friction; potential prompt fatigue.
- Approach C: Hybrid Threshold
  - Recompute in background; auto-apply only if delta exceeds a threshold; otherwise prompt.
  - Pros: Balance between stability and personalization.
  - Cons: Implementation complexity.

Recommended: Approach B (Prompt on Load) with a hidden flag to enable Auto-Apply for early pilots.

Architecture
- Budget Recompute Engine: input is ProfileVitals + budget state; output is a delta (need/want/savings) or an applied new allocation.
- Wiring: On app load after vitals are loaded, check gating rules; if eligible, present prompt or auto-apply per policy.
- Data Mutation: Persist new allocations via upsert_profile with updated needs_pct/wants_pct/savings_pct, plus profile_version bump as needed.

Data Flows
- Input: ProfileVitals (life_stage, income_frequency, spending_style, financial_priority, dependents_count, profile_version) + current budget cycle state
- Step 1: If eligible (no active cycle or allowed by policy), run computeIntelligentAllocation(profileVitals)
- Step 2: If Approach A: apply; If Approach B: show consent prompt; If Approach C: apply only if delta > threshold or user consents
- Step 3: Persist and seed budget categories; update budget cycle state
- Step 4: Telemetry and rollback hooks on failure

Edge Cases & Safeguards
- If user logs out during recompute, do not persist changes.
- If remote fetch fails, fallback to cached vitals and existing budget.
- If delta is tiny, require explicit consent before applying.
- Avoid race conditions with onboarding flow (Track 2).

Testing & Validation
- Unit tests for recompute logic (various life_stage/spending_style/financial_priority cases)
- Integration tests for gating rules and mutation payloads
- E2E tests for onboarding path including 3-screen flow and the preview step

Rollout & Governance
- Feature flag for recompute engine; telemetry to measure delta magnitude and adoption
- Admin override to disable recomputes if needed

Success Criteria
- Recompute path triggers under safe conditions and yields correct allocations
- Users see a non-disruptive prompt or auto-apply according to policy
- No regression in existing budget flows

Implementation Notes
- The engine should consider only non-destructive changes by default; large deltas require explicit consent
- Ensure data integrity: all writes are atomic and wrapped with proper error handling

Would you like me to implement Track 3 with Approach B (Prompt on Load) as the default and add a feature flag to test Auto-Apply in a controlled rollout? 
