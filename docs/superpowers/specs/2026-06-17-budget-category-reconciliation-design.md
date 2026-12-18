# Budget Category Reconciliation – Design Spec

**Date:** 2026-06-17  
**Status:** Draft — decisions locked, ready for implementation plan  
**Scope:** CediWise mobile app — vitals onboarding, `setupBudget`, Categories screen, allocation guardrails  
**Approach:** Option A (obligation-first envelopes) + selective C (minimal seeding), with flexibility within take-home pay and persistent clarity

---

## 1. Executive Summary

New users completing vitals can land with **category limits that exceed take-home pay** even though AI suggestions appeared valid. Root cause: validation checks a **subset** of selected AI lines, while `setupBudget` seeds a **full default category list** and `computeWeightedCategoryLimits` **does not cap** fixed amounts when they exceed a bucket envelope.

This spec defines:

1. **Generation-time normalization** so no account persists an over-net or over-bucket plan.
2. **Minimal category seeding** — only user-selected lines plus optional catch-alls.
3. **Ambient reconciliation UI** on the Categories screen (per-bucket bars, take-home ceiling).
4. **One-time post-setup reconcile** for users already in a bad state.
5. **Preservation** of existing edit-time `AllocationExceededModal` guardrails.
6. **User-controlled enforcement** — Strict (block over-net saves) vs Flexible (warn + acknowledge).

**Non-goals:** LLM-based auto-balance; auto-creating debt from planning overrun; forcing 100% allocation of take-home on day one; legacy data backfill migration; silent auto-fix of existing limits.

---

## 2. Problem Statement

### 2.1 Observed failure

After creating a new account and completing the personalized vitals profile, category limit totals can exceed net salary before the user edits anything.

### 2.2 Root causes (code-backed)

| # | Cause | Location |
|---|--------|----------|
| 1 | AI apply gate validates **selected** category/recurring totals vs income, not the **final** seeded budget | `AISuggestionsScreen.tsx` |
| 2 | `setupBudget({ seedCategories: true })` creates **9 Needs + ~5 Wants + Savings** regardless of AI selection | `useBudget.ts` → `seedCategories()` |
| 3 | AI categories become **fixed amounts** + **custom limits** that bypass bucket caps | `vitals/index.tsx` → `setupBudget` |
| 4 | `computeWeightedCategoryLimits` sets fixed amounts even when `fixedTotal > bucketTotal` (remainder clamps to 0; overflow remains) | `category-weights.ts` |
| 5 | No post-setup assertion that `Σ limits ≤ takeHome` or per-bucket `Σ ≤ envelope` | `setupBudget`, `budgetRecalc.ts` |
| 6 | Reconcile UI missing on Categories screen; warnings only on **edit** | `categories.tsx`, `allocationExceeded.ts` |

### 2.2 User impact

- **Awareness:** User cannot tell if their plan fits take-home without manual math.
- **Trust:** App generated the broken plan; user blames product, not themselves.
- **Motivation:** Problem is structural (awareness + ability), not just willingness to edit.

### 2.3 Jobs to be done

> When I finish setting up my budget, I want to know my category plan fits my take-home pay so I don't discover I'm planning to overspend before the month starts.

> When one bucket is over, I want to see **where** and fix it **my way** (trim categories or adjust my Needs/Wants/Savings split) without silent changes.

---

## 3. Design Principles

| Principle | Meaning |
|-----------|---------|
| **Take-home is the ceiling** | `getMonthlyNetIncome()` (labeled "Take-home pay" in UI) is the hard planning limit. |
| **Obligations first** | Rent, utilities, debt, tithe, recurring-fixed lines are protected; discretionary lines absorb trims. |
| **Seed what matters** | Only user-selected + recurring-linked categories; one optional catch-all per bucket. |
| **Unassigned is OK** | `takeHome − Σ limits` is visible slack, not an error. |
| **Preview before auto-fix** | Deterministic rebalance never applies without explicit Apply. |
| **Plan ≠ debt** | Over-net plans warn; debt stays expense-triggered (existing design). |

---

## 4. Financial Invariants (L0–L5)

All budget generation and rebalance paths must enforce:

