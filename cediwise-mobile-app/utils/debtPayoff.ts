/**
 * A principal-only estimate. Interest, fees, payment timing, and changes to the
 * monthly payment are intentionally excluded until the loan convention is known.
 */
export function calculatePrincipalOnlyPayoffDate(
  debt: {
    remainingAmount: number;
    monthlyPayment: number;
    repaymentFrequency?: string | null;
  },
  asOf = new Date(),
): string | null {
  const { remainingAmount, monthlyPayment } = debt;
  if (debt.repaymentFrequency && debt.repaymentFrequency !== "monthly") return null;
  if (
    !Number.isFinite(remainingAmount) ||
    !Number.isFinite(monthlyPayment) ||
    monthlyPayment <= 0 ||
    remainingAmount <= 0
  ) {
    return null;
  }

  const monthsRemaining = principalOnlyMonths(remainingAmount, monthlyPayment);
  if (monthsRemaining == null) return null;

  const sourceYear = asOf.getFullYear();
  const sourceMonth = asOf.getMonth();
  const sourceDay = asOf.getDate();
  const targetMonthIndex = sourceMonth + monthsRemaining;
  const targetYear = sourceYear + Math.floor(targetMonthIndex / 12);
  const targetMonth = targetMonthIndex % 12;
  if (!Number.isSafeInteger(targetYear) || targetYear > 9999) return null;

  const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(sourceDay, lastDayOfTargetMonth);
  const month = String(targetMonth + 1).padStart(2, "0");
  const day = String(targetDay).padStart(2, "0");
  return `${String(targetYear).padStart(4, "0")}-${month}-${day}`;
}

/** Convert Ghana cedis to integer pesewas for balance validation and arithmetic. */
export function toPesewas(amount: number): number | null {
  if (!Number.isFinite(amount)) return null;
  const pesewas = Math.round(amount * 100);
  return Number.isSafeInteger(pesewas) && Math.abs(amount - pesewas / 100) < 1e-8 ? pesewas : null;
}

export function fromPesewas(pesewas: number): number {
  return pesewas / 100;
}

/**
 * Months to clear the principal at a fixed monthly payment, counted in exact
 * pesewas so float division can never add a month (0.07 / 0.01 must be 7).
 */
export function principalOnlyMonths(remainingAmount: number, monthlyPayment: number): number | null {
  const remaining = toPesewas(remainingAmount);
  const installment = toPesewas(monthlyPayment);
  if (remaining == null || installment == null || remaining <= 0 || installment <= 0) return null;
  const months = Math.ceil(remaining / installment);
  return Number.isSafeInteger(months) && months > 0 ? months : null;
}

/** Longest independent principal-only horizon; freed payments are not redirected. */
export function calculateLongestPrincipalOnlyPayoffMonths(
  debts: Array<{
    remainingAmount: number;
    monthlyPayment: number;
    repaymentFrequency?: string | null;
  }>,
): number | null {
  if (debts.length === 0) return null;
  const horizons = debts.map((debt) => {
    if (debt.repaymentFrequency && debt.repaymentFrequency !== "monthly") return null;
    return principalOnlyMonths(debt.remainingAmount, debt.monthlyPayment);
  });
  if (horizons.some((months) => months == null || !Number.isSafeInteger(months) || months <= 0)) {
    return null;
  }
  return Math.max(...horizons as number[]);
}
