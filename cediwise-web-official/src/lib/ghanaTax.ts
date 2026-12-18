export type PAYEBracket = {
  band_width: number | null
  rate: number
}

/** Official GRA page with monthly and annual PAYE income tax band tables. */
export const GRA_PAYE_REFERENCE_URL =
  'https://gra.gov.gh/domestic-tax/tax-types/paye/'

export type TaxConfig = {
  employee_ssnit_rate: number
  ssnit_monthly_cap: number
  nhis_rate: number
  paye_brackets: PAYEBracket[]
}

export const GHANA_TAX_FALLBACK_2026: TaxConfig = {
  employee_ssnit_rate: 0.055,
  ssnit_monthly_cap: 69000,
  nhis_rate: 0.025,
  paye_brackets: [
    { band_width: 588, rate: 0 },
    { band_width: 80, rate: 0.05 },
    { band_width: 100, rate: 0.1 },
    { band_width: 2900, rate: 0.175 },
    { band_width: 16000, rate: 0.25 },
    { band_width: 30332, rate: 0.3 },
    { band_width: null, rate: 0.35 },
  ],
}

export type GhanaTaxBreakdown = {
  grossMonthly: number
  ssnit: number
  nhis: number
  paye: number
  netTakeHome: number
  chargeableIncome: number
}

/** Maximum gross monthly salary accepted by the web calculator. */
export const MAX_GROSS_MONTHLY_SALARY = 500_000

/**
 * Calculates Ghana tax (PAYE + SSNIT) using the same logic as the mobile app.
 */
export function computeGhanaTax2026Monthly(
  grossMonthly: number,
  config: TaxConfig = GHANA_TAX_FALLBACK_2026,
): GhanaTaxBreakdown {
  const salaryAmount = Number.isFinite(grossMonthly) ? grossMonthly : 0
  const grossCents = toCents(Math.max(0, Math.min(salaryAmount, MAX_GROSS_MONTHLY_SALARY)))
  const gross = grossCents / 100

  const insurableEarningsCents = Math.min(grossCents, toCents(config.ssnit_monthly_cap))
  const ssnitCents = applyRateCents(insurableEarningsCents, config.employee_ssnit_rate)
  const nhisCents = applyRateCents(insurableEarningsCents, config.nhis_rate)

  // Match the mobile and literacy calculators by rounding SSNIT before PAYE.
  const chargeableCents = Math.max(0, grossCents - ssnitCents)
  let payeNumerator = 0
  let remainingCents = chargeableCents

  for (const bracket of config.paye_brackets) {
    if (remainingCents <= 0) break

    const limitCents = bracket.band_width === null ? remainingCents : Math.max(0, toCents(bracket.band_width))
    const taxableCents = Math.min(remainingCents, limitCents)

    payeNumerator += taxableCents * rateUnits(bracket.rate)
    remainingCents -= taxableCents
  }

  const payeCents = roundScaled(payeNumerator)
  const netCents = Math.max(0, grossCents - ssnitCents - payeCents)

  return {
    grossMonthly: gross,
    ssnit: ssnitCents / 100,
    nhis: nhisCents / 100,
    paye: payeCents / 100,
    netTakeHome: netCents / 100,
    chargeableIncome: chargeableCents / 100,
  }
}

const RATE_SCALE = 1_000_000

function toCents(value: number): number {
  const scaled = value * 100
  return Math.round(scaled + Number.EPSILON * Math.max(1, Math.abs(scaled)))
}

function rateUnits(rate: number): number {
  return Math.round(rate * RATE_SCALE)
}

function roundScaled(value: number): number {
  return Math.floor((value + RATE_SCALE / 2) / RATE_SCALE)
}

function applyRateCents(amountCents: number, rate: number): number {
  return roundScaled(amountCents * rateUnits(rate))
}