| ID | Invariant | Tolerance | On violation |
|----|-----------|-----------|--------------|
| **L0** | `takeHome > 0` | — | Block budget setup; prompt income entry |
| **L1** | `needsPct + wantsPct + savingsPct = 1` | ±0.001 | Normalize before persist |
| **L2** | `∀ bucket: Σ category limits in bucket ≤ takeHome × bucketPct` | ±₵20 flat per bucket | Reconcile required (or ack in Flexible mode) |
| **L3** | `Σ all category limits ≤ takeHome` | ±₵20 flat globally | Reconcile required (or ack in Flexible mode) |
| **L4** | `Σ locked obligations ≤ takeHome` | — | Survival flow (§7.4) |
| **L5** | `unassigned = takeHome − Σ limits` | — | Informational only; never warn |

**Note:** L2 + L1 together imply L3 when buckets partition 100% of take-home. L3 is still checked explicitly for rounding and `manualOverride` edge cases.

**Tolerance (v1):** Flat **₵20** per check — not stacked across buckets. A bucket is "over" only when `sum − envelope > 20`; take-home is "over" only when `Σ limits − takeHome > 20`. Subject to change based on user feedback.

**Enforcement:** In **Strict** mode (default), violations beyond tolerance block persist. In **Flexible** mode, user may proceed after explicit acknowledgment (see §9.4). The ₵20 band is never permission to plan large overruns.

---

## 5. Terminology & Copy Map

| Internal / code | User-facing (Ghana-friendly) |
|-----------------|------------------------------|
| `monthlyNetIncome` | Take-home pay |
| `needsLimit` / bucket envelope | Your Needs budget |
| `exceedsBucket` | This bucket is over by ₵X |
| `exceedsIncome` | Your plan is ₵X above take-home |
| Unassigned slack | Not assigned yet — that's okay |
| `General` (Needs) | General — catch-all for unassigned Needs |
| `manualOverride` / fixed | Fixed (pin icon) |
| Survival mode | Essentials need more than your take-home |
| `budgetEnforcement: strict` | Don't allow plans over take-home |
| `budgetEnforcement: flexible` | Warn me, but let me proceed |

---

## 6. Category Zones (Clarity Model)

Every cedi in the plan belongs to one zone:

| Zone | Definition | UI | Editable |
|------|------------|-----|----------|
| **Locked** | User/AI fixed obligations, recurring `autoAllocate` | Pin + "Fixed" badge | Amount yes; trim only via reconcile with warning |
| **Planned** | User-selected categories with limits | Standard row | Fully editable within bucket |
| **Unassigned** | Take-home minus allocated | Muted "₵X unassigned" in summary | N/A — assign by raising category limits |

**Warning triggers:** L2/L3/L4 violations only — not unassigned slack.

---

## 7. Generation Pipeline (Vitals Finish & `setupBudget`)

### 7.1 High-level flow

```
takeHome = getMonthlyNetIncome(incomeSources, taxConfig)
lockedNeeds = sum(obligations in Needs bucket)
needsPctFloor = lockedNeeds / takeHome
finalNeedsPct = max(aiSplit/template/engine needsPct, needsPctFloor)
finalWantsPct, finalSavingsPct = normalize to sum 1 with finalNeedsPct

bucketEnvelopes = { needs, wants, savings } = takeHome × pct

categoriesToSeed = selected AI + recurring-linked + optional catch-alls (§7.2)
limits = distributeWithinBuckets(bucketEnvelopes, categoriesToSeed, locked map)

if !validate(L0–L4): → reconcile preview (§8) — do not persist broken state
else: persist cycle + categories
```

### 7.2 Minimal seeding rules (selective C)

**Include a category when:**

- User selected it in AI / vitals apply flow, **or**
- An effective recurring expense maps to it (`autoAllocate` or name match), **or**
- It is the designated catch-all for that bucket (`Others` in Wants; `General` in Needs — see below)

**Do not auto-include** the full default list (`Rent`, `School Fees`, `ECG`, `Ghana Water`, `Trash`, etc.) unless one of the above is true.

**Catch-all policy (decided):**

- **Wants:** `Others` (limit `0` until user assigns) when any Wants category exists.
- **Needs:** explicit **`General`** category when ≥1 Needs category is seeded:
  - Default limit `0`; not locked/fixed by default.
  - Rebalance may assign surplus here before trimming named lines.
  - Gives users a tangible line for unassigned Needs slack (vs summary-only).
- **Savings:** single `Savings` line if user selected a savings goal or savings recurring.

### 7.3 `distributeWithinBuckets` (new utility)

Responsibility: given bucket envelope and category inputs, return limits satisfying L2.

**Algorithm (per bucket):**

