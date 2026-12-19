# CW-MOB-07 — Salary, deductions, and tax

**Last reviewed:** 2026-12-12
**Verification update (2026-12-12):** Ten focused mobile Jest suites passed (269 tests) across PAYE/SSNIT, Ghana tax rules, tax sync, PAYE verification and cash-flow dependencies; scoped ESLint passed for the salary calculator. On iPhone 17 Pro (iOS 26.3.1), the revised comparison screen renders, but the calculator reports only built-in rules and correctly blocks comparison pending a validated server or cached rule. Offer inputs were cleared without saving. Malformed grouping is preserved for strict comparison validation. Positive comparison remains blocked by the missing validated tax rule; tax configuration migration, local database role behavior, hosted state and release remain unverified.
**Evidence status (2026-12-06):** Local source includes admin-owned rule provenance, a verifier ID, immutable published versions, activation validation, and the mobile cached-rule workflow. The verifier migration and existing provenance migration have not been applied as part of this work; no hosted or device behavior is claimed. Rechecked the 2026 GRA PAYE schedule and SSNIT rates/cap against official sources. Aligned SSNIT rounding before PAYE across the mobile shared calculator, literacy calculator, and website calculator. Focused tests pass: mobile 68 and web 8. Dashboard auth and tax-config tests pass (72); an optimized build compiled, but static generation attempted a read against the hosted URL in `cediwise-dashboard/.env.local`, which failed at DNS. The local Supabase API is not running on 127.0.0.1:54321, so local runtime configuration and role behavior remain unverified. The web input ceiling and lack of a payroll-period selector remain limitations; do not infer historical schedule selection from the current effective-date checks. The GRA 2024 amendment notice also lists annual band widths summing to GH¢605,000 while stating the top threshold as GH¢600,000; resolve that inconsistency before encoding pre-September 2026 monthly rules.

## 1. Purpose and problem solved

Estimates take-home pay and statutory deductions for budget planning, salary comparison and financial education. The SME side of the product separately estimates VAT obligations.

## 2. Target user and expected outcome

Employees and self-employed users who need an understandable estimate of net salary, PAYE/SSNIT deductions, or VAT exposure. Expected outcome: enter income and relevant assumptions, receive a calculation and use it in planning. It is an estimate, not an official assessment.

## 3. Current capabilities and journey

Mobile salary, home/budget, vitals, preference bootstrap and literacy PAYE/SSNIT calculations read the shared tax config when a validated server/cache rule is available. The salary screen exposes provenance and labels its bundled first-run fallback. Other mobile consumers retain the bundled 2026 rule when no usable validated config is available. Successful server rules are cached with their server update time and rule year, refreshed at startup/foreground, and remain usable offline until replaced by a newer valid rule. Public website salary tools still calculate locally. Dashboard administrators can create, activate, update and delete tax configuration rows. SME ledger applies a separate VAT engine.

## 4. Screens, state, services, persistence

- Mobile: cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/salary-calculator.tsx; app/(tabs)/(home,budget,learn,business)/budget/income.tsx; app/(tabs)/(home,budget,learn,business)/literacy/calculator/[calcId].tsx; home, vitals and budget-preference flows.
- Mobile calculations/config: utils/ghanaTax.ts, utils/taxSync.ts, utils/payeVerification.ts, calculators/paye-ssnit.ts.
- Web: cediwise-web-official/src/lib/ghanaTax.ts; src/components/calculator/SalaryCalculatorWidget.tsx; salary-calculator and try-salary-calculator routes.
- Admin/backend: cediwise-dashboard/app/(dashboard)/tax-config/ and lib/actions/tax-config.ts; Supabase tax_config table and related migrations.
- VAT counterpart: cediwise-mobile-app/utils/vatEngine.ts.

## 5. Business rules, validation, calculations, edge cases

Verified source contains separate calculation paths: mobile PAYE/SSNIT consumers share remote config plus a bundled fallback; web remains bundled; VAT remains a separate engine. Mobile literacy PAYE/SSNIT now maps the shared config into the calculator. Their resident 2026 monthly PAYE bands are aligned. Reliefs, pension assumptions, contribution bases and rounding still affect outputs and are not fully modeled across every surface.

