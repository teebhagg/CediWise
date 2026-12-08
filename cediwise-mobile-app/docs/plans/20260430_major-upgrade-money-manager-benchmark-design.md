# CediWise Major Upgrade Design (Money Manager Benchmark-Informed)

**Version:** 1.1  
**Author:** Product + Engineering  
**Status:** Draft — requires Product + Design + Engineering + Growth sign-off  
**Date:** 2026-04-30  
**Related:** `README.md`, `cediwise-mobile-app/app/upgrade.tsx`, `cediwise-web-official/src/routes/pricing.tsx`

---

## 1. Executive summary

This major upgrade converts benchmark research into a product strategy that improves daily engagement, retention, and paid conversion for CediWise while protecting our Ghana-first differentiation.

**Core thesis:** Money Manager wins on everyday transaction tracking quality (speed, clarity, customization, habit loop). CediWise already wins on local intelligence (PAYE/SSNIT checks, Ghana literacy, SME VAT support).  
**Upgrade goal:** combine both strengths: **best-in-class daily tracking UX + Ghana-native financial guidance**.

---

## 2. Research context and assumptions

### 2.1 Primary benchmark analyzed
- Money Manager Expense & Budget by Realbyte Inc. (Google Play + App Store + Realbyte site + Help Center)

### 2.1.1 Benchmark snapshot (public market signals)
- Approximate scale: **20M+ installs** (Google Play public listing).
- Public rating signal: **4.6-4.7** range with very large review volume.
- Positioning pattern: "simple, fast, manual-led finance tracking" with strong trust around data control.

### 2.2 CediWise current state (from repo and public listing)
- Ghana-focused finance app for salary/tax, budgeting, debt, literacy, and SME ledger.
- Tiered monetization:
  - Free: salary/tax tools
  - Smart Budget: budgeting/debt/insights
  - SME Ledger: business tracking + VAT threshold + export

### 2.3 High-confidence findings from benchmark research
- Money Manager is highly rated and widely used, with strong trust signals.
- Users consistently praise:
  - fast manual entry
  - category/account flexibility
  - clear reporting visuals
  - low-friction free experience
- Users consistently request improvements for:
  - true multi-device sync
  - beginner onboarding/tutorials
  - split transactions
  - transfer handling and recurring-payment controls
  - better visual personalization
- Realbyte support/public guidance indicates cross-device sync is a recurring user pain point.

### 2.4 What users are saying (voice clusters)

Representative sentiment themes from app-store style feedback:

**What users praise most**
- "Fast to log day-to-day spending."
- "Feels trustworthy because I can track manually without bank login."
- "Clear visual summaries and calendar-style spending review."
- "Flexible categories/accounts for real-life spending behavior."

**What users complain about most**
- "Cross-device continuity is limited/confusing."
- "Harder for first-time users to understand advanced features."
- "Need better split transactions and transfer distinctions."
- "Need richer recurring transaction controls (end dates/tenor)."

### 2.5 Regional context (Ghana + Africa-adjacent alternatives)
- Regional competition patterns show demand for:
  - mobile-money-aware workflows
  - local currency-first UX
  - free/low-friction entry tiers
- This reinforces CediWise's strategic fit: win with Ghana-native intelligence + everyday logging quality.

---

## 3. Strategic opportunity for CediWise

### 3.1 What we should not do
- Do not position CediWise as a generic global expense tracker.
- Do not compete purely on “more features”; compete on **clarity, local relevance, and decision support**.

### 3.2 What we should do
- Make CediWise the app users open daily for transaction tracking.
- Layer Ghana-specific intelligence on top of that daily behavior.
- Translate tracking data into concrete, local recommendations (salary errors, VAT readiness, cash runway risk, MoMo fee leakage).

---

## 4. Product objectives (major upgrade)

