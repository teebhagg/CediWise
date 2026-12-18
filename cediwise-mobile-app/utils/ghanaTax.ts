import { GHANA_TAX_FALLBACK_2026, type TaxConfig } from "./taxSync";

// Ghana tax helpers (SSNIT + PAYE) used for budgeting net income estimates.

export type GhanaTaxBreakdown = {
  ssnit: number;
  nhifTransfer: number;
  paye: number;
  netTakeHome: number;
};

/**
 * Calculates Ghana tax (PAYE + SSNIT) using dynamic config.
 * @param grossMonthly Gross monthly salary
 * @param config Optional dynamic config (falls back to static 2026 rates)
 */
export function computeGhanaTax2026Monthly(
  grossMonthly: number,
  config: TaxConfig = GHANA_TAX_FALLBACK_2026
): GhanaTaxBreakdown {
  const salaryAmount = Number.isFinite(grossMonthly) ? grossMonthly : 0;
  const grossCents = toCents(Math.max(0, salaryAmount));
  const gross = grossCents / 100;

  // SSNIT capped at GHS 69,000 insurable earnings
  const insurableEarningsCents = Math.min(grossCents, toCents(config.ssnit_monthly_cap));
  const ssnitCents = applyRateCents(insurableEarningsCents, config.employee_ssnit_rate);

  // The NHIF transfer is informational and is not an extra salary deduction.
  const nhifTransferCents = applyRateCents(insurableEarningsCents, config.nhif_transfer_rate);

  // PAYE taxable is after SSNIT
  // Match payroll/literacy calculations: round the employee contribution
  // before deriving chargeable income.
  const chargeableCents = Math.max(0, grossCents - ssnitCents);
  let payeNumerator = 0;

  // Progressive PAYE calculation
  let remainingCents = chargeableCents;
  for (const bracket of config.paye_brackets) {
    if (remainingCents <= 0) break;

    const limitCents = bracket.band_width === null ? remainingCents : Math.max(0, toCents(bracket.band_width));
    const taxableCents = Math.min(remainingCents, limitCents);

    payeNumerator += taxableCents * rateUnits(bracket.rate);
    remainingCents -= taxableCents;
  }

  const payeCents = roundScaled(payeNumerator);
  const netCents = Math.max(0, grossCents - ssnitCents - payeCents);
  return {
    ssnit: ssnitCents / 100,
    nhifTransfer: nhifTransferCents / 100,
    paye: payeCents / 100,
    netTakeHome: netCents / 100,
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

