# CediWise Major Upgrade — Implementation PRD (Money Manager Benchmark-Informed)

**Version:** 1.0  
**Author:** Product + Engineering  
**Status:** Proposed (implementation-ready draft)  
**Date:** 2026-04-30  
**Related docs:**  

- `cediwise-mobile-app/docs/plans/20260430_major-upgrade-money-manager-benchmark-design.md`  
- `README.md`  
- `cediwise-mobile-app/app/(tabs)/index.tsx`  
- `cediwise-mobile-app/app/budget/settings.tsx`  
- `cediwise-mobile-app/utils/tierGate.ts`

---

## 1. Product brief

### 1.1 Problem

CediWise has strong Ghana-specific value (PAYE/SSNIT intelligence, literacy, SME support) but needs a stronger daily money-tracking loop to compete with high-retention budgeting apps like Money Manager.  
Current risk: users may value CediWise's intelligence but fail to build a daily habit.

### 1.2 Opportunity

Benchmark analysis indicates users retain on apps that make manual logging:

- very fast,
- visually clear,
- trustworthy,
- and repeatable with minimal effort.

### 1.3 Outcome

Ship a major upgrade that combines:

- **Benchmark-level daily tracking UX** (calendar, quick-add, splits, transfer clarity),
- with **CediWise's Ghana-first intelligence** (tax, MoMo, SME insights).

---

## 2. Goals, non-goals, and success metrics

### 2.1 Goals

1. Increase first-session activation.
2. Improve weekly transaction logging habit.
3. Improve D7/D30 retention.
4. Improve free-to-paid conversion through value moments.
5. Improve trust around backup, portability, and privacy messaging.

### 2.2 Non-goals

1. Full bank account aggregation/integration in this release.
2. Full web parity with mobile in this release.
3. AI assistant or chatbot budgeting guidance in this release.
4. Full MoMo SMS ingestion in this release (only technical preparation/flagging).

### 2.3 KPI targets (90 days post-release)

- Setup completion rate: **+20%** vs baseline.
- Median time-to-first-transaction: **-30%** vs baseline.
- Users logging >=3 transactions/week: **+25%** vs baseline.
- D30 retention: **+6 to +10 pp** vs baseline cohort.
- Free-to-paid conversion (30d): **+2 to +3 pp** absolute.
- Transfer misclassification rate: **<2%** (audit sample).

---

## 3. Benchmark-derived requirements

### 3.1 What benchmark users praise (must match)

1. Fast manual entry.
2. Clear visual review of money activity.
3. Flexible account/category handling.
4. Data ownership and low lock-in perception.

### 3.2 What benchmark users complain about (must outperform)

1. Cross-device continuity and clarity.
2. Beginner confusion for advanced flows.
3. Split/transfer handling edge cases.
4. Recurring controls and trust messaging.

### 3.3 Strategic differentiation (must preserve)

1. Ghana-native tax and salary guidance.
2. MoMo-aware financial behavior insights.
3. SME-specific reporting and audit readiness.

---

## 4. Scope and phased delivery

## Phase 1 (P0): Daily habit loop foundation

### Feature F1 — Fast transaction composer

**User story:** As a user, I can log a transaction in under 8 seconds.  
**Requirements:**

- Single-sheet entry: amount, account, category, note (optional), receipt (optional).
- Smart defaults from latest used account/category.
- Inline validation and no dead-end failures.

### Feature F2 — Quick-add bookmarks + recent patterns

**User story:** As a user, I can reuse frequent transactions in one tap.  
**Requirements:**

- Save/edit/delete bookmark templates.
- Show recent suggestion chips from past 14 days.
- Ghana-default suggestions (transport, airtime, food, utilities, MoMo fee).

### Feature F3 — Calendar money view v1

**User story:** As a user, I can quickly review what happened on any date.  
**Requirements:**

- Monthly calendar with per-day net indicator.
- Day detail drawer/list with totals by category.
- Weekly and monthly summary blocks.

### Feature F4 — First-5-minute setup + beginner mode

**User story:** As a new user, I can set up and understand the app quickly.  
**Requirements:**

- Setup steps: income source, primary account, top categories, first transaction, first insight.
- Beginner mode with reduced UI density.
- Auto-exit beginner mode after 10 transactions or 14 days.