1. **Daily usage uplift:** make transaction logging faster and more rewarding.
2. **Activation uplift:** reduce first-week confusion with guided onboarding.
3. **Retention uplift:** increase D30 retention through habit loops and meaningful insights.
4. **Conversion uplift:** convert free users by exposing value moments in Smart Budget and SME Ledger.
5. **Trust uplift:** improve perceived reliability with better backup/export/privacy clarity.

### 4.1 Objective targets (first 90 days post-launch)
- Setup completion: **+20%** vs baseline.
- Median time-to-first-transaction: **-30%** vs baseline.
- Users logging >=3 transactions/week: **+25%** vs baseline.
- D30 retention: **+6 to +10 percentage points** in upgraded cohorts.
- Free-to-paid conversion (30d): **+2 to +3 percentage points** absolute uplift.

---

## 5. Upgrade pillars and feature scope

## Pillar A — Daily tracking UX excellence (P0)

### A1. Fast entry flow
- One-tap transaction composer with:
  - amount
  - account/wallet
  - category
  - optional note
  - optional receipt photo
- Saved quick actions (“bookmarks”) for repeat expenses.
- Ghana-first defaults: transport, airtime, data, food, utilities, MoMo fees.

### A2. Calendar money view
- Monthly calendar with per-day net flow and spend highlights.
- Tap day for transaction list and category totals.
- Show weekly/monthly summaries from calendar context.
- Include "highest-spend day" and "largest category this week" quick summaries.

### A3. Multi-account model
- Explicit personal account types:
  - cash
  - bank account
  - mobile money wallet
  - card
  - savings vault
  - debt/loan account
- Transfer between accounts with clear source/destination.
- Ensure transfers never count as expense/income in insights and budgets.

### A4. Split transactions
- One transaction can be split across multiple categories.
- Totals must reconcile exactly to parent amount.
- Split items should appear correctly in category charts and budgets.
- Add strict reconciliation guardrail: cannot save split unless child sum == parent amount.

### A5. Quick-add bookmarks and recent patterns (P0)
- One-tap templates for frequent entries (transport, airtime, food, utilities, MoMo fee).
- "Use recent" suggestion chips based on last 14 days.
- Personalized default amount ranges (optional) to reduce typing friction.

## Pillar B — Guided onboarding and usability (P0)

### B1. First-5-min setup wizard
- Steps:
  1. income source
  2. primary wallet/account
  3. top 3 budget categories
  4. first transaction
  5. first insight reveal

### B2. In-app contextual education
- Lightweight tooltips in critical flows.
- “What this means” explanations for charts, safe-to-spend, and deduction checks.
- Add short "why this matters" copy for first 3 insights to improve comprehension.

### B3. Beginner mode option
- Reduced UI density for new users for first 14 days.
- Advanced controls remain available.
- Auto-exit beginner mode after milestone trigger (>=10 logged transactions OR 14 days), whichever comes first.

### B4. Error-proofing and confidence UX (P0)
- Draft-save for incomplete entries.
- Inline validation for amount/account/category before submit.
- Friendly conflict resolution for offline-queued edits.

## Pillar C — Ghana intelligence layer expansion (P1)

### C1. Insight cards that explain action
- Example outputs:
  - “Transport spend is +18% vs your 4-week baseline.”
  - “At current burn, budget runs out on the 24th.”
  - “Possible PAYE mismatch detected vs expected band.”

### C2. MoMo-aware spending analysis
- Distinguish wallet transfers from true expenses.
- Highlight recurrent transaction fees and cash-out patterns.
- Prepare for later MoMo SMS-assisted capture (Android-first, opt-in, privacy-safe).

### C3. SME signal upgrades
- Better separation of personal vs SME records.
- Audit readiness score (receipt coverage, category quality, missing entries).
- VAT threshold proximity indicator and monthly filing-readiness hint.

## Pillar D — Trust and data portability (P1)

### D1. Backup/export confidence
- Clear backup cadence and restore path in settings.
- CSV export for personal and business ledgers.
- Restore preview before applying import.
- Add "last successful backup" timestamp and backup health status.

