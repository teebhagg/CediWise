# CW-MOB-07 — Salary, deductions and tax improvements

**Last reviewed:** 2026-12-06
**Evidence basis:** [Current state](CURRENT_STATE.md), mobile/web calculators, tax config and VAT engine. Statutory changes require independent GRA/SSNIT validation.

## A. Fix existing defects

### A1. Correct stale bundled PAYE rules and handle refresh failures safely — P0

- **Evidence:** **Fixed in working tree 2026-11-25 (uncommitted, not deployed):** mobile fallback, web fallback and the literacy calculator now use the GRA resident monthly PAYE schedule effective 2026-09-01, rechecked against [GRA PAYE](https://gra.gov.gh/domestic-tax/tax-types/paye/) on 2026-11-25; web and mobile tax tests pass. Hosted/production `tax_config` row and deployed website remain **Needs Validation**. Originally: checked-in fallbacks diverged from that schedule and the literacy calculator was labelled 2025. Sources: cediwise-mobile-app/utils/taxSync.ts, utils/ghanaTax.ts, calculators/paye-ssnit.ts; cediwise-web-official/src/lib/ghanaTax.ts. GRA schedule: https://gra.gov.gh/domestic-tax/tax-types/paye/.
- **Local progress (2026-11-28):** Mobile refresh on startup/foreground, durable cache envelope with server update metadata, subscriber updates to salary/home/budget/vitals consumers, vitals setup and preference bootstrap, and literacy PAYE/SSNIT conversion are implemented locally. The salary screen exposes source labels; focused tests cover provenance, config conversion and the confirmed no-age-expiry offline rule. VAT/web parity, device behavior, deployment and hosted configuration remain unverified.
- **User benefit:** Prevents misleading take-home pay estimates from affecting budget decisions.
- **Approach:** Publish reviewed PAYE/SSNIT parameters through the server tax-config workflow. Refresh on app startup and foreground; save each validated response and its server update time to local storage. Use the last validated server rule indefinitely while offline, replacing it only after a newer valid response arrives. Label the bundled estimate when a device has never fetched server rules. Effective-date and source metadata are implemented locally; hosted state remains unverified.
- **Complexity:** L.
- **Dependencies:** Tax-config admin, GRA and SSNIT sources, mobile cache/fallback and website build.
- **Risks:** Wrongly applying a correct rate to the wrong tax base/relief remains harmful; older cycles may need historical effective rules.
- **Test strategy:** Golden calculations for every bracket boundary, representative salaries, reliefs, SSNIT caps, rounding and date transitions; cross-surface parity; verify server fetch, cache persistence across restart, offline use, failed refresh retaining cache, and a newer active server rule replacing the cache on startup/foreground; verify the first-run bundled estimate is labeled; verify the runtime config separately.
- **Priority:** P0 for any calculator being represented as current.

## B. Refine existing capabilities and workflows

### B1. Explain every estimate and show its rule version — P1

- **Evidence:** Mobile PAYE/SSNIT screens share a rule payload, but web and VAT remain separate and most mobile estimate surfaces do not show the rule's effective date. Relevant source: `cediwise-mobile-app/utils/taxSync.ts`.
- **User benefit:** Lets users understand gross, taxable income, PAYE, SSNIT assumptions and why one surface may differ.
- **Approach:** Show effective date, source link, inputs, deductions, rounding and estimate disclaimer next to the result; show a visible stale warning when a cached rule is used after refresh failure.
- **Complexity:** M.
- **Dependencies:** Versioned rule payload and UX across mobile/web.
- **Risks:** Dense legal copy can obscure the useful result; progressive disclosure and plain language are needed.
- **Test strategy:** Snapshot and accessibility review for long values, small screens, screen readers, old/new effective versions and the stale-rule warning.
- **Priority:** P1.

## C. Add high-value enhancements

### C1. Add salary scenarios and deduction explanations — P2

- **Evidence:** Current tools calculate a salary estimate; they do not establish a complete side-by-side salary/bonus/relief scenario workflow. Relevant source: `cediwise-mobile-app/utils/taxSync.ts`.
- **User benefit:** Helps users compare offers or annual/irregular pay without treating an annualized guess as a payroll record.
- **Approach:** Add scenario inputs and a transparent monthly/annual breakdown, using the same verified rule engine and marking unsupported inputs.
- **Complexity:** M-L.
- **Dependencies:** Shared tax engine, income sources, budget projection and official rule approval.
- **Risks:** Extrapolation may not match employer payroll or tax treatment of bonuses.
- **Test strategy:** Golden scenario fixtures across pay periods, bonuses, contribution limits and effective dates.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Updated 2026-11-28 after owner confirmation of server-published rules with persistent offline cache. D1's no-fixed-age behavior is approved; D2 remains a proposal.

### D1. Keep the last validated server rule available offline — approved

- **Decision:** The last validated server rule remains usable offline without a fixed age limit. A rule can be known to be superseded only after the app reconnects and fetches a newer active version. A fresh offline install may use the labeled bundled estimate.
- **Implementation:** Mobile refreshes on startup and foreground, persists server update metadata with each validated rule, and notifies open salary/budget views when a new rule arrives.

### D2. Make the bundled fallback trustworthy through CI

- **Downside:** The current problem is a stale bundled rule, not bundling itself.
- **Alternative:** Generate bundled rules from the canonical versioned source and fail CI when any client's bundled version differs (see CW-ADM-02 D1).

## Confirmed outage policy and requirements to resolve

**Confirmed outage behavior:** When refresh fails or the device is offline, calculators keep using the last validated server rule with its saved server-update date visible. With no server cache on a first-run install, the bundled estimate is labeled. The cache has no age-based expiry.

Open questions:

- Which GRA/SSNIT publications and effective dates are authoritative?
- Which reliefs, caps, bonuses and employment classes are supported?
- Does mobile use a currently active remote config, and how are old cycles treated?
- Is VAT estimate service applicability approved by an accountant/GRA?

### E1. Scrape authorized tax sources into a reviewable draft

- **User outcome:** An admin fetches the latest GRA PAYE schedule and SSNIT contribution/insurable-earnings data, sees extracted values beside the source links and effective dates, then chooses whether to create a draft tax configuration.
- **Recommended flow:** Fixed HTTPS source allowlist (GRA and SSNIT only) → bounded fetch and parser → freshness/schema checks → side-by-side diff from active rules → explicit admin action to save as a draft through the existing guarded `createTaxConfig` path. Draft creation never activates a rule; the existing verifier and activation flow stays separate.
- **Source coverage:** Fetching and parsing run in the dedicated `supabase/functions/tax-source-preview/` Edge Function, not the dashboard runtime. It uses fixed GRA/SSNIT hosts, bounded HTML/PDF reads, and a maintained PDF parser. It rejects unrecognized layouts, bad rate cells, inconsistent GRA thresholds, mixed tax years and future-effective rules. The scraper does not accept user-entered URLs. After the dashboard caller is first deployed, parser/source updates can be deployed as the Edge Function alone.
- **Provenance:** An additive migration adds private `source_evidence` JSONB to `tax_config`. It stores source URL, retrieval time, SHA-256, effective date, and extracted values for GRA, SSNIT guidance, notice index and PDF. The migration is drafted and remains unapplied; public calculator clients do not receive the new column.
- **Approval gates:** The user approved the parser dependency and migration draft, as well as a read-only Sol review. Migration application is a separate database operation. Never publish automatically.
- **Acceptance checks:** Fixture parsing, malformed-source rejection, Edge Function caller-credential checks, and dashboard admin guard tests pass. Live dashboard auth denial passes locally. The in-app dashboard reached the local Edge Function, but source retrieval failed with `name resolution failed`; PDF extraction, successful preview, and draft save remain unverified. The provenance migration has not been applied. Draft activation remains a separate reviewed action.