## Phase 2 (P0/P1): Data model quality and tracking depth

### Feature F5 — Multi-account + transfer semantics

**User story:** As a user, transfers do not distort my spending insights.  
**Requirements:**

- Account types: cash, bank, mobile money, card, savings vault, debt/loan.
- Transfer flow with strict source/destination.
- Transfers excluded from expense/income analytics by default.

### Feature F6 — Split transactions

**User story:** As a user, one spend can be allocated across categories accurately.  
**Requirements:**

- Multi-line category allocation.
- Save blocked until sum(child amounts) == parent amount.
- Split lines reflected correctly in budgets, reports, and charts.

## Phase 3 (P1): Trust + intelligence lift

### Feature F7 — Backup and export confidence

**User story:** As a user, I trust that my data is safe and portable.  
**Requirements:**

- Last successful backup timestamp.
- Backup health state in settings.
- CSV export for personal + SME ledgers.
- Restore preview before confirmation.

### Feature F8 — Insight cards v2 (Ghana intelligence)

**User story:** As a user, I understand what changed and what action to take.  
**Requirements:**

- Insight card structure: what happened, why it matters, what to do next.
- Signals: spend drift, runway risk, possible PAYE mismatch, MoMo fee leakage.
- Tier-gated premium insights via existing tier framework.

### Feature F9 — SME audit readiness score v1

**User story:** As an SME user, I know if records are filing-ready.  
**Requirements:**

- Score factors: receipt coverage, uncategorized ratio, missing fields.
- VAT threshold proximity indicator.
- Monthly "filing readiness hint."

---

## 5. UX requirements and acceptance criteria

1. Common transaction entry median <= 8 seconds.
2. Core finance actions reachable in <= 2 taps from home.
3. Empty states always include one clear primary action.
4. Beginner mode surfaces contextual helper text for first 3 key interactions.
5. Calendar renders month payload within acceptable frame budget on low-end Android targets.
6. Split transaction flow prevents save on reconciliation mismatch.
7. Transfer flow prevents accidental classification as expense/income.

---

## 6. Functional requirements (engineering spec level)

### 6.1 Transaction domain

- Add transaction type semantics: `income | expense | transfer`.
- Add split child records linked to parent transaction.
- Add receipt metadata and storage pointer.
- Maintain offline queue compatibility for all transaction mutations.

### 6.2 Account domain

- Add account entity with typed account class.
- Support active/default account for composer.
- Add transfer operation as first-class action.

### 6.3 Bookmarks domain

- Bookmark template model:
  - name
  - default amount (optional)
  - accountId
  - categoryId
  - note (optional)
  - createdAt/updatedAt
- Quick-add must create transaction with one confirmation tap.

### 6.4 Calendar aggregation

- Precompute daily net and daily totals for active month.
- Cache aggregation result per month per user.
- Invalidate on transaction mutation affecting month.

### 6.5 Backup/export

- Persist `last_backup_at` and backup result state.
- Export schema for personal and SME CSV must be versioned.
- Restore flow must support dry-run preview and error list.

### 6.6 Analytics events (minimum contract)

- `setup_started`
- `setup_step_completed`
- `setup_completed`
- `transaction_create_started`
- `transaction_created`
- `transaction_create_failed`
- `quick_add_used`
- `calendar_opened`
- `split_transaction_created`
- `transfer_created`
- `backup_completed`
- `restore_failed`
- `insight_card_viewed`
- `paywall_viewed`
- `upgrade_completed`

Each event must include: `user_id`, `tier`, `platform`, `app_version`, `timestamp`, and feature-specific metadata.

---

## 7. Data model changes (proposed)

1. `accounts` (new/extended)
2. `transactions` (extend with `transaction_type`, `account_id`, `transfer_pair_id` nullable)
3. `transaction_splits` (new child table/collection)
4. `transaction_bookmarks` (new)
5. `backup_status` metadata (new/extended)
6. `insight_events` (optional if not already captured via analytics pipeline)

**Migration constraints:**

- Backfill existing transactions to `expense`/`income` by current sign and context.
- Ensure no breaking behavior for users with existing local/offline queued records.
- Add safe fallback when split rows absent during phased rollout.

---

## 8. Tiering and monetization rules (initial proposal)

### Free tier