### D2. Privacy consistency
- Align data handling messaging across store listings and in-app privacy copy.
- Add simple “what we collect and why” summary.
- Add explicit statement: financial account credentials are not required for core tracking.

---

## 6. KPI framework (business intelligence alignment)

## 6.1 Primary KPIs

```yaml
kpi:
  name: "D30 Retention"
  owner: "Product"
  purpose: "Measure medium-term user stickiness after onboarding"
  formula: "retained_users_day_30 / activated_users_day_0"
  data_source: "analytics.events + profiles"
  granularity: "weekly cohort"
  target: 0.30
  warning_threshold: 0.24
  critical_threshold: 0.20
```

```yaml
kpi:
  name: "Weekly Transaction Logging Rate"
  owner: "Growth"
  purpose: "Measure habit strength for active users"
  formula: "users_with_3plus_transactions_per_week / WAU"
  data_source: "transactions + analytics.events"
  granularity: "weekly"
  target: 0.55
  warning_threshold: 0.45
  critical_threshold: 0.35
```

```yaml
kpi:
  name: "Free-to-Paid Conversion (30d)"
  owner: "Revenue"
  purpose: "Measure monetization lift from upgrade journey"
  formula: "new_paid_subscribers_30d / new_free_users_30d"
  data_source: "subscriptions + profiles"
  granularity: "monthly"
  target: 0.08
  warning_threshold: 0.06
  critical_threshold: 0.04
```

## 6.2 Supporting KPIs
- Setup completion rate (first session)
- Time-to-first-transaction
- Split transaction adoption rate
- Calendar view weekly usage
- Churn reasons tagged “too complex”
- Receipt attachment rate (SME)
- Transfer classification accuracy (manual QA + anomaly checks)
- Bookmark quick-add usage rate
- Beginner mode exit success rate

---

## 7. Dashboard requirements (for execution monitoring)

Single-page executive dashboard with 6 sections:

1. **Activation cards (top row):**
   - setup completion
   - time-to-first-transaction
   - day-1 return
2. **Engagement trends:**
   - WAU, DAU/WAU
   - transactions per active user
3. **Feature adoption:**
   - calendar usage
   - split transaction usage
   - quick action usage
   - transfer usage and correction rate
4. **Revenue:**
   - free-to-paid conversion
   - plan mix (free/budget/sme)
5. **Quality/trust:**
   - failed restores
   - support tickets by theme
   - backup freshness compliance (% users with backup in last 7 days)
6. **Retention/cohorts:**
   - D7/D30 retention by signup month

---

## 8. UX and interaction requirements

1. **Entry latency target:** common transaction entry in <= 8 seconds median.
2. **Navigation clarity:** every finance action reachable in <= 2 taps from home.
3. **Insight readability:** each insight card must include:
   - what happened
   - why it matters
   - what to do next
4. **No dead-end states:** empty states must include a primary action.
5. **Progressive complexity:** show simple defaults first, advanced controls on demand.
6. **Data confidence:** users can always distinguish expense vs transfer vs income.
7. **Offline resilience:** no data loss when connectivity drops during entry/edit flow.

---

## 9. Technical design implications

1. **Data model changes likely needed**
   - account types/wallet abstraction
   - split transaction child rows
   - calendar aggregation views
   - receipt metadata normalization
   - transaction type enum hardening (`income | expense | transfer`)
   - bookmark templates with local defaults and user overrides

2. **State + performance**
   - optimize list rendering for high transaction volumes
   - pre-compute monthly summaries for calendar speed
   - ensure offline queue compatibility for new transaction structures

3. **Analytics instrumentation**
   - event schema for onboarding funnel, feature adoption, and conversion moments
   - consistent identity stitching across anonymous -> authenticated states
   - explicit events for quick-add, split-create, transfer-create, calendar-open, onboarding-step-complete

4. **Migration safety**
   - backfill for existing transaction rows
   - robust fallback if split fields absent during phased rollout

---

## 10. Delivery roadmap