1. Lock fixed amounts on categories marked fixed.
2. If `fixedTotal > bucketEnvelope`:
   - **Do not persist silently.**
   - Return `{ status: 'over_bucket', overflow, bucket }` for reconcile UI.
3. `remainder = bucketEnvelope − fixedTotal`.
4. Distribute `remainder` across non-fixed, non-`manualOverride` categories via `computeWeightedCategoryLimits`.
5. Leave remainder unassigned if no flexible categories exist (L5).

**Integration points:** Replace direct `computeWeightedCategoryLimits` calls in `setupBudget` and post-setup validation in `budgetRecalc` where appropriate.

### 7.4 Survival flow (L4)

**Trigger:** `Σ locked obligations > takeHome` (essentials alone exceed pay).

**UI:** Dedicated screen/sheet (not generic modal):

- Title: "Your essentials exceed take-home"
- Body: "Fixed costs are ₵X; take-home is ₵Y. We need to adjust before this budget can work."
- Actions:
  - **Review income** (if salary/tax wrong)
  - **Reduce fixed lines** (edit recurring / category amounts)
  - **Continue with tight plan** — only in **Flexible** mode with explicit ack; plan must still be mathematically possible (L4 hard-block if obligations > take-home)

**Auto-raise Needs %:** Allowed only as a **suggested preview** when `fixedCostRatio ≥ 0.85` (align with `budget-intelligence.ts` survival mode). Never silent.

### 7.5 AI validation fix

Before `AISuggestionsScreen` Apply:

- Simulate **final** category set using §7.2 seed rules + §7.3 distribution.
- Block Apply if simulation violates L3 (same as today but on correct totals).
- Show: "Your selections will use ₵X of ₵Y take-home" progress bar (existing) with simulated total.

### 7.6 Vitals `doFinish` changes (summary)

| Current | Proposed |
|---------|----------|
| `seedCategories: true` (full list) | `seedCategories: 'minimal'` or explicit `categoriesToSeed` list |
| No post-setup validation | Run `validateBudgetPlan()` before persist |
| Navigate home immediately | If reconcile needed → show one-time sheet (§8.1), else home |

### 7.7 `budgetPreferenceBootstrapCore` path (decided)

Fallback when vitals are complete but **`cycles.length === 0`** (sync gap, race, partial setup). See `budgetPreferenceBootstrapCore.ts`.

**Seeding:** Keep **full default seed** (`seedCategories: true`) — do **not** apply minimal seed here.

**Rationale:**

- Bootstrap rarely runs; primary bug path is vitals + AI fixed amounts + full seed.
- Without AI fixed lines, weighted distribution per bucket usually sums to envelopes.
- Bootstrap users may have skipped AI category selection; fuller template is acceptable.
- Avoid maintaining two seed strategies unless telemetry shows high bootstrap volume.

**Validation:** Route through the same `validateBudgetPlan()` + reconcile UX as vitals after `setupBudget` + `recalculateBudget`. No separate bootstrap logic beyond seed mode.

---

## 8. UX Surfaces

### 8.1 Post-setup / legacy reconcile sheet

**When:** Load of Budget or Categories when `validateBudgetPlan()` reports L2 or L3 violation (beyond ₵20 tolerance).

**Detection (decided):** **Lazy detection only** — recompute validation from live `categories`, `cycles`, and `incomeSources` on relevant screen load. **No** one-time backfill migration or eager `setupReconcilePending` flag for all legacy users.

**Dismiss UX flags (optional, local):**

- `reconcileSheetDismissedForCycleId` — sheet dismissed for current cycle
- `lastReconcileBannerDismissedAt` — banner dismiss timing

These control prompt fatigue only; they do **not** define who needs reconcile (math does).

**Content:**

1. **What:** "Your starter plan is ₵X above take-home."
2. **Where:** "Mostly in Needs: Rent + utilities = ₵A, but Needs budget is ₵B."
3. **Actions:**
   - **Balance for me** → §8.3 preview sheet
   - **Adjust myself** → Categories with offending bucket scrolled/highlighted
   - **Dismiss** (session) — banner remains until fixed or cycle end (Strict: cannot dismiss without fix or rebalance; Flexible: may dismiss with "I know it's tight" ack)

**Not:** blocking modal on every Categories visit.

**Flexible mode:** User may dismiss or save an over-net plan after acknowledgment, but the **persistent summary (§8.2) stays amber/red** — flexibility is permission to save, not permission to hide the math.

