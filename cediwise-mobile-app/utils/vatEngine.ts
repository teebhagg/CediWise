/**
 * VAT Calculation Engine
 * Ghana Act 1151 — effective 1 January 2026
 * 20% unified rate (15% VAT + 2.5% NHIL + 2.5% GETFund)
 */

import type { BusinessType, SMETotals, SMETransaction, ThresholdInfo } from "../types/sme";
import { decimalNumberToCents } from "./smeMoMoTextImport";

export const VAT_RATE = 0.2;
export const VAT_THRESHOLD_GHS = 750_000;
export const VAT_EFFECTIVE_DATE = "2026-01-01";
export const VAT_EFFECTIVE_DATE_LABEL = "1 January 2026";
export const MODIFIED_TAX_EFFECTIVE_DATE_LABEL = "1 September 2026";
export const MODIFIED_TAX_RATE = 0.03;
export const MODIFIED_TAX_MIN_TURNOVER_GHS = 20_000;
export const MODIFIED_TAX_MAX_TURNOVER_GHS = 750_000;

/**
 * Estimate Presumptive Tax Based on Turnover for a user who confirms they meet
 * GRA's Modified Taxation Scheme eligibility conditions. The caller supplies
 * recorded business sales, not the VAT-threshold taxable-supply value.
 */
export function calculateModifiedTaxEstimate(
  annualBusinessTurnover: number,
  eligibilityConfirmed: boolean,
): number | null {
  const turnover = Number.isFinite(annualBusinessTurnover)
    ? Math.round(annualBusinessTurnover * 100) / 100
    : Number.NaN;
  if (
    !eligibilityConfirmed ||
    !Number.isFinite(turnover) ||
    turnover <= MODIFIED_TAX_MIN_TURNOVER_GHS ||
    turnover > MODIFIED_TAX_MAX_TURNOVER_GHS
  ) {
    return null;
  }

  return Math.round(turnover * MODIFIED_TAX_RATE * 100) / 100;
}

/**
 * Calculate VAT amount from a gross (VAT-inclusive) amount.
 * Formula: vat = gross - (gross / (1 + rate))
 * For 20% VAT: vat = gross - (gross / 1.2)
 */
export function calculateVAT(amount: number, applicable: boolean): number {
  if (!applicable || amount <= 0) return 0;
  return extractVAT(amount).vat;
}

/**
 * Extract VAT and net from a VAT-inclusive gross amount.
 * The user enters a total (e.g. GHS 120), we extract:
 *   net = 120 / 1.2 = 100
 *   vat = 120 - 100 = 20
 */
export function extractVAT(grossAmount: number): { vat: number; net: number } {
  if (!Number.isFinite(grossAmount) || grossAmount <= 0) return { vat: 0, net: 0 };
  const grossCents = decimalNumberToCents(grossAmount);
  if (grossCents === null || grossCents <= 0n || grossCents > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { vat: 0, net: 0 };
  }
  // GRA's Act 1151 guidance derives the combined 20% tax fraction as 1/6
  // of the inclusive total. Round that tax fraction to the nearest pesewa,
  // then keep net and tax reconciled to the entered gross amount.
  const vatCents = (grossCents + 3n) / 6n;
  const netCents = grossCents - vatCents;
  return { vat: Number(vatCents) / 100, net: Number(netCents) / 100 };
}

/**
 * Get VAT threshold status for the current GRA rule.
 * Goods use the trailing 12-month taxable-supply value; service and mixed
 * profiles follow their separate Act 1151 registration treatment.
 */
export function getThresholdInfo(
  turnoverLast12Months: number,
  businessType: BusinessType
): ThresholdInfo {
  const validTurnover = Number.isFinite(turnoverLast12Months)
    ? Math.max(0, Math.round(turnoverLast12Months * 100) / 100)
    : 0;
  const guidance =
    `Act 1177 applies the GHS 750,000 rolling threshold to taxable supplies of goods and services. This ${businessType} profile tracks recorded sales as an estimate; it does not classify exempt or zero-rated supplies or apply forecast rules. Confirm your case with GRA or a tax professional.`;

  if (validTurnover <= 0) {
    return {
      status: "ok",
      turnoverLast12Months: 0,
      threshold: VAT_THRESHOLD_GHS,
      percentage: 0,
      message: `Add sales to start tracking the GHS 750,000 threshold. ${guidance}`,
    };
  }

  const percentage = Math.min(100, Math.floor((validTurnover / VAT_THRESHOLD_GHS) * 100));

  if (validTurnover > VAT_THRESHOLD_GHS) {
    return {
      status: "over_threshold",
      turnoverLast12Months: validTurnover,
      threshold: VAT_THRESHOLD_GHS,
      percentage: 100,
      message: `Recorded sales exceed the GHS 750,000 threshold. Registration may be required; confirm with GRA. ${guidance}`,
    };
  }

  if (validTurnover === VAT_THRESHOLD_GHS) {
    return {
      status: "at_threshold",
      turnoverLast12Months: validTurnover,
      threshold: VAT_THRESHOLD_GHS,
      percentage: 100,
      message: `Recorded sales are exactly at GHS 750,000. Confirm your registration status with GRA. ${guidance}`,
    };
  }

  if (percentage >= 80) {
    return {
      status: "approaching_80",
      turnoverLast12Months: validTurnover,
      threshold: VAT_THRESHOLD_GHS,
      percentage,
      message: `Recorded sales are at least ${percentage}% of the GHS 750,000 threshold. ${guidance}`,
    };
  }
  if (percentage >= 60) {
    return {
      status: "warning_60",
      turnoverLast12Months: validTurnover,
      threshold: VAT_THRESHOLD_GHS,
      percentage,
      message: `Recorded sales are at least ${percentage}% of the threshold. ${guidance}`,
    };
  }
  return {
    status: "ok",
    turnoverLast12Months: validTurnover,
    threshold: VAT_THRESHOLD_GHS,
    percentage,
    message: `Recorded sales are below the GHS 750,000 threshold. ${guidance}`,
  };
}