## Phase 0 (1-2 weeks) — foundation and validation
- Finalize specs, wireframes, data model deltas
- Instrument baseline analytics
- Define migration plan and test matrix
- Build benchmark parity checklist and acceptance criteria

## Phase 1 (3-5 weeks) — P0 UX lift
- Fast entry flow
- First-5-min onboarding
- Calendar view v1
- Beginner mode v1

## Phase 2 (3-4 weeks) — tracking depth
- Split transactions
- Multi-account transfer polish
- Quick actions/bookmarks improvements

## Phase 3 (3-4 weeks) — intelligence + trust
- Insight cards v2
- backup/export improvements
- privacy message alignment
- SME audit readiness score v1
- backup health indicator and restore confidence UX

## Phase 4 (2 weeks) — optimization
- KPI review, conversion tuning, UX refinements
- release hardening + docs updates

---

## 11. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Overloading UI with too many controls | Activation drop | Progressive disclosure + beginner mode |
| Split transaction complexity introduces bugs | Data integrity risk | Child-row constraints + reconciliation checks + migration tests |
| Performance regression with calendar/splits | Retention risk | Pre-aggregations, memoized selectors, profiling before rollout |
| Weak analytics quality | Wrong decisions | Event contracts + QA validation in staging |
| Privacy messaging inconsistency | Trust/reputation risk | Unified policy copy + release checklist gate |
| Misclassification of transfers as expenses | Insight quality risk | Transaction-type guardrails + anomaly detection + edit prompts |
| Offline queue conflicts on edited transactions | Data correctness risk | Versioning + deterministic merge strategy + conflict UX |

---

## 12. Research-to-decision mapping

| Research signal | Product decision |
| --- | --- |
| Users value simple but powerful entry | Build faster transaction composer and quick actions |
| Users like clear visual spend feedback | Ship calendar + stronger summaries |
| Users ask for split transactions | Implement split transaction model and UI |
| Users struggle without tutorials | Add first-5-min onboarding and contextual tips |
| Users care about trust and backup | Upgrade backup/export visibility and flow |
| Benchmark lacks local tax intelligence | Lean into PAYE/SSNIT/MoMo/SME decision support |
| Users want fast repeat entry | Ship bookmarks, recent-pattern chips, and one-tap composer |
| Users report beginner confusion | Add milestone-based beginner mode + contextual "why this matters" tips |
| Users need transfer clarity | Enforce transfer semantics in data model + UI guidance |

---

## 13. Go/no-go gates before full rollout

1. Setup completion rate improves by >= 20% vs baseline.
2. Median entry time improves by >= 30% vs baseline.
3. No P1 data integrity bugs in split transactions over 14 days.
4. D7 retention improves by >= 15% in pilot cohort.
5. Free-to-paid conversion shows positive trend in pilot cohort.
6. Transfer misclassification rate remains < 2% in pilot audit sample.
7. No unresolved P1 offline-conflict data bugs after 14-day pilot.

---

## 14. Open questions

1. Should split transactions be available in free tier or paid tiers only?
2. Should receipt photo storage limits vary by plan?
3. Should beginner mode auto-disable after behavior milestones instead of time?
4. Which insight cards should be free vs paid to maximize conversion without hurting trust?
5. Do we support account import templates in v1 or defer to later phase?
6. Should MoMo SMS-assisted capture be introduced as Android beta behind explicit consent?
7. What minimum benchmark parity set is required before launch messaging (calendar, quick-add, split, backup)?

---

## 15. Recommended next step

Create three implementation tickets immediately:
- **Ticket A (P0 UX):** fast entry + onboarding + calendar v1
- **Ticket B (Data model):** split transactions + account model + migration plan
- **Ticket C (BI):** KPI instrumentation + executive dashboard + weekly review cadence

Then create two additional tickets to close trust + retention loop:
- **Ticket D (Trust):** backup health indicator + restore preview + privacy copy alignment
- **Ticket E (Habit loop):** bookmarks/recent-pattern quick add + transfer classification QA