- Fast composer, calendar view v1, basic bookmarks (limit: 5), basic insights.

### Smart Budget tier

- Unlimited bookmarks, split transactions, advanced insights, enhanced calendar summaries.

### SME Ledger tier

- SME audit readiness score, export enhancements, VAT proximity signals, receipt-heavy workflows.

---

## 9. Rollout strategy

### 9.1 Release sequencing

1. Internal QA build (dogfood).
2. Closed beta rollout to 5-10%.
3. Cohort comparison vs control for key KPIs.
4. Gradual rollout to 25%, 50%, then 100% if gates pass.

### 9.2 Go/No-Go gates

1. Setup completion +20% in pilot.
2. Median entry time -30% in pilot.
3. No P1 data integrity bug for splits/transfers during 14-day pilot.
4. D7 retention +15% in pilot cohort.
5. Positive conversion trend from free to paid.
6. Transfer misclassification <2%.

---

## 10. Risks and mitigations


| Risk                                  | Impact      | Mitigation                                            |
| ------------------------------------- | ----------- | ----------------------------------------------------- |
| UI complexity increases early churn   | Medium-High | Progressive disclosure + beginner mode                |
| Split/transfer bugs corrupt analytics | High        | Strict reconciliation + audit checks + staged rollout |
| Performance regressions on calendar   | Medium      | Pre-aggregation + memoized selectors + profiling      |
| Offline conflicts during migration    | High        | Queue versioning + deterministic merge + conflict UI  |
| Weak instrumentation quality          | High        | Event contract review + analytics QA checklist        |
| Trust mismatch in privacy messaging   | Medium      | Unified policy copy and release gate                  |


---

## 11. Dependencies

### Product/Design

- Final wireframes for composer, calendar, split flow, transfer flow, beginner mode.
- Copy for insight cards and privacy/trust disclosures.

### Engineering

- Data model migrations.
- Offline queue compatibility updates.
- Analytics instrumentation and dashboards.

### Growth/BI

- Baseline KPI snapshots before rollout.
- Weekly upgrade review cadence.
- Dashboard with activation, engagement, retention, conversion, trust metrics.

### Support/Ops

- New troubleshooting playbook for split/transfer/restore issues.
- FAQ updates and in-app help content.

---

## 12. QA plan and test matrix

### Core functional tests

1. Create/edit/delete transaction (all types).
2. Create split, edit split, invalid split rejection.
3. Transfer create/edit/delete; verify analytics exclusion.
4. Bookmark create/use/edit/delete.
5. Calendar month navigation and day drill-down.
6. Backup status display + restore preview behavior.

### Offline tests

1. Create transactions offline, sync online.
2. Split and transfer queued offline, replay online.
3. Conflict handling for same-record edits.

### Regression tests

1. Existing budget/debt workflows still function.
2. Tier gating remains correct.
3. Upgrade/paywall pathways unchanged unless explicitly updated.

---

## 13. Implementation plan (ticketized)

### Epic A — Habit Loop UX (P0)

- A1: Composer v1
- A2: Quick-add bookmarks + recent chips
- A3: Calendar view v1
- A4: Beginner mode + setup flow

### Epic B — Data Integrity (P0/P1)

- B1: Accounts + transfer semantics
- B2: Split transaction model + UI
- B3: Migration and fallback protections

### Epic C — Trust and Intelligence (P1)

- C1: Backup/export confidence UI
- C2: Insight cards v2
- C3: SME audit readiness v1

### Epic D — BI and Monitoring (P0/P1)

- D1: Event instrumentation
- D2: Executive KPI dashboard
- D3: Weekly rollout review process

---

## 14. Definition of done

This PRD is complete when:

1. All in-scope features ship behind validated event instrumentation.
2. Pilot gates are met without unresolved P1 bugs.
3. KPI dashboard is live and used weekly by Product + Growth + Engineering.
4. User-facing help/privacy text is updated and consistent.
5. Post-launch retrospective is completed with next-cycle recommendations.

---

## 15. Immediate next actions

1. Approve tiering decisions for split transactions and bookmarks.
2. Lock wireframes for composer, split, and calendar by design review.
3. Finalize migration spec and analytics event schema in engineering review.
4. Create implementation tickets from Epics A-D with owners and estimates.
5. Start Phase 1 build in next sprint.