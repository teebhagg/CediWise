# CW-MOB-17 — T-Bill and investment education

**Last reviewed:** 2026-12-01  
**Evidence status:** Local source now contains input validation, BoG rate provenance fields, a mobile rate lookup, and direct admin-action guards. Targeted calculator and dashboard unit tests passed. Migration `20261129120000_tbill_rate_provenance.sql` was applied to the project’s local Supabase test database; its four provenance columns and constraint were confirmed. A simulator attempt reached the T-Bill screen, but rate retrieval failed while the local REST API was unavailable. Hosted migration/data, deployment, and successful device rate display remain unverified.

## 1. Purpose and problem solved

Helps users learn about Ghana Treasury Bills and view an illustrative simple-interest estimate for common tenors. **Confirmed scope (2026-11-29): education only; no partner or investment execution workflow.**

## 2. Target user and expected outcome

Users exploring low-risk savings/investment concepts. Expected outcome: understand an illustrative interest amount and maturity value for a chosen principal, annual rate and tenor.

## 3. Current capabilities and journey

T-Bill simulator is exposed under financial-literacy calculators. Local source now offers 91-, 182-, and 364-day tenors, a positive principal input, a Bank of Ghana rate lookup, and manual estimate fallback when a current published rate is unavailable. A published rate is used only when source, issue date, tenor, rate basis, and 14-day freshness checks pass. Admins enter BoG rates manually; no automatic fetch exists. No route for opening, funding, redeeming, or tracking an actual investment was identified.

## 4. Screens, components, hooks, state, services, persistence

- UI: cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/literacy/calculator/[calcId].tsx.
- Calculation: cediwise-mobile-app/calculators/tbill-simulator.ts.
- Rate data: `live_tbill_rates`; additive provenance migration `supabase/migrations/20261129120000_tbill_rate_provenance.sql`; admin route `cediwise-dashboard/app/(dashboard)/learning-data/tbill-rates/`; mobile lookup in the calculator route.
- Educational references: bundled/remote lesson content and financial-literacy feature.

## 5. Business rules, validation, calculations, edge cases

Simulator calculates simple interest as principal × annual rate × tenorDays/365, rounded to two decimal places, then adds principal. The helper now rejects non-finite/non-positive principal, unsupported tenors, rates outside 0–100%, and results that overflow. BoG's published interest-rate field is used; no pricing/day-count convention correction was made. Auction pricing, taxes, fees, and reinvestment remain excluded. Rows lacking provenance are not backfilled or used as current rates.

## 6. Loading, empty, success, error, offline

The mobile screen has loading, fresh, stale, unavailable, and read-error states. A fresh result uses the BoG interest rate and issue date; otherwise the learner can enter a labeled unverified manual rate. There is no durable rate cache, so offline use after restart requires a manual estimate. Device inspection confirmed the screen, loading state, and read-error/manual fallback; successful retrieval, accessibility, and delayed refocus with a pending query remain unverified. No bank or broker transaction state exists.

## 7. Dependencies

Depends on rate publishing and retrieval, financial-literacy UI/content, calculator formulas, and optionally admin rate management. Current Ghana market rates and product availability are external inputs.

## 8. Functional limitations and confusing flows

This is an educational estimate, not an investment product. Manual rate entry is explicitly labeled unverified. Local UI source discloses the formula and excludes auction pricing, taxes, fees, and reinvestment. BoG rate display depends on the new migration being applied and verified rate rows being entered.

## 9. Defects and failure modes

- **Confirmed scope limitation:** no investment transaction/account management route was found in the inspected mobile route tree.
- **Confirmed model limitation:** formula is simple-interest annualized by days/365; it does not model auction discount, fees, taxes or reinvestment.
- **Local source update:** input validation, provenance assessment, mobile lookup, and dashboard authorization are implemented; targeted tests passed.
- **Needs Validation:** successful local REST retrieval and display of a fresh rate, accessibility, delayed refocus with a pending query, hosted rate rows, and the 14-day rule against the intended admin update cadence. Other unrelated migrations remain pending and were not applied.

## 10. Performance, accessibility, security, testability

Calculation is constant-time; no performance concern measured. Input labels and rate states are present in source. Screen-reader behavior and on-device layout remain unverified. The public rate table retains read-all RLS; both dashboard service-role actions now check admin identity locally. The migration was applied and its schema verified in the local Supabase test database; hosted authorization behavior remains unverified.

## 11. Missing capabilities and requirements to confirm

Confirmed 2026-11-29: education only; BoG Government T-Bill auction results; published interest rate; stale after 14 days; retain the simple-interest `/365` model and disclose exclusions. D1 pricing/day-count/tax review, D2 inflation-adjusted return, and C1 scenario comparison are deferred. No actual transaction integration is in scope.

## 12. Proposed improvements

- **Quick wins:** Label the result educational, show rate source/date and simple-interest assumption.
- **Medium effort:** Add input constraints and test official auction/pricing examples against an authoritative financial source.
- **Substantial:** If product scope expands, build a regulated-partner-backed holdings and maturity ledger with transaction reconciliation and compliance review.

## Source map

cediwise-mobile-app/calculators/tbill-simulator.ts; app/(tabs)/(home,budget,learn,business)/literacy/calculator/[calcId].tsx; stores/lessonsStore.ts; cediwise-dashboard/app/(dashboard)/learning-data/tbill-rates/; Supabase live_tbill_rates migrations.

