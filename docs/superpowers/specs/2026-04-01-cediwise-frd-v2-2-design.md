# CediWise — Feature Requirements Document

**Version:** 2.3 (Revised)
**Date:** April 2026
**Product:** CediWise — [cediwise.app](https://cediwise.app) · [github.com/teebhagg/CediWise](https://github.com/teebhagg/CediWise)
**Author:** Joshua Ansah
**Revised by:** Engineering Review (Automated Codebase Audit)
**Status:** Draft — Engineering Review

---

## 1. Document Purpose

This FRD is grounded in the actual codebase and live product. It defines new features and refinements needed to shift CediWise from a "vitamin" (aspirational, skippable) to a "painkiller" (essential, sticky). All technical notes reference the confirmed stack. Assumptions from v1 that conflicted with the actual repo have been corrected.

**What changed from v2.2:** This revision addresses 10 specific issues found during codebase audit — dual PAYE implementation conflict, schema migration gaps, burn rate formula edge cases, incomplete sync layer specs, missing RLS policies, notification deduplication, analytics provider clarity, and multi-platform scope.

---

## 2. Confirmed Product Baseline

Everything in this section already ships. New features must be compatible with it.

### 2.1 Tech Stack


| Layer              | Technology                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Mobile             | React Native, Expo ~54 (managed workflow + dev client/prebuild), TypeScript                                         |
| Web                | TanStack Start, React, shadcn/ui, TypeScript                                                                        |
| Backend            | Supabase (auth, realtime, storage, edge functions)                                                                  |
| Auth               | Phone OTP via Arkesel + Firebase, Google Sign-In                                                                    |
| Push Notifications | Expo Notifications + Firebase (FCM)                                                                                 |
| Payments           | Paystack (react-native-paystack-webview — already integrated)                                                       |
| Analytics          | PostHog (posthog-react-native — already integrated in `_layout.tsx`) + stub analytics module (`utils/analytics.ts`) |
| Error Tracking     | Sentry (`@sentry/react-native`)                                                                                     |
| CI/CD              | GitHub Actions → Android builds                                                                                     |
| Language split     | 98.2% TypeScript, 1.3% CSS, 0.5% JS                                                                                 |


### 2.2 What Currently Exists


| Module                 | Confirmed Capabilities                                                                                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Salary Calculator**  | Gross input → SSNIT (5.5%, capped at GHS 69K via `ghanaTax.ts`) → 7-tier PAYE → net take-home. Dynamic tax config synced from Supabase with local fallback (`taxSync.ts`). Multiple scenarios. Uses `computeGhanaTax2026Monthly()` from `utils/ghanaTax.ts`. |
| **Budgeting Tool**     | 50/30/20 + intelligent multi-factor allocation engine, life stage/financial priority/spending style modifiers, cycle-based (payday-aligned), real-time progress bars, smart rollovers, deficit resolution, offline-first with mutation queue + sync.         |
| **SME Ledger**         | Sales & expense logging, **20% Unified VAT** auto-calculation (Act 1151), threshold monitoring (GHS 750K goods; services/mixed = mandatory registration), CSV export, monthly P&L summary, VAT collected/paid/payable.                                       |
| **Debt Dashboard**     | Total debt view, monthly payments, payoff timelines, DTI ratio (36% warning), payment recording (auto-creates budget transactions).                                                                                                                          |
| **Spending Insights**  | Charts, trends, category breakdowns, budget health score (0-100), advisor engine with reallocation suggestions.                                                                                                                                              |
| **Financial Literacy** | 7 modules, 34+ lessons, bundled offline, 75-term glossary, progress tracking, in-app calculators (T-Bill, loan amortization, savings goals, cash flow).                                                                                                      |
| **Recurring Expenses** | Weekly/bi-weekly/monthly/quarterly/annual frequencies, auto-creation in budget cycles.                                                                                                                                                                       |
| **Subscriptions**      | Tier-gated access (Free/Smart Budget/SME Ledger), Paystack payments, webhook handling via Supabase edge function. Subscriptions table is single source of truth; DB triggers sync to profiles.                                                               |
| **Push Notifications** | FCM via Expo Notifications, notification center, admin push management via dashboard. Local daily/weekly reminders already scheduled client-side.                                                                                                            |
| **Offline-First**      | Mutation queue (`budgetSync.ts`, `smeSync.ts`), AsyncStorage persistence, Supabase sync on reconnect. Dependency-ordered flush.                                                                                                                              |


### 2.3 Confirmed GRA/Tax Data Used

- **PAYE:** 7-tier graduated (0% from GHS 490/month, up to 35%)
- **SSNIT:** 5.5% employee contribution, capped at GHS 69,000 monthly insurable earnings
- **Unified VAT:** 20% (15% VAT + 2.5% NHIL + 2.5% GETFund) — Act 1151
- **VAT Registration Threshold:** GHS 750,000 annual turnover (goods only; services/mixed = mandatory)

> **v1 FRD error corrected:** The previous draft stated "15% standard rate" for VAT. The correct figure is **20% Unified VAT**. All feature specs in this document use the correct rate.

### 2.4 Existing Architecture Notes

- **State management:** Zustand stores (`budgetStore`, `smeLedgerStore`, `debtStore`, `recurringExpensesStore`, `personalizationStore`, `profileVitalsStore`, `progressStore`, `lessonsStore`)
- **Offline sync:** Custom mutation queue system with `budgetSync.ts`, `smeStorage.ts`, `smeSync.ts`. Mutations are dependency-ordered (profile → cycle → category → transaction)
- **Tax config:** Dynamic sync from Supabase `tax_config` table with hardcoded 2026 fallback (`GHANA_TAX_FALLBACK_2026` in `taxSync.ts`)
- **PAYE calculation:** Two implementations exist — `calculators/paye-ssnit.ts` (standalone, no SSNIT cap) and `utils/ghanaTax.ts` (production, with SSNIT cap via `Math.min(gross, config.ssnit_monthly_cap)`). The salary calculator screen uses `ghanaTax.ts`. **All new PAYE features MUST use `utils/ghanaTax.ts`.**
- **Edge functions:** Currently only `paystack-webhook` exists (Deno runtime). All new cron-based features require new edge functions.
- **Admin dashboard:** Next.js app with tax config management, user management, push notification management, email campaigns
- **Feature flags:** `featureFlags.ts` with AsyncStorage-based per-user overrides and env var defaults
- **Analytics provider:** PostHog is installed and configured in `_layout.tsx`. The `utils/analytics.ts` module uses stub `emit()` functions. **All new analytics events MUST be wired through PostHog** using `posthog.capture()`.
- **Tier gating:** `tierGate.ts` controls feature access. Trial users get full SME access. Tiers: `free`, `budget`, `sme`.
- **Sharing:** `expo-sharing` is NOT currently installed. F-01 and F-07 require adding it as a dependency.
- **Image picker:** `expo-image-picker` is NOT currently installed. F-10 requires adding it.

### 2.5 Current Database Schema (Composite from all migrations)

`**profiles` table columns (as of March 2026):**
`id`, `payday_day`, `interests`, `budget_engine_mode`, `setup_completed`, `stable_salary`, `auto_tax`, `side_income`, `rent`, `tithe_remittance`, `utilities_mode`, `utilities_total`, `utilities_ecg`, `utilities_water`, `primary_goal`, `strategy`, `needs_pct`, `wants_pct`, `savings_pct`, `life_stage`, `dependents_count`, `income_frequency`, `spending_style`, `financial_priority`, `enable_auto_reallocation`, `rollover_enabled`, `debt_obligations`, `tier`, `trial_ends_at`, `trial_granted`, `pending_tier`, `pending_tier_start_date`, `created_at`, `updated_at`

`**debts` table columns:**
`id`, `user_id`, `name`, `total_amount`, `remaining_amount`, `monthly_payment`, `interest_rate`, `start_date`, `target_payoff_date`, `is_active`, `category_id`, `source_cycle_id`, `created_at`, `updated_at`

`**subscriptions` table columns (source of truth for tier):**
`id`, `user_id`, `plan`, `status`, `paystack_customer_id`, `paystack_subscription_code`, `paystack_plan_code`, `trial_ends_at`, `current_period_start`, `current_period_end`, `cancelled_at`, `pending_tier`, `pending_tier_start_date`, `created_at`, `updated_at`

---

## 3. Problem Statement

Reddit feedback: *"nice UI but the problem is not painful enough to pay."*

Every existing feature **shows users information**. None of them **stop users from losing money right now**. The pivot required:


| Current Mode          | Required Mode               |
| --------------------- | --------------------------- |
| Passive dashboards    | Active financial protection |
| Aspirational language | Urgency + fear of loss      |
| One-time use tools    | Daily-return habit loops    |
| Manual data entry     | Automated capture           |


---

## 4. User Personas

### P1 — Samuel, Salary Worker

- Private sector, Accra, age 25–40
- Pain: Doesn't know if PAYE is correct; broke by the 10th of the month
- Conversion trigger: Proof of money being lost, or certainty he'll survive the month

### P2 — Abena, SME Owner

- Trades/services business, GHS 200K–1M revenue
- Pain: GRA audit anxiety, unclear VAT status, manual accounts before tax season
- Conversion trigger: Compliance protection + time saved on quarterly reporting

### P3 — Kwame, Gig/Informal Worker

- Irregular income, heavy MoMo user, informal loans (susu, family)
- Pain: Zero visibility on MoMo spending, no mental model of finances
- Conversion trigger: Automatic tracking without manual entry

---

## 5. Feature Requirements

Priority tiers:

- **P0 — Ship within 30 days** (highest impact, least new infrastructure)
- **P1 — Ship within 60–90 days**
- **P2 — Ship within 90–180 days**

---

### P0 FEATURES

---

#### F-01: PAYE Verification Engine

**Priority:** P0
**Tier:** Free (viral acquisition)
**Builds on:** Existing salary calculator — uses `utils/ghanaTax.ts` (the production PAYE implementation with SSNIT cap enforcement)
**Effort:** Low — UI extension + comparison layer only

> **⚠️ Implementation note:** The salary calculator screen (`app/salary-calculator.tsx`) already imports `computeGhanaTax2026Monthly` from `utils/ghanaTax.ts`. This is the correct implementation to build on. Do NOT use `calculators/paye-ssnit.ts` — it lacks SSNIT cap enforcement.

**Description:**
Add a second input path to the salary calculator: the user enters what their employer *claims* to deduct. The app compares this against the GRA-mandated figure and surfaces any discrepancy.

**User Story:**

> As a salary worker, I want to enter my gross salary and what my employer says they deduct, so I can verify whether the deductions are correct — without needing an accountant.

**Acceptance Criteria:**

- New toggle on salary calculator screen: "Verify employer deductions" (collapsed by default)
- Additional inputs when toggled: "Employer-claimed PAYE" (GHS), "Employer-claimed SSNIT" (GHS)
- System computes correct PAYE and SSNIT using `computeGhanaTax2026Monthly()` from `utils/ghanaTax.ts` with active tax config from `getActiveTaxConfig()`
- Comparison result — three states:
  - **Overpaid:** *"Your employer deducted GHS [X] more PAYE than GRA requires. That's GHS [X × 12]/year."*
  - **Underpaid:** *"Your employer is deducting less PAYE than required. This is your legal liability."*
  - **Correct:** *"Your deductions match GRA rates. ✓"*
- SSNIT cap enforcement: the `computeGhanaTax2026Monthly()` function already caps SSNIT at `config.ssnit_monthly_cap` (GHS 69,000) via `Math.min(gross, config.ssnit_monthly_cap)` — show a note when cap applies: *"SSNIT is capped at GHS 69,000 insurable earnings"*
- Tolerance: ±GHS 1 (rounding differences treated as "Correct")
- Shareable result card: exportable image via `expo-sharing` (new dependency — see §15)
- No account required to run the check; "Save this result" prompts sign-in
- Result card includes share text pre-written for WhatsApp: *"I used CediWise to check if my employer's deductions are correct. Check yours: cediwise.app"*

**Dependencies:** Add `expo-sharing` to `package.json` (see §15)

**Schema Changes:** None (client-side only)

**Edge Functions:** None needed

**Error Handling:**

- If salary input exceeds GHS 500,000/month → show warning: "This exceeds typical salary ranges. Results may not reflect special tax arrangements."
- If tax config fails to sync → use hardcoded 2026 fallback with badge: "Using cached tax rates" (existing behavior in `getActiveTaxConfig()`)

**Analytics Events (PostHog):**

- `paye_verification_started` (properties: `source`)
- `paye_verification_completed` (properties: `result_state`, `salary_range`)
- `paye_verification_shared` (properties: `channel`)

All events fire via `posthog.capture()`. Offline events are automatically queued by the PostHog SDK.

**Offline Strategy:** Fully offline — uses existing `getActiveTaxConfig()` with local fallback

**Multi-Platform Scope:** Mobile app only. Web salary calculator page (`cediwise-web-official/src/routes/salary-calculator`) should link to the app for verification.

---

#### F-02: "Survive the Month" Cash Flow Engine

**Priority:** P0
**Tier:** Smart Budget (primary paid conversion hook)
**Builds on:** Existing budgeting module (cycle-based, recurring expenses, Zustand stores)
**Effort:** Medium — new calculation layer + home screen widget

**Description:**
Extend the budgeting module with a predictive cash flow engine. The core output is: the **exact date money runs out** if current spending continues. Secondary output: a **"Safe to Spend Today"** figure that updates daily.

**User Story:**

> As someone who is always broke before month-end, I want to see the exact date I will run out of money so I can change something now, not when it's too late.

**Acceptance Criteria:**

- New home screen widget (top of budgeting dashboard):
  - **"Safe to Spend Today: GHS [X]"** — updates at midnight
  - **"Money runs out: [Date] · [N] days away"** — red when ≤ 7 days
- Setup flow (first-time, or on salary reset):
  - Prompt: "What is your net monthly salary?" (pre-filled from `profiles.stable_salary` if the user has completed budget setup)
  - Prompt: "When do you usually get paid?" (pre-filled from `profiles.payday_day` — **reuse existing column, do NOT create a new one**)
  - Fixed expense import: pull from existing `recurringExpensesStore`
- Daily burn rate formula: `(fixed_monthly_expenses + trailing_variable_avg × (30 / data_days)) / days_in_month`
  - **Minimum data threshold:** If <3 days of transaction data exist, show: *"Log a few more transactions to see your projection"* instead of a potentially misleading burn rate
  - **Warm-up period:** For 3–6 days of data, show projection with qualifier: *"Based on [N] days of data — accuracy improves over time"*
  - **Full projection:** After 7+ days of data, show full projection without qualifier
- Run-out date: `current_balance / daily_burn_rate`
- Safe to Spend Today: `current_balance - (daily_burn_rate × remaining_days_in_month)`
- Recalculates in real-time after each logged transaction
- Push notification trigger (via existing FCM): run-out date ≤ 7 days → *"⚠️ At current spending, you run out of money in [N] days."* (max once per 48 hours)
- Salary reset: on the configured `payday_day` of each month, prompt — *"Did your salary arrive? Confirm your new balance to reset your month."*
- Works offline (on-device calculation); syncs balance update to Supabase on reconnect

**Schema Changes:**

```sql
-- Migration: 20260402_cash_flow_columns.sql
-- Add cash flow tracking to profiles. Reuses existing payday_day column.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS cash_flow_balance DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS cash_flow_monthly_income DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS cash_flow_last_reset TIMESTAMPTZ;

-- Non-negative constraints
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_cash_flow_balance_nonneg') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_cash_flow_balance_nonneg
      CHECK (cash_flow_balance IS NULL OR cash_flow_balance >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_cash_flow_income_nonneg') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_cash_flow_income_nonneg
      CHECK (cash_flow_monthly_income IS NULL OR cash_flow_monthly_income >= 0);
  END IF;
END $$;
```

> **Note:** `payday_day` already exists on `profiles` (added in `schema.sql`). We reuse it for cash flow salary day. No new `cash_flow_salary_day` column needed.

**Data Backfill (run after migration):**

```sql
-- Auto-populate monthly_income from income_sources for existing users
UPDATE public.profiles p
SET cash_flow_monthly_income = sub.total_income
FROM (
  SELECT user_id, SUM(amount) AS total_income
  FROM public.income_sources
  GROUP BY user_id
) sub
WHERE p.id = sub.user_id
  AND p.cash_flow_monthly_income IS NULL;
```

**Sync Layer Updates:**

- Add `cash_flow_balance`, `cash_flow_monthly_income`, `cash_flow_last_reset` to the `upsert_profile` mutation payload in `budgetSync.ts`
- These fields sync via the existing `upsert_profile` mutation kind — no new mutation kind needed

**Edge Functions:**

- `daily-cash-flow-check` — runs at 06:00 daily, queries users with run-out ≤ 7 days, dispatches FCM via existing notification system

**Error Handling:**

- If burn rate is 0 (no transactions yet) → show "Log some transactions to see your projection"
- If "Safe to Spend" goes negative → show "You've exceeded your safe spending limit this month" with red warning state
- If salary reset is missed for 2+ months → prompt with "Your cash flow data is stale. Reset now?"

**Migration Strategy:**

- Existing users: Auto-populate `monthly_income` from existing `income_sources` table via backfill SQL above
- Existing users: Auto-import `fixed_monthly_expenses` from existing `recurringExpensesStore`
- First-run experience: Show a one-time "New: See exactly when you'll run out of money" tooltip linking to setup

**Analytics Events (PostHog):**

- `cash_flow_setup_completed` (properties: `salary_day`, `monthly_income`)
- `cash_flow_viewed` (properties: `days_to_runout`, `safe_to_spend`)
- `cash_flow_salary_reset` (properties: `new_balance`)
- `cash_flow_notification_fired` (properties: `days_remaining`)

**Offline Strategy:** Fully offline — all calculations client-side. Sync `cash_flow_balance` to Supabase on reconnect via existing mutation queue pattern.

---

#### F-03a: MoMo Quick-Add with Fee Tracking

**Priority:** P0
**Tier:** Smart Budget
**Builds on:** Existing transaction logging in budgeting module
**Effort:** Low — UI enhancement + MoMo fee category

**Description:**
Reduce manual entry friction with a fast-path transaction logger optimized for MoMo transactions. One-tap access, pre-filled categories, and automatic MoMo fee tracking.

**User Story:**

> As a heavy MoMo user, I want to log transactions in under 5 seconds so I actually keep my budget up to date.

**Acceptance Criteria:**

- Floating action button on budget screen: "Quick Add MoMo"
- Pre-set amount buttons: GHS 5, 10, 20, 50, 100, 200, 500
- Quick category selector: Send Money, Receive, Pay Merchant, Airtime, Bill, Cash Out
- Optional MoMo fee field: "Was there a fee?" → amount input
- MoMo fees tracked in dedicated sub-category: "Mobile Money Fees"
- Monthly fee summary banner: *"You paid GHS [X] in MoMo fees this month"*
- Transaction logged in under 3 taps
- Works fully offline

**Schema Changes:** None (uses existing `budget_transactions` table with new category)

**Edge Functions:** None

**Analytics Events (PostHog):**

- `momo_quick_add_used` (properties: `transaction_type`, `amount`, `has_fee`)
- `momo_fee_tracked` (properties: `amount`)
- `momo_fee_banner_viewed` (properties: `monthly_total`)

**Offline Strategy:** Fully offline — uses existing transaction logging + mutation queue

---

#### F-04: GRA VAT Compliance Dashboard

**Priority:** P0
**Tier:** SME Ledger
**Builds on:** Existing VAT engine (`utils/vatEngine.ts`) + threshold monitoring + sales ledger
**Effort:** Low-Medium — visualization + actionability layer on existing data

**Description:**
Expand the existing VAT threshold monitoring from a passive notification into a full compliance dashboard. Add VAT payable estimates, registration deadline guidance, and penalty cost preview.

The existing `vatEngine.ts` already handles threshold states (`ok`, `warning_60`, `approaching_80`, `over_threshold`, `services_no_threshold`). This feature adds visualization, projections, and actionability on top of existing calculations.

**User Story:**

> As an SME owner, I want to see exactly how close I am to the VAT threshold, what I'll owe when I cross it, and what the penalty is if I don't register in time.

**Acceptance Criteria:**

- VAT Compliance widget on SME dashboard (replaces the current simple alert):
  - Radial progress: `cumulative_annual_revenue / 750,000` with exact GHS figures
  - Color states: Green (<60%), Amber (60–85%), Red (85–100%), Alert banner (≥100%)
  - Uses existing `getThresholdInfo()` from `vatEngine.ts` for status
- Estimated VAT liability: `cumulative_revenue × 20%` — shown as *"If you were VAT-registered, you would owe GHS [X] this period"*
- Projection: *"At your current rate, you'll cross the threshold in approximately [N] months"*
- At 85%: push notification → threshold warning with projected crossing date
- At 100%: persistent in-app banner → *"You have exceeded the GHS 750,000 threshold. Operating unregistered now carries GRA penalties."* + CTA: "What happens now?" → opens penalty explainer (see F-11)
- Service provider mode: uses existing `services_no_threshold` status from `vatEngine.ts` — shows different copy explaining mandatory registration
- Quarterly VAT summary: exportable PDF/CSV using existing `computeTotals()` data
- All threshold values and penalty rates stored in Supabase remote config (not hardcoded) — admin-updatable without app release

**Schema Changes:** None (uses existing SME ledger tables + `vatEngine.ts` computations)

**Edge Functions:**

- `vat-threshold-checker` — runs weekly, queries SME users approaching threshold, dispatches FCM (can share cron infrastructure with F-12)

**Error Handling:**

- If no transactions logged → show "Start logging sales to track your VAT threshold"
- If business type is services/mixed → show mandatory registration notice instead of threshold progress
- If fiscal year turnover calculation returns 0 → show "No sales in current fiscal year"

**Analytics Events (PostHog):**

- `vat_dashboard_viewed` (properties: `threshold_percentage`, `business_type`)
- `vat_threshold_warning_shown` (properties: `percentage`, `months_to_threshold`)
- `vat_export_generated` (properties: `period`, `format`)

**Offline Strategy:** Uses existing SME offline data (`smeStorage.ts`). Projection calculations run client-side. Sync on reconnect via existing `smeSync.ts`.

---

#### F-11: GRA Penalty Calculator

**Priority:** P0
**Tier:** Free (conversion tool — makes the cost of non-compliance concrete)
**Builds on:** Nothing — standalone screen
**Effort:** Low

**Description:**
A calculator that shows users the exact financial cost of non-compliance (missed PAYE, unregistered VAT, missing records). Makes the abstract risk of not paying for CediWise concrete and quantified. This is a primary conversion driver — users who see their potential penalty are far more likely to subscribe.

**User Story:**

> As an SME owner, I want to know what the actual penalty is if GRA audits me without records, so I can decide if the subscription is worth it.

**Acceptance Criteria:**

- Inputs: business type (individual / SME), estimated monthly revenue, months since last GRA filing, VAT-registered (Y/N)
- Outputs (per Revenue Administration Act, 2016 — **Act 915**):
  - Estimated back taxes owed
  - Late filing penalty: **GHS 500 initial + GHS 10/day** continuing (per Act 915, §73)
  - Late payment interest: **125% of Bank of Ghana Monetary Policy Rate**, compounded monthly on outstanding tax (per Act 915, §69). Current BoG MPR: ~29% → effective interest rate: ~36.25%/year
  - **Total exposure: GHS [X]** (large, prominent)
- BoG Monetary Policy Rate fetched from Supabase remote config (admin-updatable when BoG changes the rate)
- Comparison footer: *"CediWise SME Shield costs GHS [Y]/year. This potential penalty = [Z]× your annual subscription."*
- CTA: "Protect your business — Start free trial" → Play Store / app deep link
- Disclaimer: *"Estimates based on Revenue Administration Act 2016 (Act 915). The interest rate is tied to the Bank of Ghana Monetary Policy Rate and changes periodically. Consult a GRA-registered tax consultant for exact figures."*
- No PII required; fully anonymous; no Supabase write
- All penalty parameters (GHS 500 initial, GHS 10/day, 125% multiplier, current BoG MPR) stored in Supabase remote config — admin-updatable without app release

**Schema Changes:** None (client-side only)

**Edge Functions:** None

**Error Handling:**

- If penalty rates change → update via Supabase remote config
- If user inputs extreme values (revenue > GHS 10M/month) → show "Consult a tax professional for complex cases"

**Analytics Events (PostHog):**

- `penalty_calculator_used` (properties: `business_type`, `total_exposure`)
- `penalty_cta_clicked`

**Multi-Platform Scope:** Ship on both mobile app AND web (`cediwise-web-official`). The web version is a primary landing page conversion driver.

---

### P1 FEATURES

---

#### F-05: Debt Interest Destroyer

**Priority:** P1
**Tier:** Smart Budget
**Builds on:** Existing debt dashboard + existing loan amortization calculator
**Effort:** Low-Medium — math layer on top of existing data

**Description:**
Transform the passive debt tracker into an active payoff optimizer. Show the true cost of debt in interest paid over the loan term, model the impact of extra payments, and recommend a payoff strategy.

**User Story:**

> As someone with multiple loans, I want to see exactly how much interest I'll pay at minimum repayments — and how much I save by paying GHS 100 extra per month.

**Acceptance Criteria:**

- Per loan card: add "True Cost" section:
  - "Total interest you'll pay at current rate: GHS [X]"
  - "Total you'll pay back (principal + interest): GHS [X]"
- Interactive slider on each loan: "Pay GHS [0–2,000] extra per month" → real-time updates:
  - New payoff date
  - Interest saved: **bold, large font, high contrast**
  - *"Pay GHS [Y] extra/month → save GHS [Z] in interest"*
- Multi-loan optimizer: Avalanche (highest APR first) vs. Snowball (smallest balance first) toggle
  - Total interest difference between strategies shown
  - Recommended strategy highlighted with plain-language explanation
- Informal loan support (new loan type):
  - Fields: Lender Name, Monthly Flat Fee (GHS), Total Amount Owed, Start Date
  - Note: informal loans use flat fees, not APR — app handles both models
- Payment reminder: user sets due date → FCM push notification 3 days before
- "Share reminder via WhatsApp" — pre-fills a message the user can send to themselves

**Schema Changes:**

```sql
-- Migration: 20260402_debt_informal_fields.sql
ALTER TABLE public.debts
  ADD COLUMN IF NOT EXISTS informal BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS lender_name TEXT,
  ADD COLUMN IF NOT EXISTS monthly_flat_fee DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS payment_due_day INT,
  ADD COLUMN IF NOT EXISTS payoff_strategy TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'debts_payment_due_day_check') THEN
    ALTER TABLE public.debts ADD CONSTRAINT debts_payment_due_day_check
      CHECK (payment_due_day IS NULL OR (payment_due_day >= 1 AND payment_due_day <= 31));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'debts_payoff_strategy_check') THEN
    ALTER TABLE public.debts ADD CONSTRAINT debts_payoff_strategy_check
      CHECK (payoff_strategy IS NULL OR payoff_strategy IN ('avalanche', 'snowball'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'debts_monthly_flat_fee_nonneg') THEN
    ALTER TABLE public.debts ADD CONSTRAINT debts_monthly_flat_fee_nonneg
      CHECK (monthly_flat_fee IS NULL OR monthly_flat_fee >= 0);
  END IF;
END $$;
```

**Type System Updates Required:**
Update `types/budget.ts` `Debt` type to add:

```typescript
informal?: boolean;
lenderName?: string | null;
monthlyFlatFee?: number | null;
paymentDueDay?: number | null;
payoffStrategy?: 'avalanche' | 'snowball' | null;
```

**Sync Layer Updates Required:**

- Update `debtStore.ts` → `toDebtRow()` to include: `informal`, `lender_name`, `monthly_flat_fee`, `payment_due_day`, `payoff_strategy`
- Update `debtStore.ts` → `debtFromRow()` to parse: `row.informal`, `row.lender_name`, `row.monthly_flat_fee`, `row.payment_due_day`, `row.payoff_strategy`
- Update `AddDebtParams` type to include new optional fields
- No new mutation kinds needed — existing `insert_debt` and `update_debt` handle arbitrary payloads

**Edge Functions:**

- `debt-payment-reminder` — fires at 09:00 on `(due_date - 3 days)` per user timezone

**Error Handling:**

- If interest rate is 0 (informal loan) → show "Flat fee model — total cost = monthly_fee × months_remaining"
- If extra payment exceeds monthly income → show warning: "This exceeds your safe spending limit"
- If payoff date extends beyond 30 years → cap at 30 years, show warning

**Analytics Events (PostHog):**

- `debt_true_cost_viewed` (properties: `loan_type`, `total_interest`)
- `debt_optimizer_used` (properties: `strategy`, `extra_payment`, `interest_saved`)
- `debt_reminder_scheduled` (properties: `due_date`)
- `informal_loan_added` (properties: `has_flat_fee`)

---

#### F-06: Cedi Purchasing Power Tracker

**Priority:** P1
**Tier:** Smart Budget
**Builds on:** Existing charting components from Spending Insights
**Effort:** Medium — external API integration for exchange rates

**Description:**
Show users what their GHS savings are actually worth today in real purchasing power — not just nominal value. Surface actionable alternatives using the T-bill data already in the app.

**User Story:**

> As someone holding GHS savings, I want to know what my money is actually worth today compared to when I saved it, so I can decide if I need to move it somewhere better.

**Acceptance Criteria:**

- Input: saved amount (GHS) + month/year it was saved
- Output:
  - *"Your GHS [X] saved in [Month Year] has the purchasing power of GHS [Y] today"*
  - Percentage loss in real terms
  - USD equivalent at both the saved date and today
- Hard currency toggle: view all budget figures in USD (live rate from GhanaAPI — Bank of Ghana source)
- 12-month GHS/USD depreciation chart (uses existing charting components)
- "What can I do?" CTA — pulls from existing T-bill data in literacy calculators:
  - Current 91-day, 182-day, 364-day T-bill rates
  - *"GHS [X] in a 91-day T-bill at [rate]% → GHS [Y] in 91 days"*
  - Informational only — no transaction execution
- Data freshness: exchange rate badge shows "Rates as of [Date]"
- Exchange rates sourced from external API — cached in Supabase, not fetched on every render

**Exchange Rate API Provider — RESOLVED:**
**[GhanaAPI](https://ghana-api.dev)** (`api.ghana-api.dev`) — a Ghana-specific REST API sourcing official Bank of Ghana rates.


| Detail          | Value                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------ |
| Base URL        | `https://api.ghana-api.dev/api/v1`                                                                                 |
| Current rates   | `GET /exchange-rates/current?currencies=USD`                                                                       |
| Multi-currency  | `GET /exchange-rates/current?currencies=USD,EUR,GBP`                                                               |
| Data source     | Bank of Ghana (official)                                                                                           |
| Auth            | No API key required for basic queries                                                                              |
| Response format | JSON: `[{"baseCurrency":"GHS","targetCurrency":"USD","rate":0.0909,"provider":"bank-of-ghana","timestamp":"..."}]` |
| Cost            | Free / community-driven                                                                                            |
| Fallback        | ExchangeRate-API (free tier: 1,500 req/mo) if GhanaAPI is unreachable                                              |


> **Note:** The response returns `rate` as GHS→USD (e.g., `0.0909`). Compute `usd_ghs = 1/rate` for display purposes.

**Schema Changes:** None — exchange rates are fetched directly from GhanaAPI and cached locally.

**Data Fetching Strategy (Client-Side Only):**

- Call GhanaAPI directly from `utils/exchangeRate.ts` — no Supabase table, no edge function
- **Stale-while-revalidate:** Cache the last response in AsyncStorage with a timestamp. On screen open:
  1. Immediately display cached rate (if <24 hours old)
  2. Fetch fresh rate from GhanaAPI in background
  3. Update display + cache when response arrives
- **Cache key:** `@cediwise_exchange_rates`
- **Cache TTL:** 24 hours (rates don't change intra-day for BoG)
- **If GhanaAPI fails:** Use cached rate with "Rates as of [stale date]" badge. If cache is empty, try ExchangeRate-API as fallback.
- **If both APIs fail and no cache:** Show "Exchange rates unavailable. Check back later."
- **No edge function needed** — this is a pure client-side fetch + cache pattern, consistent with the existing `getActiveTaxConfig()` pattern in `taxSync.ts`

**Edge Functions:** None

**Error Handling:**

- If GhanaAPI fails → use AsyncStorage cached rate with "Rates as of [stale date]" badge
- If cache is empty and GhanaAPI fails → try ExchangeRate-API fallback
- If both APIs fail and no cache → show "Exchange rates unavailable. Check back later."
- If T-bill data unavailable → hide CTA section with "T-bill rates coming soon"

**Analytics Events (PostHog):**

- `purchasing_power_checked` (properties: `amount`, `saved_month`, `current_value`)
- `usd_toggle_used`
- `tbill_cta_clicked`

---

#### F-07: GRA-Compliant Invoice Generator

**Priority:** P1 (already committed for Q2 — this spec formalizes it)
**Tier:** SME Ledger
**Builds on:** Existing SME sales ledger entries
**Effort:** Medium — PDF generation + invoice data model

> **Regulatory context:** The E-VAT digital invoicing mandate is **already in effect** under the Value Added Tax Act, 2025 (Act 1151), effective January 1, 2026. The VAT Flat Rate Scheme has been abolished — all VAT-registered businesses must operate under the standard 20% rate. Full GRA E-VAT compliance requires GRA-certified software with SDC codes and QR codes. Until CediWise obtains GRA certification, invoices generated by F-07 should be labeled as **"Commercial Invoice"** (not "GRA E-VAT Invoice"). This feature provides record-keeping compliance and professional invoicing; full E-VAT SDC integration is a future enhancement.

**Description:**
Generate professional PDF invoices from logged sales entries. Satisfies Act 1151's digital record-keeping requirements and gives SME owners a client-ready document in one tap. Positions CediWise as the path to full E-VAT compliance.

**User Story:**

> As an SME owner, I want to generate a proper invoice from a sale I've already logged so I can send it to my customer and have it if GRA audits me.

**Acceptance Criteria:**

- "Generate Invoice" action on any sales entry in SME ledger
- Auto-populated fields: business name, TIN (if entered), buyer name, line items + amounts, VAT breakdown, invoice date, unique invoice number
- Invoice number format: `CW-[YEAR]-[TIMESTAMP_MS]` — naturally unique, no sequence table needed
- VAT breakdown (when VAT-registered): three separate lines per Act 1151 — **VAT 15%** + **NHIL 2.5%** + **GETFund 2.5%** = 20% total. Do NOT show as a single "20% VAT" line.
- VAT line: displayed only if user has marked business as VAT-registered; hidden with note *"Add your TIN to enable VAT invoices"* if not
- Invoice label: "Commercial Invoice" (not "E-VAT Invoice" — requires GRA SDC certification)
- Record retention notice on invoice history screen: *"Act 1151 requires businesses to retain records for at least 6 years."*
- PDF output: download to device + share via WhatsApp or email in one tap (via `expo-sharing` — new dependency)
- Business customization: logo upload (stored in Supabase Storage), business address, color accent
- Invoice history: searchable list with status (Draft / Sent / Paid)
- "Mark as Paid" on an invoice → automatically updates the corresponding ledger entry status
- GRA Export: batch export of all invoices for a date range as a ZIP (this is the "GRA Export" committed for Q2)
- TIN field validation: format `GH-[digits]` or Ghana 11-digit TIN format

**Invoice Number Collision Strategy:**
Format: `CW-[YEAR]-[TIMESTAMP_MS]` (e.g., `CW-2026-1743523847291`). On the rare collision (same millisecond), the DB `UNIQUE` constraint on `invoice_number` will reject. Client retries with `CW-[YEAR]-[TIMESTAMP_MS]-[2-digit random]` (e.g., `CW-2026-1743523847291-42`). Maximum 3 retries before showing error.

**Schema Changes:**

```sql
-- Migration: 20260402_invoices.sql
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL UNIQUE,
  business_name TEXT NOT NULL,
  business_tin TEXT,
  buyer_name TEXT NOT NULL,
  line_items JSONB NOT NULL,
  subtotal DECIMAL(12,2) NOT NULL,
  vat_amount DECIMAL(12,2) DEFAULT 0,
  total DECIMAL(12,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid')),
  invoice_date DATE NOT NULL,
  due_date DATE,
  pdf_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS invoices_user_id_idx ON public.invoices(user_id);
CREATE INDEX IF NOT EXISTS invoices_status_idx ON public.invoices(status);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS invoices_self ON public.invoices;
CREATE POLICY invoices_self ON public.invoices
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS invoices_updated_at ON public.invoices;
CREATE TRIGGER invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
```

**Edge Functions:**

- `generate-invoice-pdf` — server-side PDF generation (Deno + `pdf-lib`)
- `batch-export-invoices` — ZIP generation for GRA export

**Error Handling:**

- If PDF generation fails → retry once, then show "Invoice saved but PDF generation failed. Try again."
- If invoice number collision detected → append random suffix and retry (max 3 attempts)
- If logo upload exceeds 200KB → auto-compress via `expo-image-manipulator` before upload

**Analytics Events (PostHog):**

- `invoice_generated` (properties: `has_vat`, `has_logo`)
- `invoice_shared` (properties: `channel`)
- `invoice_marked_paid`
- `gra_export_downloaded` (properties: `period`, `invoice_count`)

---

#### F-09: Tax Optimizer — Tier 3 Pension Modeler

**Priority:** P1
**Tier:** Smart Budget
**Builds on:** Existing salary calculator (uses `computeGhanaTax2026Monthly()` from `utils/ghanaTax.ts`)
**Effort:** Low — slider + recalculation on existing PAYE engine

**Description:**
Add a "What If" Tier 3 modeler to the salary calculator showing how voluntary pension contributions legally reduce PAYE — with the net monthly saving displayed instantly.

**User Story:**

> As a salary worker, I want to see how much tax I save if I contribute to Tier 3 pension, so I can decide if it's worth doing.

**Acceptance Criteria:**

- Expandable "Tax Optimization" section below PAYE result (collapsed by default)
- Slider: "Monthly Tier 3 Contribution: GHS [0 → max]" — max capped at **16.5% of basic monthly salary** (NPRA tax-exempt ceiling for employed workers). For self-employed users (if `life_stage` = informal/gig), display note: *"Self-employed individuals may qualify for up to 35% — consult your fund manager."*
- Real-time recalculation on slider move:
  - New taxable income (gross − SSNIT − Tier 3 contribution)
  - New PAYE amount
  - Monthly tax saving (in GHS)
  - Annual tax saving (monthly × 12)
  - New net take-home
- Copy: *"Tier 3 contributions reduce your taxable income. This is a legal, GRA-recognized method."*
- Disclaimer: *"Tier 3 is a long-term commitment. Withdrawals before 10 years are subject to a 15% tax (except for primary mortgage financing). Contributions above 16.5% of basic salary are not tax-exempt. Consult an NPRA-licensed fund manager."*
- CTA: "View NPRA-approved providers" → external link to NPRA website

**Implementation Note:** The `computeGhanaTax2026Monthly()` function accepts a `grossMonthly` parameter. To model Tier 3, call it with `grossMonthly - tier3Contribution` to get the reduced PAYE. No changes to the tax engine needed — pure UI logic.

**Schema Changes:** None (client-side only)

**Edge Functions:** None

**Error Handling:**

- If NPRA cap changes → update via Supabase remote config; show "Cap updated" toast if user has active session
- If contribution exceeds 16.5% of basic salary → show warning: "Contributions above 16.5% of basic salary are not tax-exempt"

**Analytics Events (PostHog):**

- `tier3_modeler_opened`
- `tier3_contribution_simulated` (properties: `amount`, `tax_saved_monthly`, `tax_saved_annual`)
- `npra_providers_clicked`

---

#### F-12: Smart Notification Engine

**Priority:** P1
**Tier:** All
**Builds on:** Firebase FCM + Expo Notifications (already in stack)
**Effort:** Medium — configuration and edge function scheduling

**Description:**
Replace passive app usage with a push notification layer that creates urgency at the right moment. Replace generic pings with specific, high-signal messages tied to the user's actual financial state.

> **⚠️ Deduplication with existing local notifications:** The current `notifications.ts` schedules local daily/weekly reminders at 18:00 via `Notifications.scheduleNotificationAsync()`. When F-12 ships, **replace** the local daily expense reminder with the server-side `notification-scheduler`. Cancel the existing local reminder on app update. The "2 pushes per day" cap counts both local and server-side notifications — the server MUST query the delivery log to enforce this.

**Notification Triggers:**


| ID   | Trigger                                                   | Message                                                                             | Tier   | Channel |
| ---- | --------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------ | ------- |
| N-01 | Salary day approaching (payday_day - 1)                   | *"Salary day is coming. Your budget is ready."*                                     | Free   | FCM     |
| N-02 | Run-out date ≤ 7 days                                     | *"⚠️ At current spending, you run out of money in [N] days."*                       | Budget | FCM     |
| N-03 | Budget category > 80% spent                               | *"You've used 82% of your food budget with 12 days left."*                          | Budget | FCM     |
| N-04 | VAT threshold ≥ 85%                                       | *"You're GHS [X] from the VAT threshold. You need to register before crossing it."* | SME    | FCM     |
| N-05 | PAYE remittance deadline (15th of month — fires on 12th)  | *"PAYE remittance is due on the 15th. Your export is ready."*                       | SME    | FCM     |
| N-09 | SSNIT remittance deadline (14th of month — fires on 11th) | *"SSNIT contributions are due on the 14th. Ensure your records are up to date."*    | SME    | FCM     |
| N-06 | Susu contribution due                                     | *"[Member] hasn't paid their susu this cycle. Send a reminder?"*                    | Budget | FCM     |
| N-07 | Debt payment due in 3 days                                | *"Your [Loan] payment of GHS [X] is due in 3 days."*                                | Budget | FCM     |
| N-08 | MoMo fee milestone (monthly)                              | *"You've paid GHS [X] in MoMo fees this month."*                                    | Budget | FCM     |


**Acceptance Criteria:**

- Notification preferences screen: each type individually toggleable on/off
- Hard cap: maximum **2 FCM pushes per user per day** (enforced server-side via delivery log query)
- Quiet hours: no pushes between 21:00–07:00 (enforced server-side using stored user timezone)
- User timezone: captured at account creation from `expo-localization`; stored in profiles table
- All triggers evaluated via Supabase Edge Functions on a scheduled cron (not client-side timers)
- Notification tap action: deep-links to the relevant screen (uses existing `handleNotificationNavigation` in `notifications.ts`)
- N-01 through N-08 are all opt-in by default except N-02 (run-out warning — opt-out only)
- **Migration:** On first app launch after F-12 ships, cancel the existing local daily reminder (`scheduleDailyExpenseReminder`) and migrate to server-side notifications

**Schema Changes:**

```sql
-- Migration: 20260402_notification_preferences.sql
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'Africa/Accra',
  ADD COLUMN IF NOT EXISTS notification_preferences JSONB DEFAULT '{}';
```

**Edge Functions:**

- `notification-scheduler` — unified cron that evaluates all triggers at 06:00 and 18:00 daily, respecting quiet hours, daily cap, and per-user notification preferences. Logs all deliveries to `announcement_deliveries` table.

**Error Handling:**

- If FCM token expired → refresh token on next app open, update Supabase record (existing behavior in `refreshPushTokenIfNeeded`)
- If notification delivery fails → log to PostHog analytics, do not retry (avoid spam)
- If user has no timezone → default to `Africa/Accra` (GMT)

**Analytics Events (PostHog):**

- `notification_sent` (properties: `notification_id`, `trigger`)
- `notification_opened` (properties: `notification_id`, `screen`)
- `notification_preferences_updated` (properties: `notification_id`, `enabled`)
- `notification_daily_cap_reached`

---

### P2 FEATURES

---

#### F-10: Receipt Vault

**Priority:** P2
**Tier:** SME Ledger
**Builds on:** Supabase Storage (already in stack), SME expense ledger
**Effort:** Medium-High — OCR + storage pipeline

**Description:**
Photo capture of physical receipts with on-device OCR auto-extraction, linked to SME expense entries. Satisfies the GRA requirement for businesses to retain records for 6 years.

**Dependencies:** Add `expo-image-picker` and `@react-native-ml-kit/text-recognition` to `package.json` (see §15)

**Acceptance Criteria:**

- "Add Receipt Photo" button on every SME expense entry
- Input methods: camera capture or gallery upload (`expo-image-picker` — new dependency)
- On-device OCR (Google ML Kit): extracts vendor name, amount, date — presented as editable pre-fill, not auto-saved
- Receipt image compressed to ≤ 200KB before upload and stored in Supabase Storage
- Receipt linked to expense entry; viewable inline on the entry detail screen
- Search: receipts searchable by vendor name, date range, amount
- Bulk export: all receipts for a selected date range as ZIP + index CSV
- "Send to Accountant" export: single PDF — all receipts as pages + ledger summary
- Storage usage indicator: *"You're using [X] MB of receipt storage"*
- Retention: 7 years minimum

**Schema Changes:**

```sql
-- Migration: 20260402_receipt_metadata.sql
CREATE TABLE IF NOT EXISTS public.receipt_metadata (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expense_id UUID,
  storage_path TEXT NOT NULL,
  vendor_name TEXT,
  amount DECIMAL(10,2),
  receipt_date DATE,
  ocr_confidence DECIMAL(3,2),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS receipt_metadata_user_id_idx ON public.receipt_metadata(user_id);
CREATE INDEX IF NOT EXISTS receipt_metadata_expense_id_idx ON public.receipt_metadata(expense_id);

ALTER TABLE public.receipt_metadata ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS receipt_metadata_self ON public.receipt_metadata;
CREATE POLICY receipt_metadata_self ON public.receipt_metadata
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
```

**Edge Functions:**

- `receipt-bulk-export` — generates ZIP + CSV for date range
- `receipt-accountant-export` — generates PDF with receipt images + ledger summary

---

## 6. Existing Feature Reframes

No engineering required. These are copy, label, and CTA changes only. Ship these before any P0 feature — they're the fastest way to change conversion.

**Scope: Changes apply to the mobile app (`cediwise-mobile-app`) AND the web marketing site (`cediwise-web-official`). Dashboard is excluded.**


| Screen             | Current Headline                          | New Headline                                                                                                       | Current CTA       | New CTA                                | Platform     |
| ------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------- | -------------------------------------- | ------------ |
| Homepage Hero      | "Smart money for Ghana"                   | "The average Ghanaian worker loses GHS 200–800/month to untracked expenses and incorrect deductions."              | "Get Started"     | "Find My Money Leaks"                  | Web + Mobile |
| Salary Calculator  | "Know exactly what stays in your pocket"  | "Is your employer calculating your deductions correctly?"                                                          | "Calculate"       | "Check My Deductions"                  | Mobile       |
| Budgeting Tool     | "Stay on track without spreadsheets"      | "Never run out of money before month end"                                                                          | "Start Budgeting" | "Find My Run-Out Date"                 | Web + Mobile |
| SME Ledger         | "Digital record-keeping for SMEs"         | "One GRA audit costs more than 3 years of CediWise."                                                               | "Start Tracking"  | "Protect My Business"                  | Web + Mobile |
| Debt Dashboard     | "Track your loans in one place"           | "How much is your debt actually costing you in total?"                                                             | "Add Debt"        | "See My Real Interest Cost"            | Mobile       |
| Financial Literacy | Standalone section with aspirational copy | Retire standalone page as primary nav; surface content contextually triggered by user's live data state            | "Learn More"      | Embedded in alerts (no standalone CTA) | Mobile       |
| Pricing Page       | No ROI framing                            | Add: *"CediWise Smart Budget costs GHS 180/year. The average PAYE overpayment we find: GHS 1,800/year. ROI: 10×."* | —                 | —                                      | Web          |


---

## 7. Pricing — Confirmed & Adjusted

Current pricing is not the problem. ROI framing is missing. No price changes recommended. Add the following to the pricing page:

**Add to each paid tier card:**

> Smart Budget: *"If you find one salary error, this pays for itself 10× over."*
> SME Ledger: *"One GRA penalty costs more than 3 years of this tier."*

**Quarterly pricing (confirmed from site):**

- Smart Budget: GHS 15/mo · GHS 39/quarter (save 13%)
- SME Ledger: GHS 25/mo · GHS 65/quarter (save 13%)

**Future premium add-on (planned):**

- Mono Integration (bank + MoMo auto-sync): +GHS 5/month when available

---

## 8. What Is Out of Scope


| Item                                              | Reason                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| MoMo SMS parsing                                  | Replaced by future Mono integration (bank + MoMo auto-sync) — higher quality, less maintenance |
| Direct MoMo API integration (real-time bank sync) | Requires MTN Ghana commercial partnership; not available to indie developers currently         |
| In-app bill payments (airtime, ECG, water)        | Requires payment processing license (BoG)                                                      |
| Credit scoring / credit building                  | Requires financial institution partnership                                                     |
| Real-time GRA API integration                     | GRA does not have a public API                                                                 |
| Investment execution (buy T-bills in-app)         | Regulated activity; informational-only is the correct scope                                    |


---

## 9. Non-Functional Requirements


| Requirement            | Spec                                                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Offline capability     | F-01, F-02, F-03a, F-05, F-09, F-11 must work fully offline. All new features integrate with existing mutation queue + sync pattern. Supabase offline sync on reconnect. |
| Performance            | Core screens < 2s on mid-range Android (2GB RAM, 4G).                                                                                                                    |
| Data privacy           | All financial data encrypted in transit (TLS 1.3). Supabase RLS enforced on all user tables — **including all new tables in this FRD**.                                  |
| GRA data accuracy      | All tax brackets, VAT rates, thresholds, and penalty rates stored in Supabase remote config — admin-updatable without an app release. Never hardcoded.                   |
| Accessibility          | All financial alert states (red/amber/green) must convey state via icon + text, not color alone.                                                                         |
| Security               | Supabase RLS enforced on all user data tables. Supabase Storage bucket policies: private (user-scoped). TLS 1.3 in transit.                                              |
| Receipt storage        | 7-year minimum retention. Image compression target: ≤ 200KB per receipt.                                                                                                 |
| Notification frequency | Hard cap: 2 FCM pushes per user per day. Quiet hours: 21:00–07:00.                                                                                                       |
| Analytics              | All events fire via PostHog `posthog.capture()`. PostHog SDK handles offline queuing automatically. No PII in event properties.                                          |


---

## 10. Success Metrics


| Metric                                 | Target (90 days post-launch) |
| -------------------------------------- | ---------------------------- |
| Free → Paid conversion rate            | ≥ 5%                         |
| D30 retention (paid users)             | ≥ 60%                        |
| PAYE verifications run (F-01)          | 10,000+                      |
| Shareable PAYE card shares             | 2,000+                       |
| MoMo quick-add transactions (F-03a)    | 25,000+                      |
| Cash flow setup completion rate (F-02) | ≥ 40% of active users        |
| Penalty calculator uses (F-11)         | 5,000+                       |
| Penalty calculator → trial conversion  | ≥ 8%                         |
| SME invoices generated (F-07)          | 500+                         |


---

## 11. Edge Function Inventory


| Function                    | Trigger            | Features      | Status     | Runtime |
| --------------------------- | ------------------ | ------------- | ---------- | ------- |
| `paystack-webhook`          | HTTP webhook       | Subscriptions | **EXISTS** | Deno    |
| `daily-cash-flow-check`     | Cron 06:00 daily   | F-02          | NEW        | Deno    |
| `vat-threshold-checker`     | Cron weekly        | F-04          | NEW        | Deno    |
| `debt-payment-reminder`     | Scheduled per loan | F-05          | NEW        | Deno    |
| `generate-invoice-pdf`      | HTTP (on-demand)   | F-07          | NEW        | Deno    |
| `batch-export-invoices`     | HTTP (on-demand)   | F-07          | NEW        | Deno    |
| `notification-scheduler`    | Cron 06:00 + 18:00 | F-12          | NEW        | Deno    |
| `receipt-bulk-export`       | HTTP (on-demand)   | F-10          | NEW        | Deno    |
| `receipt-accountant-export` | HTTP (on-demand)   | F-10          | NEW        | Deno    |


> **Runtime note:** All new edge functions use Deno, consistent with the existing `paystack-webhook`.

---

## 12. Release Sequence

```
IMMEDIATE (Before P0 features — no engineering):
  └── Section 6: All headline, label, and CTA reframes (both mobile + web)
  └── Pricing page ROI framing additions (web only)

Month 1 (P0):
  ├── F-01: PAYE Verification Engine            [Low effort, high viral potential]
  ├── F-02: Survive the Month Cash Flow Engine  [Medium effort, core paid hook]
  ├── F-03a: MoMo Quick-Add with Fee Tracking   [Low effort, reduces manual friction NOW]
  ├── F-04: GRA VAT Compliance Dashboard        [Low-medium, builds on existing engine]
  └── F-11: GRA Penalty Calculator              [Low effort, high conversion driver]

Month 2–3 (P1):
  ├── F-05: Debt Interest Destroyer             [Low-medium, extends existing debt data]
  ├── F-06: Cedi Purchasing Power Tracker       [Medium, external API integration]
  ├── F-07: Invoice Generator & GRA Export      [COMMITTED TO USERS — hard Q2 deadline]
  ├── F-09: Tier 3 Pension Modeler              [Low, slider on existing PAYE engine]
  └── F-12: Smart Notification Engine           [Medium, FCM already in stack]

Month 4–6 (P2):
  └── F-10: Receipt Vault                       [Medium-high, OCR + storage pipeline]
```

---

## 13. Backlog


| Feature                | Notes                                                                                                  | Priority |
| ---------------------- | ------------------------------------------------------------------------------------------------------ | -------- |
| **Mono Integration**   | Bank + MoMo auto-sync via Mono API. Replaces SMS parsing entirely. Premium add-on (+GHS 5/month).      | Post-P2  |
| **Susu Group Tracker** | Digital rotating savings group tracker with viral B2C2C loop. Deferred until core retention is proven. | Post-P2  |


---

## 14. Resolved Questions

All questions from v2.2 have been resolved via research (April 2, 2026):


| #   | Question                     | Answer                                                                                                                                                                                            | Source                                                                        |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1   | NPRA Tier 3 cap              | **16.5% of basic salary** (employed); up to 35% for self-employed (needs NPRA confirmation). Contributions above cap are taxable. Early withdrawal (<10 years) incurs 15% tax.                    | PwC Ghana, ICLG, CedisPay, Standard Pensions                                  |
| 2   | GRA PAYE remittance deadline | **15th of the following month**. SSNIT due 14th (separate). Late filing: GHS 500 + GHS 10/day. Late payment interest: 125% of BoG MPR.                                                            | GRA.gov.gh, PwC, BDO Ghana                                                    |
| 3   | E-VAT / Invoice mandate      | **Already in effect** under Act 1151 (Jan 1, 2026). VAT Flat Rate abolished. Full E-VAT requires GRA-certified SDC — CediWise invoices labeled "Commercial Invoice" until certification obtained. | GRA, WebHuk, Fonoa, Prymage                                                   |
| 4   | Storage budget               | **No limit** for now. Supabase Pro includes 100GB; excess at $0.021/GB/month. Keep 200KB/receipt compression target.                                                                              | Product decision                                                              |
| 5   | Exchange rate API            | **GhanaAPI** (`api.ghana-api.dev`) — free, Bank of Ghana source, no API key needed. Fallback: ExchangeRate-API.                                                                                   | Verified live: `GET /exchange-rates/current?currencies=USD` returns BoG rates |


### Remaining Open Item

1. **Self-employed Tier 3 cap verification:** The 35% cap for self-employed/informal sector workers needs direct NPRA confirmation before extending F-09 for persona P3 (Kwame). Safe default: use 16.5% for all users.

---

## 15. New Dependencies Required


| Feature    | Package                                 | Purpose                                            |
| ---------- | --------------------------------------- | -------------------------------------------------- |
| F-01, F-07 | `expo-sharing`                          | Share result cards and invoices via WhatsApp/email |
| F-10       | `expo-image-picker`                     | Camera capture and gallery for receipt photos      |
| F-10       | `@react-native-ml-kit/text-recognition` | On-device OCR for receipt data extraction          |
| F-07       | `expo-image-manipulator`                | Auto-compress logos before upload                  |


> **Note:** All packages must be compatible with Expo SDK ~54 managed workflow. Verify compatibility before installing.

---

## 16. Migration Naming Convention

All new SQL migrations MUST follow the existing naming pattern:

```
YYYYMMDD_descriptive_name.sql
```

Place in: `cediwise-mobile-app/supabase/migrations/`

**Migration order for this FRD:**

1. `20260402_cash_flow_columns.sql` (F-02)
2. `20260402_notification_preferences.sql` (F-12)
3. `20260402_debt_informal_fields.sql` (F-05)
4. `20260402_invoices.sql` (F-07)
5. `20260402_receipt_metadata.sql` (F-10)

---

## 17. Analytics Implementation Guide

**Provider:** PostHog (already installed — `posthog-react-native` v4.39.0)
**Configuration:** `_layout.tsx` wraps app in `<PostHogProvider>`

**How to fire events:**

```typescript
import { usePostHog } from 'posthog-react-native';

const posthog = usePostHog();
posthog.capture('event_name', { property: 'value' });
```

**Offline behavior:** PostHog SDK queues events automatically when offline and flushes on reconnect. No custom offline logic needed.

**Naming convention:** `snake_case` for all event names and properties.

**PII policy:** Never include phone numbers, names, emails, or financial balances in event properties. Use ranges (e.g., `salary_range: '5000-10000'`) instead of exact values.

---

*End of Document — v2.3*