**Verified 2026 resident monthly PAYE rule:** GRA publishes GHS 588 at 0%; next 80 at 5%; next 100 at 10%; next 2,900 at 17.5%; next 16,000 at 25%; next 30,332 at 30%; excess over GHS 50,000 at 35%, effective 1 September 2026. Mobile and web fallbacks and the literacy calculator were aligned to this schedule. The Docker-local active Ghana 2026 `tax_config` row has matching bands, a 5.5% employee rate, a 13% employer rate, a 2.5% employer Tier 2 rate and a GHS 69,000 cap. This does not establish hosted/production configuration state.

**Verified VAT threshold update (2026-11-26):** GRA Act 1151 sections 6 and 44 and its implementation guideline support a rolling 12-month goods threshold, excluding VAT/NHIL/GETFund from taxable-supply value; service suppliers generally have no threshold unless directed otherwise. The SME monitor now uses a trailing 12-month taxable-value total, distinguishes exactly GHS 750,000 from an exceedance, and asks users with a mixed business profile to review supply classification. Forecast-based early registration, exemptions, and actual displayed totals still need dedicated fixtures and device checks. See the [financial rule source ledger](../../audits/FINANCIAL_RULE_SOURCE_LEDGER.md).

**Payroll display correction (2026-11-26):** SSNIT's annual report and Act 766 describe 2.5% of pensionable pay transferred from first-tier contributions to the National Health Insurance Fund. This is not a separate employer-funded addition to the worker's salary deduction. The estimate continues to calculate take-home as gross less employee SSNIT and PAYE; the salary breakdown now labels the NHIF amount as an allocation and states that it is not an extra salary deduction. The local `tax_config` schema has no transfer-rate field, so the mobile display uses a documented 2.5% fallback; it is informational and not used to calculate net pay.

## 6. Loading, empty, success, error, offline

**Implemented locally (2026-12-01):** mobile tax sync refreshes the active Supabase row at startup and app foreground, stores verified responses with fetch/update metadata only after the cache write succeeds, and notifies subscribed consumers. Salary screen labels server, cache and bundled-rule states and links to the recorded official source. Home/budget, vitals, preference bootstrap and literacy PAYE/SSNIT use that config when usable; budget now subscribes to rule updates. Nine focused cache tests cover successful refresh, empty response preservation, storage failure, cache-read race, URL validation and offline use. Sixteen dashboard action tests cover admin access, validation, stale activation and draft mutation revision guards. Device behavior, local DB migration behavior, hosted configuration and propagation remain unverified. Web calculations and VAT do not share this dynamic config.

## 7. Dependencies

Depends on user-provided income, tax_config publication and versioning, budget net-income calculations, public site calculator, literacy education, SME VAT calculations and admin authorization. External legal dependency: current GRA rules and applicable SSNIT guidance.

## 8. Functional limitations and confusing flows

Confirmed limitation: tax logic is still split between mobile PAYE/SSNIT, public-web PAYE/SSNIT and VAT. Mobile PAYE consumers now share a config, but web/VAT parity and source-version/effective-date visibility across every surface remain incomplete.

## 9. Defects and failure modes

- **Confirmed defect fixed locally:** fallback schedules and the literacy calculator were stale relative to GRA's 2026-09-01 resident monthly schedule. An effective-date cache namespace prevents the pre-correction unversioned AsyncStorage value from overriding it; fetched/cached band structures receive basic validation.
- **Locally implemented:** `tax_config` now has effective-date/source/version/validation metadata and NHIF transfer rate fields; the mobile estimate requires those provenance fields. Hosted schema and active-row publication remain unverified. The app's use of gross as a proxy for basic salary does not model all relief, bonus, or employment cases.
- **Needs Validation:** exact displayed output impact for representative salaries, hosted/production config, tax relief handling, SSNIT minimum earnings treatment, and VAT exemptions, forecast-based registration, mixed-supply classification, refunds and historical rules.

## 10. Performance, accessibility, security, testability

Calculation is local on the user’s device/browser, so responsiveness should be low-cost but was not measured. Explainable band breakdowns, keyboard/screen-reader labels, currency and locale handling need UI review. Tax config publishing is high-impact; audit logging, approval controls, effective dates, and per-action admin authorization require review. Divergent implementations increase regression surface; add parity fixtures before changing them.

## 11. Missing capabilities and requirements to confirm