### 8.2 Categories screen — persistent summary (always on)

**Placement:** `ListHeaderComponent` on `app/budget/categories.tsx`, below title.

```
Take-home ₵3,000

Needs   ₵1,450 / ₵1,500   ·  ₵50 free in bucket
Wants   ₵720  / ₵900      ·  ₵180 free
Savings ₵300  / ₵600      ·  ₵300 unassigned
─────────────────────────────────────────────
Planned ₵2,470  ·  Unassigned ₵530  ·  ✓ Within take-home
```

**Colors:**

- Green check: L2 and L3 satisfied
- Amber: bucket over (L2)
- Red: over take-home (L3)

**Tap row:** filter list to that bucket (reuse existing filter chips).

### 8.3 Closable banner (over threshold only)

**When:** `|L2 or L3 violation| > tolerance` AND user has not dismissed for current cycle.

**Copy:** "Needs is ₵70 over your budget. [Fix now]"

**Dismiss:** Per cycle; re-show if violation worsens by >₵50 or 5%.

### 8.4 "Balance for me" preview sheet

**Engine:** Deterministic — `computeWeightedCategoryLimits` + trim order (no LLM, no rate limit).

**Trim order:**

1. Wants discretionary (non-fixed, lowest weight first)
2. Savings non-goal lines
3. Needs non-fixed ( **`General` last** among Needs — absorbs surplus before named Needs lines)
4. Never trim locked without per-line checkbox opt-in

**Preview table:**

| Category | Current | Proposed |
|----------|---------|----------|
| Dining Out | ₵300 | ₵180 |
| … | | |

**Actions:** Apply · Edit manually · Cancel

**Optional secondary action:** "Adjust Needs/Wants/Savings split" → separate flow with N/W/S preview (§8.5).

### 8.5 Adjust N/W/S split (secondary, explicit)

Only entered from reconcile sheet or Budget settings — **not** default auto-fix from `AllocationExceededModal`.

- Show current vs proposed percentages and GHS envelopes.
- Require Apply; update `BudgetCycle` + re-run `distributeWithinBuckets` preserving locked lines where possible.

### 8.6 Edit-time guardrails (keep, refine copy)

**Keep:** `checkCategoryLimitImpact` + `AllocationExceededModal` on add/update category.

**Change default primary action when `exceedsBucket && !exceedsIncome`:**

| Current | Proposed |
|---------|----------|
| "Apply & continue" shifts N/W/S % | Primary: **"Save limit"** (if user insists) + secondary: **"Trim other categories"** / **"Increase Needs %"** |

**Copy change for `exceedsIncome`:**

- From: "Debt will occur."
- To: "If you spent every limit, you'd be ₵X short this month. Track actual overspend when it happens."

**Enforcement interaction (§9.4):**

| Mode | `exceedsIncome` on save |
|------|-------------------------|
| Strict | Block; user must trim, rebalance, or adjust split |
| Flexible | Show ack: "Your plan is ₵X above take-home. Save anyway?" → allow save |

---

## 9. Data Model & State

### 9.1 New / extended prefs fields

```ts
// BudgetPrefs extension (local + optional remote)
budgetEnforcement?: 'strict' | 'flexible';  // default: 'strict'
reconcileSheetDismissedForCycleId?: string;
lastReconcileBannerDismissedAt?: string;    // ISO
```

### 9.2 New utilities (proposed files)

| Module | Responsibility |
|--------|----------------|
| `utils/budgetPlanValidation.ts` | `validateBudgetPlan()`, `computeBucketReconciliation()` |
| `utils/distributeWithinBuckets.ts` | `distributeWithinBuckets()`, overflow detection |
| `utils/budgetRebalance.ts` | Deterministic trim preview + apply |

### 9.3 No schema migration required (Phase 1)

All changes derivable from existing `BudgetCycle`, `BudgetCategory`, `IncomeSource`. Prefs fields can be local-first. **No legacy data backfill** — bad plans detected on read via `validateBudgetPlan()`.

### 9.4 Budget enforcement mode (decided)

**Setting location:** Budget settings (or Categories → options) — **"When my plan exceeds take-home"**

| Mode | User-facing label | Default | Behavior |
|------|-------------------|---------|----------|
| `strict` | Don't allow plans over my take-home | **Yes (new users)** | Block vitals finish, category save, and rebalance Apply if L2/L3 violated beyond ₵20 tolerance |
| `flexible` | Warn me, but let me proceed | No | Require explicit acknowledgment before persisting over-net plan; summary UI remains warning-colored |