/** Compute aggregate totals from a list of SME transactions. */
export function computeTotals(transactions: SMETransaction[]): SMETotals {
  let totalRevenue = 0;
  let totalExpenses = 0;
  let vatCollected = 0;
  let vatPaid = 0;

  for (const tx of transactions) {
    if (tx.type === "income") {
      totalRevenue += tx.amount;
      vatCollected += tx.vatAmount;
    } else {
      totalExpenses += tx.amount;
      vatPaid += tx.vatAmount;
    }
  }

  return {
    totalRevenue,
    totalExpenses,
    profit: totalRevenue - totalExpenses,
    vatCollected,
    vatPaid,
    vatPayable: Math.round((vatCollected - vatPaid) * 100) / 100,
  };
}

/** Get the last day of a given month (handles leap years). */
function lastDayOfMonth(year: number, month: number): number {
  // month is 1-based; Date uses 0-based months, so day=0 of next month = last day of current month
  return new Date(year, month, 0).getDate();
}

/** Compute fiscal year turnover (income only) from transactions. */
export function computeAnnualTurnover(
  transactions: SMETransaction[],
  fiscalYearStartMonth: number = 1
): number {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-based

  // Determine fiscal year start date
  let fiscalStartYear: number;
  if (currentMonth >= fiscalYearStartMonth) {
    fiscalStartYear = currentYear;
  } else {
    fiscalStartYear = currentYear - 1;
  }

  const fiscalStart = `${fiscalStartYear}-${String(fiscalYearStartMonth).padStart(2, "0")}-01`;
  const fiscalEndMonth = fiscalYearStartMonth === 1 ? 12 : fiscalYearStartMonth - 1;
  const fiscalEndYear = fiscalYearStartMonth === 1 ? fiscalStartYear : fiscalStartYear + 1;
  const endDay = lastDayOfMonth(fiscalEndYear, fiscalEndMonth);
  const fiscalEnd = `${fiscalEndYear}-${String(fiscalEndMonth).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`;

  let turnover = 0;
  for (const tx of transactions) {
    if (tx.type === "income" && tx.transactionDate >= fiscalStart && tx.transactionDate <= fiscalEnd) {
      turnover += tx.amount;
    }
  }
  return turnover;
}

function dateOnly(value: string | Date): string | null {
  if (typeof value === "string") {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) return null;
    const [year, month, day] = match[1].split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
      ? match[1]
      : null;
  }

  if (!Number.isFinite(value.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Accra",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dateMonthsBefore(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const targetIndex = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(targetIndex / 12);
  const targetMonth = targetIndex - targetYear * 12 + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(day, lastDay);
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

/**
 * Sum taxable goods-supply values in the trailing 12-month date window.
 * The Act excludes VAT, NHIL, and GETFund from a taxable supply's value;
 * entered VAT-inclusive amounts are reduced by their stored tax component.
 */
export function computeRolling12MonthTurnover(
  transactions: SMETransaction[],
  asOf: string | Date = new Date(),
): number {
  const endDate = dateOnly(asOf);
  if (!endDate) return 0;
  const startDate = dateMonthsBefore(endDate, 12);

  const totalCents = transactions.reduce((total, transaction) => {
    const transactionDate = dateOnly(transaction.transactionDate);
    if (
      transaction.type !== "income" ||
      !transactionDate ||
      transactionDate < startDate ||
      transactionDate > endDate ||
      !Number.isFinite(transaction.amount) ||
      transaction.amount <= 0
    ) {
      return total;
    }
    const taxComponentCents = transaction.vatApplicable && Number.isFinite(transaction.vatAmount)
      ? Math.max(0, Math.round(transaction.vatAmount * 100))
      : 0;
    const taxableSupplyValueCents = Math.max(0, Math.round(transaction.amount * 100) - taxComponentCents);
    return total + taxableSupplyValueCents;
  }, 0);
  return totalCents / 100;
}

/** Sum recorded business income in the trailing 12-month window before VAT deductions. */
export function computeRolling12MonthBusinessSales(
  transactions: SMETransaction[],
  asOf: string | Date = new Date(),
): number {
  const endDate = dateOnly(asOf);
  if (!endDate) return 0;
  const startDate = dateMonthsBefore(endDate, 12);

  const totalCents = transactions.reduce((total, transaction) => {
    const transactionDate = dateOnly(transaction.transactionDate);
    if (
      transaction.type !== "income" ||
      !transactionDate ||
      transactionDate < startDate ||
      transactionDate > endDate ||
      !Number.isFinite(transaction.amount) ||
      transaction.amount <= 0
    ) {
      return total;
    }
    return total + Math.round(transaction.amount * 100);
  }, 0);
  return totalCents / 100;
}
