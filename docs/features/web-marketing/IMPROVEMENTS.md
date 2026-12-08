# CW-WEB-01 — Public marketing and product education improvements

**Last reviewed:** 2026-11-25  
**Evidence basis:** `docs/features/web-marketing/CURRENT_STATE.md`; `cediwise-web-official/src/routes/*`, landing/layout components, salary calculator routes and `src/lib/ghanaTax.ts`. Rendered production routes, analytics and device accessibility were not validated.

## A. Fix existing defects

### A1. Align the public salary estimate with the approved effective-dated rule set — P1

- **Evidence:** **Fixed in working tree 2026-11-25 (uncommitted, not deployed):** mobile fallback, web fallback and the literacy calculator now use the GRA resident monthly PAYE schedule effective 2026-09-01, rechecked against [GRA PAYE](https://gra.gov.gh/domestic-tax/tax-types/paye/) on 2026-11-25; web and mobile tax tests pass. Hosted/production `tax_config` row and deployed website remain **Needs Validation**. See `docs/features/salary-and-tax/CURRENT_STATE.md`.
- **User benefit:** Salary estimates become dependable for prospective and current users and do not teach stale deductions.
- **Approach:** Consume a versioned effective-dated rule contract shared with mobile or generate clients from one canonical validated source; show rule date/source and maintain a reviewed fallback.
- **Complexity:** L.
- **Dependencies:** CW-MOB-07 tax specification, admin tax-config publication, official GRA/SSNIT verification and client parity.
- **Risks:** A shared source can propagate a bad rule everywhere; require independent golden fixtures and approval before activation.
- **Test strategy:** Golden outputs at bracket boundaries and effective-date cutovers across web/mobile/literacy; verify fallback and source labels.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Make route claims, conversion actions and accessibility consistent — P2

- **Evidence:** **Verified routes/components:** public salary, pricing and product-education routes exist. **Needs Validation:** rendered copy parity, CTA destinations, responsive states, keyboard/screen-reader behavior and metadata in deployed pages. Relevant source: `cediwise-web-official/src/lib/ghanaTax.ts`.
- **User benefit:** Prospects can understand the product and reach the right download/signup action without encountering unsupported claims or inaccessible controls.
- **Approach:** Tie capability claims to release-ready feature state; audit each route's heading order, contrast, keyboard path, form labels, reduced motion, responsive layout and CTA destination.
- **Complexity:** M.
- **Dependencies:** Current mobile release gates, shared pricing/tax data and route components.
- **Risks:** Copy parity may lag behind shipping; assign an owner and date to release-sensitive claims.
- **Test strategy:** Automated route/axe checks plus manual keyboard and screen-reader review at small and large viewports; compare CTA links with the current store/download configuration.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Add a guided product preview that sets realistic expectations — P3

- **Evidence:** **Verified scope:** the public site educates and acquires; core budget workflows live in the mobile app (`docs/features/web-marketing/CURRENT_STATE.md`). Relevant source: `cediwise-web-official/src/lib/ghanaTax.ts`.
- **User benefit:** Prospects can see how a budget, salary estimate or ledger works before installing.
- **Approach:** Provide small, accessible, clearly illustrative examples with sample data and links into the matching mobile workflow; never imply that demo values are saved.
- **Complexity:** M.
- **Dependencies:** Product naming, current screenshots/capability contract and privacy-safe sample data.
- **Risks:** A preview can diverge from the app; keep it versioned and test it against feature changes.
- **Test strategy:** Route tests for navigation and responsive behavior, accessibility checks and a content parity review per release.
- **Priority:** P3.

## Requirements to resolve

- Which features and plan prices are approved public claims for the current release?
- Should salary estimates use a remote rule source or a generated static client artifact?
- What is the intended primary conversion: app install, waitlist, newsletter or account creation?