**Scope:**

- Applies to vitals finish, edit-time `AllocationExceededModal`, and reconcile dismiss flows.
- Does **not** disable survival flow (L4) when locked obligations exceed take-home — that remains a hard constraint.
- ₵20 tolerance applies in both modes for pass/fail UI coloring.

**v1 non-goals:** Custom numeric leeway (e.g. "allow ₵100 over"); Strict vs Flexible is sufficient for now.

---

## 10. Component Map

| Component | Change |
|-----------|--------|
| `app/budget/categories.tsx` | Add `BudgetReconciliationSummary` in header; wire banner |
| `components/features/budget/BudgetReconciliationSummary.tsx` | **New** — per-bucket bars |
| `components/features/budget/BudgetReconcileSheet.tsx` | **New** — post-setup + fix flow |
| `components/features/budget/BudgetRebalancePreview.tsx` | **New** — preview table + Apply |
| `components/AllocationExceededModal.tsx` | Copy + action hierarchy update |
| `components/features/vitals/AISuggestionsScreen.tsx` | Simulated final budget validation |
| `app/vitals/index.tsx` | Minimal seed + validation gate on `doFinish` |
| `hooks/useBudget.ts` | `setupBudget` refactor for minimal seed + validation |
| `calculators/category-weights.ts` | Optional: internal cap helper used by `distributeWithinBuckets` |
| `app/budget/settings.tsx` (or equivalent) | **New** — `budgetEnforcement` Strict / Flexible toggle |

---

## 11. Aftermath — Existing Bad States (decided)

Users already over-net (including accounts created before this fix):

1. On next Categories/Budget visit, **`validateBudgetPlan()` runs** (lazy detection).
2. If L2/L3 violated beyond ₵20 → reconcile sheet (§8.1).
3. No debt created, no data loss, **no silent auto-trim**.
4. Telemetry: `budget_reconcile_shown`, `budget_reconcile_applied`, `budget_reconcile_manual`.

**No migration script.** No eager `setupReconcilePending` backfill. Detection is always derived from current plan math.

**Do not** auto-mutate existing limits without user Apply.

---

## 12. Edge Cases

| Case | Behavior |
|------|----------|
| Rounding (Σ limits within ₵20 of take-home) | Within tolerance; show ✓ |
| User wants intentional slack | Unassigned shown; assign via `General` / `Others` or summary; no warn (L5) |
| `General` Needs at limit 0 | Valid; counts toward bucket sum as 0 |
| `manualOverride` category at 0 | Excluded from flex distribution |
| Recurring added after setup with `autoAllocate` | Re-run validation; banner if L2 broken |
| Edit mode vitals re-finish | Re-validate; reconcile if needed |
| Zero take-home | L0 block; link to income setup |
| Multiple income sources | `getMonthlyNetIncome` sum (unchanged) |
| Bootstrap without AI (`budgetPreferenceBootstrapCore`) | Full default seed; same `validateBudgetPlan()` after setup |
| Flexible + user saves over-net plan | Save allowed after ack; summary stays amber/red |
| Strict + user tries over-net save | Block until reconciled |

---

## 13. Testing Strategy

### 13.1 Unit tests

- `distributeWithinBuckets`: fixed < envelope, fixed > envelope, empty bucket, single category
- `validateBudgetPlan`: L2/L3 pass/fail, tolerance band
- `budgetRebalance`: trim order respects locked; preview sums ≤ takeHome
- Vitals simulation: AI selections that passed old gate but fail new gate are blocked

### 13.2 Regression scenarios (from production bug)

| Net | Needs % | AI fixed Needs | Expected |
|-----|---------|----------------|----------|
| ₵3,000 | 50% | Rent ₵1,200 + Groceries ₵600 + Transport ₵400 | Block or reconcile — not silent ₵3,700 plan |
| ₵2,000 | survival 92% | Rent ₵1,800 | Survival UI |
| ₵8,000 | 50/30/20 | Modest selections | Pass; unassigned slack visible |

### 13.3 Manual QA checklist

