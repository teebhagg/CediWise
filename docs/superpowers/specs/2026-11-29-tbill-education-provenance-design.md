# T-Bill education and rate provenance design

**Feature:** CW-MOB-17  
**Status:** Design approved by the product owner on 2026-11-29; awaiting spec review and implementation approvals. This document does not authorize a migration, access-control change, deployment, or release.  
**Related feature docs:** `docs/features/investment-tbill/{CURRENT_STATE,IMPROVEMENTS,IMPLEMENTATION_PLAN}.md`

## Product boundary

CediWise will provide an **educational T-Bill estimate only**. There is no investment account, purchase, funding, redemption, holding, broker, or partner workflow in this scope. The interface and accompanying feature documentation must say that the estimate is not an offer, quote, guarantee, or personalized investment advice.

The simulator will retain its current illustrative simple-interest formula:

```text
interest = principal × annual rate × (tenor days / 365)
maturity estimate = principal + interest
```

It does not model auction pricing, taxes, fees, or reinvestment. The UI will state these limits beside the result. The separate D1 review of official pricing/day-count conventions and D2 inflation-adjusted returns remain deferred.

## Decisions confirmed

- **Rate source:** Bank of Ghana (BoG) Government T-Bill auction results.
- **Rate field:** the published interest rate, not the separate discount rate.
- **Rate date:** store and display the BoG issue date.
- **Freshness:** a rate is fresh through 14 UTC calendar days after its issue date; older, future-dated, or provenance-incomplete rows are not used as current rates.
- **Sequence:** implement A1 input/result bounds and disclosures together with B1 rate provenance; defer C1 scenario comparisons until the sourced-rate path is working.
- **Collection:** admins enter reviewed BoG data in the existing dashboard. This design does not add scraping, scheduled fetching, or a new external service.