Confirm payroll relief/bonus treatment, minimum-insurable-earnings behavior, rounding convention, self-employed treatment, and how quickly configuration changes propagate. VAT special cases remain outside the current estimate; source and effective dates are in the financial rule ledger.

## 12. Proposed improvements

- **Quick wins:** show “estimate”, effective date, source and assumptions; flag calculator variants as potentially inconsistent.
- **Medium effort:** centralize a versioned rule engine and parity fixtures; require effective dates and review metadata in admin.
- **Substantial:** establish audited rule publishing with approval, staged rollout, rollback and cross-platform conformance tests.

## Source map

Verified paths in section 4. See also docs/features/sme-ledger/CURRENT_STATE.md and docs/architecture/TECHNICAL_DEBT.md.

**Focused review evidence (2026-11-25):** GRA PAYE, GRA VAT and the SSNIT 2026 notice checked; Docker-local `tax_config` schema and active-row count checked; calculator boundary tests added. Simulator and production runtime values remain separate verification items.

**Section 6 rank 2 source recheck (2026-12-06):** GRA's 2026 resident monthly bands are effective 2026-09-01: GH¢588 at 0%, then GH¢80 at 5%, GH¢100 at 10%, GH¢2,900 at 17.5%, GH¢16,000 at 25%, GH¢30,332 at 30%, and income over GH¢50,000 at 35%. SSNIT's 2026 notice sets the maximum insurable earnings at GH¢69,000 and minimum at GH¢587.80 from 2026-01-01; employee and employer contributions are 5.5% and 13% of basic salary. Updated local calculators now round employee SSNIT before deriving chargeable income, matching the literacy calculator. Independently worked and test-covered boundaries include amounts one cedi below, at, and above each band edge, with cumulative PAYE of GH¢0, 4, 14, 521.50, 4,521.50, and 13,621.10 at the monthly band edges, plus GH¢13,621.45 at GH¢50,001 chargeable income. Decimal example GH¢1,000.10 produces GH¢55.01 SSNIT, GH¢945.09 chargeable income and GH¢44.99 PAYE. Existing taxSync tests cover source-backed cached rules, invalid rules, and effective dates; these are local unit tests, not hosted runtime proof. The web still caps entered salary at GH¢500,000; no period selector exists for calculating historical payroll under an older schedule. The GRA 2024 amendment notice lists annual widths summing to GH¢605,000 while stating the final threshold at GH¢600,000, so deriving a pre-September 2026 monthly schedule requires authoritative clarification. Gross remains a proxy for basic salary and tax reliefs/allowances are not modeled. Local source and focused tests are verified; the feature is not marked complete for runtime or historical-period behavior.


**Source scraper and rank 1 verification follow-up (2026-12-06):** Independent review led to parser hardening: the GRA parser now requires known rate cells and reconciles all bounded band widths against the published top threshold; the SSNIT parser accepts the exact no-space effective-date text and preserves the official 2026 minimum/maximum contribution values of GH¢79.40 / GH¢9,315.00. Both sources must report the same year and cannot be future-effective. Evidence is cleared when an admin edits source-backed fields after applying a preview. SSNIT minimum insurable earnings and contribution limits are preserved for review but are not calculator inputs; new drafts initialize the Tier 2 allocation at 5% of the total pension contribution. Mobile calculation helpers now round exact half-cent cases consistently half-up. Dashboard targeted tests: 39 passed; mobile PAYE/taxSync tests: 74 passed; web tax tests: 11 passed; dashboard TypeScript and scoped ESLint passed. Independent review compared 7,142,858 cent-valued salaries against an integer reference through GH¢500,000 with zero calculator mismatches. The parser now lives under `supabase/functions/tax-source-preview/`; the dashboard admin-guarded server action calls it with server-held service credentials, so later parser/source changes can be deployed independently of the dashboard. The in-app dashboard reached the local Edge Function, which returned `name resolution failed` while fetching an official source host; no preview or PDF extraction completed. Standalone Deno build remains unverified. The migration is drafted but not applied. Local live non-admin denial is confirmed. Local configuration has both email and user-ID admin allowlists while local Auth permits unconfirmed signup; seeded `admin_users`/stable IDs are safer for local testing. No allowlist or auth configuration was changed. Review caveats: source evidence records a submitted snapshot and is not server-attested; the current SSNIT notice discovery depends on category-page ordering.