- [ ] New account vitals → Categories shows summary within take-home
- [ ] Over-net legacy account → reconcile sheet once
- [ ] Balance for me → preview → Apply → summary green
- [ ] Edit category over bucket → modal with updated copy
- [ ] Dismiss banner → stays dismissed for cycle
- [ ] Unassigned ₵500 → no warning banner
- [ ] `General` Needs appears when ≥1 Needs category seeded
- [ ] Strict mode blocks over-net save; Flexible allows with ack
- [ ] Flexible over-net: summary still shows red/amber
- [ ] Legacy over-net account → reconcile on first Categories visit (no migration)

---

## 14. Telemetry

| Event | Properties |
|-------|------------|
| `budget_plan_validation_failed` | `reason: bucket|income|survival`, `overflowAmount`, `bucket?` |
| `budget_reconcile_shown` | `source: setup|categories|edit` |
| `budget_reconcile_applied` | `method: auto|manual|split_adjust` |
| `budget_reconcile_dismissed` | `enforcement: strict|flexible` |
| `budget_enforcement_changed` | `from`, `to` |
| `budget_over_net_acknowledged` | `overflowAmount`, `source` |
| `budget_unassigned_slack` | `amount` (informational, sample rate) |

---

## 15. Implementation Phases

### Phase 1 — Stop the bleeding (P0)

- [ ] `budgetPlanValidation.ts` + `distributeWithinBuckets.ts`
- [ ] `setupBudget` minimal seed (vitals path) + validate before persist
- [ ] Bootstrap path: keep full seed; add same validation after `budgetPreferenceBootstrapCore`
- [ ] AI simulation gate in `AISuggestionsScreen`
- [ ] Unit tests for overflow scenarios

### Phase 2 — Clarity (P1)

- [ ] `BudgetReconciliationSummary` on Categories
- [ ] Banner + lazy reconcile sheet (no migration backfill)
- [ ] `BudgetReconcileSheet` for detected bad states

### Phase 3 — Flexibility (P1)

- [ ] `BudgetRebalancePreview` + deterministic apply
- [ ] `AllocationExceededModal` copy and action hierarchy
- [ ] `budgetEnforcement` setting (Strict / Flexible) in Budget settings
- [ ] Optional N/W/S adjust sub-flow

### Phase 4 — Polish (P2)

- [ ] Survival dedicated screen
- [ ] Vitals finish optional "Assign remaining ₵X to Savings" button
- [ ] Soft nudge if unassigned > 10% after 7 days (optional)

---

## 16. Decisions (locked)

| # | Question | Decision |
|---|----------|----------|
| 1 | Needs catch-all | **Explicit `General` category** in Needs when ≥1 Needs line is seeded (default limit 0, not fixed). |
| 2 | Legacy migration | **Lazy detection only** — `validateBudgetPlan()` on Categories/Budget load. No backfill flags or silent auto-fix. |
| 3 | Bootstrap path | **Keep full default seed** in `budgetPreferenceBootstrapCore`; share validation + reconcile UX only. |
| 4 | Tolerance | **₵20 flat** per L2/L3 check (not stacked). May revise after user feedback. |
| 5 | Over-net saves | **User setting:** `budgetEnforcement` — **Strict** (default, block) vs **Flexible** (warn + ack). Flexible still shows warning-colored summary. L4 survival remains hard-block. |

---

## 17. Success Criteria

- **0%** of new vitals completions persist with L3 violation (measured 7 days post-release).
- User can answer "Am I over take-home?" in **< 3 seconds** on Categories screen.
- Reconcile sheet **Apply** rate ≥ 40% among users who see it (directional).
- No increase in vitals abandonment vs baseline.
- Support tickets / feedback mentioning "budget doesn't match salary" decrease.

---

## 18. Related Specs & Code

- `docs/superpowers/specs/2026-03-10-debt-expense-linked-design.md` — plan vs actual debt separation
- `utils/allocationExceeded.ts` — edit-time bucket/income checks
- `calculators/budget-intelligence.ts` — survival / needs floor logic
- `hooks/useBudget.ts` — `setupBudget`, `seedCategories`
- `app/vitals/index.tsx` — `doFinish` pipeline

---

## 19. Review Checklist

Before starting implementation:

- [x] Invariants L0–L5 agreed
- [x] Minimal seed rules + `General` catch-all agreed
- [x] Decisions (§16) locked
- [ ] Phase 1 scope acceptable for first ship
- [ ] Copy map (§5) approved
- [ ] Survival flow UX acceptable for high fixed-cost users
- [ ] `budgetEnforcement` placement in settings confirmed

---

*Next step after approval: invoke `writing-plans` skill for Phase 1 implementation plan.*
