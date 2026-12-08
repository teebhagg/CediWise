# Financial literacy PAYE correction and iOS rebuild evidence

**Reviewed:** 2026-11-27 (Africa/Accra)  
**Scope:** Local source and Docker database inspection, focused tests, and an iOS Debug simulator build. Not a user-flow sign-off.

## Official rule source and independent examples

- GRA's current [PAYE page](https://gra.gov.gh/domestic-tax/tax-types/paye/) and [Act 1178 notice](https://gra.gov.gh/news/portfolio/amendments-income-tax-act-2026-act-1178/) publish resident annual widths of GHS 7,056 at 0%, 960 at 5%, 1,200 at 10%, 34,800 at 17.5%, 192,000 at 25%, and 363,984 at 30%, with 35% above GHS 600,000. GRA gives the effective date as 2026-09-01.
- Independent progressive-tax calculations give GHS 7,254 on GHS 48,000; GHS 7,754 on GHS 50,000; and GHS 6,594 on GHS 45,360 chargeable income.
- Updated the bundled annual lesson, PAYE glossary entry, quiz calculations, filing-versus-instalment copy, self-employed pension copy and retirement example. Added `utils/__tests__/financialLiteracyPayeAccuracy.test.ts` for official boundaries and these examples.
- Superseded the historical UX audit statement that described the already-corrected calculator source as still using 2025 bands. The source mismatch was corrected earlier; this follow-up found stale education content and corrected it.

## Local Supabase source

- Read-only Docker inspection: `supabase_db_CediWise` is healthy. The `public.lessons` table contains 9 rows, 0 with non-null structured `content`, and no `mod02-tax-02` row. Existing MOD-02 metadata rows are only `mod02-savings-01` and `mod02-savings-02`.
- The PAYE lesson therefore comes from the bundled lesson JSON. `lessonsStore` was corrected to merge remote metadata with the full bundled curriculum when the server returns partial results. A focused unit test proves remote rows override matching fallback entries and missing bundled lessons remain available.
- No database reset, seed, or write was run. No hosted Supabase project was accessed.

## Checks and installed candidate

- `npx jest stores/__tests__/lessonsStore.test.ts utils/__tests__/financialLiteracyPayeAccuracy.test.ts utils/__tests__/onboardingDemoLayout.test.ts --runInBand`: **3 suites, 18 tests passed**.
- Focused ESLint for changed mobile files: passed.
- `npx tsc --noEmit`: passed.
- Targeted `git diff --check` for the changed files: passed. A prior whole-checkout diff check reported an unrelated pre-existing trailing whitespace in `docs/features/momo-import/IMPROVEMENTS.md`; it was not edited.
- Guarded `npx expo run:ios --device 9532A70C-5687-4631-8F18-98EEA26171E8`: Xcode build succeeded (0 errors, 3 warnings), installed and opened `com.cediwise.app` on iPhone 17 Pro Simulator, iOS 26.3. Version/build remains 0.3.2/1. Local Docker Supabase public values were supplied to the Expo process; no hosted writes occurred.
- CoreSimulatorService disconnected after app launch and `simctl screenshot` then failed. The Simulator GUI application is not installed in the selected Xcode bundle and Computer Use is not exposed in the available tools. Thus the installed route was not visually inspected and no visible interaction pass is claimed.
- Android rebuild and verification remain pending, preserving the requested iOS-first order.
