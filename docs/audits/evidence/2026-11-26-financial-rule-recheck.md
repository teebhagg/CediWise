# Ghana financial rule and local config recheck

- **Checked:** 2026-11-26 07:40–07:52 UTC (Africa/Accra)
- **Target:** Current official GRA/SSNIT web publications and Docker-local `supabase_db_CediWise` database only.
- **Status:** PAYE, VAT and the 2026 insurable earnings cap match the local implementation/config. A user-facing payroll allocation label was inaccurate and has been corrected in source; current device verification remains pending.

## Official rule values checked

- GRA's resident 2026 monthly PAYE page lists GH₵588 at 0%, then GH₵80 at 5%, GH₵100 at 10%, GH₵2,900 at 17.5%, GH₵16,000 at 25%, GH₵30,332 at 30%, and amounts over GH₵50,000 at 35%. The page says the schedule took effect on 2026-09-01.
- GRA's VAT page says the 2026 scheme applies 15% VAT, 2.5% NHIL and 2.5% GETFund on the same taxable base; the COVID-19 levy was removed. The effective combined rate is 20% before exemptions or special treatment.
- SSNIT's 2026 notice sets minimum insurable earnings at GH₵587.80 and maximum at GH₵69,000 from 2026-01-01.
- SSNIT's 2024 Annual Report states workers contribute 5.5%, employers 13%, and a 2.5% share is transferred to the National Health Insurance Fund. Act 766 section 63(4) describes that transfer within the 13.5% first-tier contribution. It is not an extra 2.5% employer-funded salary deduction.

## Docker-local active config

Read-only query of the single active `tax_config` row (`country='ghana'`, `year=2026`) returned:

- Monthly PAYE band widths: 588, 80, 100, 2,900, 16,000, 30,332, unbounded; rates 0%, 5%, 10%, 17.5%, 25%, 30%, 35%.
- Employee SSNIT rate 5.5%; employer SSNIT rate 13%; employer Tier 2 rate 2.5%; cap GH₵69,000.
- The table has no NHIF-transfer-rate column. Mobile uses a client fallback of 2.5% for the informational display; this value does not affect its net salary calculation. Hosted/production values remain unverified.

## Source correction

The salary breakdown used to label the 2.5% NHIF transfer “employer-funded.” Updated model names to `nhifTransfer` / `nhif_transfer_rate`, corrected the source comment, and changed the visible label to “NHIF allocation (2.5%)” with a note that it comes from first-tier pension contributions and is not an extra salary deduction. Existing net-pay logic subtracts only employee SSNIT and PAYE. After this source change, all 92 Jest suites / 1,017 tests pass, `npx tsc --noEmit` passes, and focused ESLint passes when the pre-existing `react-hooks/set-state-in-effect` rule is suppressed. Raw focused ESLint still reports that existing rule at `app/salary-calculator.tsx:47` and `components/features/home/useHomeScreenState.ts:154`; those state-sync effects were not part of this correction. Visual overflow and readability require the iOS-first Computer Use runs.

## Sources

- [GRA PAYE schedule](https://gra.gov.gh/domestic-tax/tax-types/paye/)
- [GRA VAT reforms](https://gra.gov.gh/domestic-tax/tax-types/vat/)
- [SSNIT 2026 minimum and maximum insurable earnings notice](https://www.ssnit.org.gh/wp-content/uploads/2026/01/Public-Notice-Min-Max-Insurable.pdf)
- [SSNIT 2024 Annual Report](https://www.ssnit.org.gh/wp-content/uploads/2026/05/Annual-Reportfnal-2024.pdf)
- [National Pensions Act 766, section 63](https://psweps.gov.gh/wp-content/uploads/2026/03/NATIONAL-PENSIONS-ACT-2008-ACT-766.pdf)
