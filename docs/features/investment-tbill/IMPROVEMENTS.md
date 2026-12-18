# CW-MOB-17 — T-Bill and investment education improvements

**Last reviewed:** 2026-11-29  
**Evidence basis:** `docs/features/investment-tbill/CURRENT_STATE.md`; `cediwise-mobile-app/app/literacy/calculator/[calcId].tsx`, T-Bill simulator/rate store, `live_tbill_rates`, and dashboard rate entry. Market freshness and live values were not verified.

## A. Fix existing defects

No confirmed calculation implementation defect was established from the reviewed source. Input bounds, source date and rate freshness are **Needs Validation** and should be resolved before presenting a result as current.

### A1. Bound and label the simulator inputs and outputs — P1

- **Evidence:** **Verified limitation:** the simulator uses annual simple interest scaled by `days / 365` and does not model auction discount, taxes, fees or reinvestment. Input limit/freshness behavior needs validation (`app/literacy/calculator/[calcId].tsx`, T-Bill simulator/rate store). Source path: `cediwise-mobile-app/calculators/tbill-simulator.ts`.
- **User benefit:** Prevents an educational estimate from being mistaken for a guaranteed maturity value or executable quote.
- **Approach:** Validate positive principal, supported tenor and nonnegative rate; show formula, assumptions, rate source/as-of date and excluded costs beside the result.
- **Complexity:** S.
- **Dependencies:** `live_tbill_rates`, admin rate publishing and literacy calculator UI.
- **Risks:** A disclaimer alone cannot correct a wrong/stale rate; show unavailable/stale state when provenance is missing.
- **Test strategy:** Boundary tests for zero/negative/large amounts, tenor and rates; golden examples independently calculated using the displayed formula; stale/missing rate UI tests.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Surface rate provenance and rate age in the journey — P1

- **Evidence:** **Needs Validation:** current state does not establish live rate freshness or visible provenance for every loaded value. Relevant source: `cediwise-mobile-app/calculators/tbill-simulator.ts`.
- **User benefit:** Learners can tell whether the estimate uses a current published rate or a saved educational example.
- **Approach:** Store source name, effective/publication date and fetch timestamp with each rate; show them in the rate selector and result, with a clear stale/unavailable message.
- **Complexity:** M.
- **Dependencies:** Dashboard rate-entry fields, `live_tbill_rates`, cache metadata and calculator UI.
- **Risks:** A displayed source/date can itself be inaccurate; require editorial validation and audit history.
- **Test strategy:** Fixtures for fresh, stale, absent and future-dated rows; admin validation tests and a screen-reader review of result context.
- **Priority:** P1.

## C. Add high-value enhancements

### C1. Compare maturity scenarios without implying account execution — P3

- **Evidence:** **Verified scope limit:** no investment holding, transaction or brokerage workflow was found in the inspected route tree. Relevant source: `cediwise-mobile-app/calculators/tbill-simulator.ts`.
- **User benefit:** Lets learners compare tenor/rate/amount trade-offs while keeping the tool educational.
- **Approach:** Add side-by-side saved scenarios using the same disclosed formula; do not show a purchase action or claim a live offer.
- **Complexity:** M.
- **Dependencies:** Calculator state, rate provenance and product-content review.
- **Risks:** Comparisons can be interpreted as personalized investment advice; keep assumptions visible and avoid ranked recommendations.
- **Test strategy:** Deterministic scenario tests, stale-rate comparison tests, accessibility review and copy review for advice boundaries.
- **Priority:** P3.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Check the day-count and pricing convention

- **Evidence:** **Verified:** `cediwise-mobile-app/calculators/tbill-simulator.ts:38` uses `tenorDays / 365` while tenors are 91, 182 and 364 days.
- **Alternative:** Confirm the Bank of Ghana's published convention (discount rate vs interest-rate equivalent; 364 vs 365 basis) and the tax treatment of T-bill interest for individuals. **Needs Validation** against official sources.

### D2. Show the real return after inflation

- **Alternative:** Display the estimated return alongside the latest published inflation rate with its date, labelled as an estimate.

## Requirements to resolve

- **Resolved 2026-11-29:** strictly educational; no investment partner or transaction workflow.
- **Resolved 2026-11-29:** use Bank of Ghana Government T-Bill auction results, the published interest rate (not discount rate), and mark a rate stale after 14 calendar days.
- **Resolved 2026-11-29:** retain the current illustrative simple-interest `/365` calculation and disclose that auction pricing, taxes, fees, and reinvestment are excluded. D1 remains deferred and no claim is made that this is the official purchase/maturity convention.

## Implementation progress (2026-11-29)

- A1 and B1 have local source changes and focused unit tests. The implementation is not deployed; the provenance migration is not applied, and mobile/dashboard runtime behavior is unverified.
- C1 scenario comparisons, D1 convention review, and D2 inflation-adjusted return remain deferred.

