# CW-WEB-01 — Public website and product education

**Last reviewed:** 2026-12-12
**Evidence status:** Source, focused component tests, full web test suite (38 files, 315 tests), scoped ESLint, local production build and desktop browser walkthrough reviewed on 2026-12-12. Deployed content, analytics outcomes, SEO indexing and narrow-viewport/device behavior were not validated.

## 1. Purpose and problem solved

Explains CediWise, its intended audiences and feature value, provides financial calculators/education, and directs prospective users to download or contact the team.

## 2. Target user and expected outcome

Prospective users, existing users seeking help, and small businesses evaluating the product. Expected outcomes: understand product scope, inspect educational material and pricing, and navigate to a download or support action.

## 3. Current capabilities and journey

TanStack Start public routes cover home, about, contact, pricing, budgeting, debt, spending insights, SME ledger, financial literacy, tutorials, salary calculator/share routes, changelog, privacy and terms. Landing components provide feature explanations and calls to action. Public calculator pages compute salary locally. These routes are marketing/education surfaces; they are not browser implementations of the full authenticated budgeting or SME ledger workflows. **Local Phase 5 addition (2026-12-12):** the landing page now includes a non-persistent guided preview for budget, salary-estimate and SME-record samples, with links to existing product routes. Focused tests and desktop route selection passed locally; no release or deployment occurred.

## 4. Screens, components, hooks, state, services, persistence

- Routes: cediwise-web-official/src/routes/ and src/routeTree.gen.ts.
- Landing/layout UI: src/components/landing/ (including `GuidedProductPreview.tsx`), src/components/layout/, pricing, calculator and tutorial components.
- Calculation: src/lib/ghanaTax.ts and salaryCalculatorUsage.ts.
- Related server calls: src/serverFns/changelog.functions.ts, newsletter.functions.ts, beta.functions.ts, feedback.functions.ts.
- Framework/dependencies: app package manifest and TanStack Router/Start/Vite/Nitro toolchain.

## 5. Business rules, validation, calculations, edge cases

Pricing/feature claims are rendered from local content/components. Public salary calculations use a separate static tax fallback from mobile dynamic config; that fallback was aligned to GRA's schedule effective 2026-09-01 in the working tree on 2026-11-25 (uncommitted, not deployed; see CW-MOB-07). Download/changelog content depends on backend version records and configured APK target. No route crawl or rendered copy comparison was performed in this audit.

## 6. Loading, empty, success, error, offline

Mostly static pages render without data network; changelog, lead forms and calculator usage have server/data dependencies. The guided preview switches samples without persistence. Narrow viewport behavior, full keyboard/screen-reader review and deployed form/download integration remain unverified.

## 7. Dependencies

Depends on web app release/deployment, website copy/assets, feature implementation accuracy, public server functions, tax calculations, pricing definitions, APK hosting and analytics. Content must match the mobile app and operator policy.

## 8. Functional limitations and confusing flows

Marketing copy may describe capabilities that are gated or not available in a given app release. Static calculators can diverge from the live mobile configuration. The public education pages explain features but do not provide personal account workflows. Current responsive accessibility was not validated.

## 9. Defects and failure modes

- **Fixed locally, not deployed (2026-11-25):** public salary calculator's fallback schedule (src/lib/ghanaTax.ts) now matches the GRA resident monthly schedule effective 2026-09-01, verified against https://gra.gov.gh/domestic-tax/tax-types/paye/. The deployed site still needs checking after release.
- **Needs Validation:** copy-to-build parity, pricing accuracy, download endpoint availability, metadata/canonical tags and deployed route health.
- No public-site runtime defect was reproduced in this static audit.

## 10. Performance, accessibility, security, testability

Dependency family duplication exists in the web package (including multiple animation/icon libraries and an unclear unused framework dependency); resulting bundle impact is unmeasured. Responsive layout, keyboard navigation, semantic headings, contrast, form labels, reduced motion and route metadata need browser accessibility review. Server functions must protect private records separately from public marketing routes.

## 11. Missing capabilities and requirements to confirm

Confirm canonical feature and pricing claims, supported app platforms/download policy, support response expectations, content owners, tax-calculator disclaimer and whether pages should provide direct mobile deep links or demo journeys.

## 12. Proposed improvements

- **Quick wins:** Add an estimate/current-as-of label on calculator and date/source to statutory data; align feature copy with current release gates.
- **Medium effort:** Add route-level responsive/accessibility/metadata review and centralize public pricing/feature source data.
- **Substantial:** Create an editorial content system with product-release provenance and verified calculator rule versions.

## Source map

cediwise-web-official/src/routes/; src/components/landing/; src/components/layout/; src/lib/ghanaTax.ts; package.json; docs/features/salary-and-tax/CURRENT_STATE.md.