BoG publishes issue dates and separate discount and interest rate columns for Government securities, and provides weekly Government T-Bill auction results. The mobile application currently accepts a manually entered rate; no mobile read of `live_tbill_rates` was found in the inspected source. Therefore B1 includes a new mobile read path, not only displaying metadata that is already available. Sources: [BoG Treasury Bill Rates](https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates/) and [Weekly GOG T-Bill Auction Results](https://www.bog.gov.gh/gog_auction_results/).

## Goals

1. Reject invalid simulator inputs and prevent invalid values from producing a plausible-looking result.
2. Make the current formula, educational purpose, exclusions, and rate source/date visible in the calculator.
3. Use a BoG interest rate only when its tenor and provenance are valid and its issue date is no more than 14 days old.
4. Preserve a clearly labeled manual estimate path when a fresh published rate is unavailable.
5. Preserve existing rate rows and existing callers while ensuring rows without provenance are never presented as current.

## Non-goals

- Brokerage, banking, investment accounts, transaction execution, portfolio tracking, personalized advice, maturity reminders, or saved comparisons.
- Automatic web scraping, scheduled jobs, new vendors, or rate guarantees.
- Changing the current `/365` calculation convention, tax treatment, or the official auction pricing model.
- Showing an inflation-adjusted return.
- Applying a database migration or publishing rates to any hosted project as part of this design work.

## Proposed implementation

### 1. Calculation and input contract

Keep `calculateTbillProjection` in its existing module and preserve its public result shape unless implementation proves a narrow additive field is necessary.

- Principal must be a finite number greater than zero for a result to be shown. Invalid or blank input must show validation state instead of being converted to a zero-valued projection.
- Tenor must be one of 91, 182, or 364 days.
- Annual rate must be finite and between 0% and 100%, inclusive. UI percentages are converted to the helper's fractional rate exactly once.
- A valid calculation retains the existing cent rounding and `/365` simple-interest math.
- Formula and assumptions are shown with the result. Explain that tax, fees, auction pricing, and reinvestment are excluded.

Do not introduce an arbitrary GHS principal ceiling in this slice. Reject non-finite inputs and any calculation whose intermediate or rounded outputs are non-finite; a product cap can be considered separately if a documented user or market constraint emerges.

### 2. Rate provenance and admin publishing

Use the existing `live_tbill_rates` table and dashboard route. Propose one additive migration with nullable provenance fields so current rows remain readable:

- `source_name` — `Bank of Ghana` for new reviewed records.
- `source_url` — HTTPS URL on `bog.gov.gh` pointing to the rate table or relevant auction result.
- `issue_date` — date published by BoG for that rate.
- `rate_basis` — `interest_rate` for new records; null for legacy rows until re-entered with verified provenance.

Keep the existing `fetched_at` column for compatibility. Because the dashboard currently enters records manually, label it **Recorded at** in the admin UI; do not imply an automatic fetch occurred. New rate entries remain append-only records so previous values and their provenance can be inspected.

Do not persist the admin user's ID in `live_tbill_rates`: the existing table is readable by public clients, so an actor ID would be exposed with public rate data. Authorization still verifies the acting admin on every dashboard action.

The dashboard form will constrain tenor to 91/182/364 days and require rate, issue date, and BoG source URL. Validate finite rate values in 0–100%, a valid non-future issue date, HTTPS, and the exact official `bog.gov.gh` host. Missing provenance on existing rows is not backfilled or guessed; those rows remain stored but are treated as stale/unavailable by the mobile calculator.

Each exported service-role action in `cediwise-dashboard/lib/actions/tbill-rates.ts` must verify administrator identity before reading or writing. Continue using the repository's existing `createClient()` plus `isAdmin()` pattern. This is required because the dashboard's service-role client bypasses RLS; the page-layout guard alone does not authorize a directly invoked action.

### 3. Mobile rate lookup and result states

When the T-Bill calculator opens or its tenor changes, read the newest matching rate from `live_tbill_rates` through the existing public Supabase client and public read policy. Do not use the service-role key in mobile code.

Accept a row as current only if all are true:

- tenor is one of the supported values and matches the selected tenor;
- rate is finite and within 0–100%;
- source name is Bank of Ghana, rate basis is `interest_rate`, and source URL is valid HTTPS on `bog.gov.gh`;
- issue date is valid, not in the future, and no more than 14 UTC calendar days old.

If accepted, select that rate and display its source and issue date beside the result. If unavailable, stale, or the read fails, show a distinct state and permit a manual rate with an explicit **Manual estimate — source not verified** label. Never silently use a stale/legacy row as a current rate or turn a fetch failure into a zero result. A manual estimate remains subject to the same numeric input validation and educational disclosures.

No new durable offline cache is added. A current value already loaded in the open screen may remain visible during that screen session, but after restart an offline user uses the labeled manual estimate path.

### 4. Deferred comparisons

C1 is out of this implementation slice. After A1/B1 work and their release evidence are complete, a separate design can define side-by-side scenario state. Comparisons must use the same formula and disclosures and must not rank scenarios, imply an available offer, or add a purchase action.

## Failure and recovery behavior

| Condition | Expected behavior |
| --- | --- |
| Initial lookup | Show loading state; do not display an assumed rate or result. |
| No row for tenor | Show rate unavailable; allow clearly labeled manual estimate. |
| Row missing provenance, future-dated, or older than 14 days | Show stale/unavailable; do not auto-select it; allow manual estimate. |
| Supabase read failure/offline | Show load error and manual estimate option; do not represent the failure as an empty successful rate or zero result. |
| Invalid principal/rate/tenor | Show field validation; do not compute. |
| Invalid admin source/date/rate | Reject before insert and show an actionable form error. |
| Unauthorized direct dashboard action | Fail closed before service-role read/write. |
| Migration rollback | Use a forward corrective migration; do not drop rate history or overwrite user records. |

## Compatibility and security

- Migration is additive; existing rows and `fetched_at` remain readable. Rows without newly verified provenance are intentionally not current rates.
- Keep the existing public table read contract and existing RLS policies. Do not add a public write policy.
- Dashboard listing and creation remain admin-only at the action boundary. Add tests for anonymous, ordinary user, and authorized admin calls.
- No credentials, rate data transfers to new services, dependencies, or production writes are introduced.
- The existing calculator route has unrelated user edits in the working tree; implementation must preserve and integrate them without reverting or reformatting them.

## Verification plan

- Unit tests for formula golden cases and boundaries: blank/zero/negative/non-finite principal, large finite principal, invalid tenor, negative/over-100/non-finite rate, cent rounding, and correct percentage-to-fraction conversion.
- Unit tests for rate classification: fresh, exactly 14 days old, 15 days old, missing source/date/basis, invalid source host/protocol, future date, and invalid numeric values.
- Dashboard action tests: anonymous/non-admin rejection, admin insert/list success, and tenor/rate/date/URL validation.
- Migration/contract checks: old rows remain present and readable; nullable provenance does not fabricate values; only verified new rows can satisfy the mobile rate contract.
- Mobile workflow review: loading, fresh rate, each unavailable/error state, manual override, and accessible announcement of result assumptions/source/date. Test on supported mobile platforms where available.
- After local code validation, review the diff and state separately what is source-level, local database, device, hosted, or production evidence. Do not apply migrations, deploy, or publish rates without separate explicit approval and target verification.

## Acceptance criteria

1. All four confirmed owner decisions in this spec are visible in the UI and feature documentation: educational-only purpose, BoG source, interest-rate basis, and 14-day freshness.
2. The only automatically selected rate is a valid, provenance-complete BoG interest rate within the freshness window for the selected tenor.
3. Missing/stale/error rate states remain distinct; manual estimates are visibly labeled and are not described as current BoG data.
4. Invalid inputs cannot produce a maturity estimate, and valid results match the disclosed simple-interest formula and rounding.
5. Direct unprivileged dashboard action calls cannot read or write through the service-role client.
6. Existing table rows, supported calculator IDs, unrelated user edits, and the current education-only product boundary are preserved.
7. C1, D1, and D2 remain visibly deferred; no investment execution path is added.

## Explicit approvals still required before implementation

- Approval to add/apply the proposed additive database migration (implementation may prepare the migration only after approval; applying it to a shared/hosted database requires separate approval and target verification).
- Approval to add action-level authorization to the dashboard's T-Bill rate actions.
- Approval before any deployment, hosted write, or release.

