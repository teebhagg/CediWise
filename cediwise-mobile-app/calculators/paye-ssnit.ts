import type { TaxConfig } from "@/utils/taxSync";

/**
 * PAYE & SSNIT Calculator
 * Based on GRA resident monthly PAYE bands effective 1 September 2026.
 * For estimation and educational purposes only.
 * Supports manual rate override.
 */

export type PayeBand = {
  min: number;
  max: number;
  rate: number;
};

/** GRA resident PAYE bands effective 1 September 2026 (monthly, GHS). */
export const DEFAULT_PAYE_BANDS_2026: PayeBand[] = [
  { min: 0, max: 588, rate: 0 },
  { min: 588, max: 668, rate: 0.05 },
  { min: 668, max: 768, rate: 0.1 },
  { min: 768, max: 3668, rate: 0.175 },
  { min: 3668, max: 19668, rate: 0.25 },
  { min: 19668, max: 50000, rate: 0.3 },
  { min: 50000, max: Infinity, rate: 0.35 },
];

/** Convert the shared server band-width contract into this calculator's min/max form. */
export function payeBandsFromTaxConfig(config: TaxConfig): PayeBand[] {
  let min = 0;
  return config.paye_brackets.map((bracket) => {
    const max = bracket.band_width === null ? Number.POSITIVE_INFINITY : min + bracket.band_width;
    const band = { min, max, rate: bracket.rate };
    min = max;
    return band;
  });
}
export type PayeSsnitInput = {
  /** Monthly gross salary (GHS) */
  grossSalary: number;
  /** SSNIT rate (default 5.5%). Set to 0 to exclude. */
  ssnitRate?: number;
  /** SSNIT insurable-earnings maximum for the selected rule version. */
  ssnitMonthlyCap?: number;
  /** Override PAYE bands. If not provided, uses the current 2026 GRA bands. */
  payeBands?: PayeBand[];
};

export type PayeSsnitResult = {
  grossSalary: number;
  ssnitAmount: number;
  ssnitRate: number;
  chargeableIncome: number;
  payeAmount: number;
  netSalary: number;
  totalDeductions: number;
};

const DEFAULT_SSNIT_RATE = 0.055;
export const DEFAULT_SSNIT_MONTHLY_CAP_GHS_2026 = 69_000;

export function calculatePayeSsnit(input: PayeSsnitInput): PayeSsnitResult {
  const grossSalary = Number.isFinite(input.grossSalary)
    ? Math.max(0, input.grossSalary)
    : 0;
  const grossCents = toCents(grossSalary);
  const roundedGrossSalary = grossCents / 100;
  const ssnitRate = input.ssnitRate ?? DEFAULT_SSNIT_RATE;
  const ssnitMonthlyCap = input.ssnitMonthlyCap ?? DEFAULT_SSNIT_MONTHLY_CAP_GHS_2026;
  const bands = input.payeBands ?? DEFAULT_PAYE_BANDS_2026;

  const insurableEarningsCents = Math.min(grossCents, toCents(Math.max(0, ssnitMonthlyCap)));
  const ssnitCents = applyRateCents(insurableEarningsCents, ssnitRate);
  const chargeableCents = Math.max(0, grossCents - ssnitCents);

  let payeNumerator = 0;
  let remainingCents = chargeableCents;

  for (const band of bands) {
    if (remainingCents <= 0) break;
    const bandWidthCents = Number.isFinite(band.max) ? Math.max(0, toCents(band.max - band.min)) : remainingCents;
    const taxableCents = Math.min(remainingCents, bandWidthCents);
    payeNumerator += taxableCents * rateUnits(band.rate);
    remainingCents -= taxableCents;
  }

  const payeCents = roundScaled(payeNumerator);
  const netCents = Math.max(0, grossCents - ssnitCents - payeCents);
  const ssnitAmount = ssnitCents / 100;
  const payeAmount = payeCents / 100;
  const totalDeductions = ssnitAmount + payeAmount;
  const chargeableIncome = chargeableCents / 100;
  const netSalary = netCents / 100;

  return {
    grossSalary: roundedGrossSalary,
    ssnitAmount,
    ssnitRate,
    chargeableIncome,
    payeAmount,
    netSalary,
    totalDeductions,
  };
}

const RATE_SCALE = 1_000_000;

function toCents(value: number): number {
  const scaled = value * 100;
  return Math.round(scaled + Number.EPSILON * Math.max(1, Math.abs(scaled)));
}

function rateUnits(rate: number): number {
  return Math.round(rate * RATE_SCALE);
}

function roundScaled(value: number): number {
  return Math.floor((value + RATE_SCALE / 2) / RATE_SCALE);
}

function applyRateCents(amountCents: number, rate: number): number {
  return roundScaled(amountCents * rateUnits(rate));
}
