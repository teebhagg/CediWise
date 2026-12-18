const DAYS_PER_AVERAGE_MONTH = 3044n; // 30.44 days, expressed in hundredths.

function parseCalendarDate(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new RangeError("Budget cycle dates must use YYYY-MM-DD.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const parsed = new Date(timestamp);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new RangeError("Budget cycle date is not a calendar date.");
  }
  return timestamp;
}

/** Counts both calendar endpoints without depending on the device time zone. */
export function getInclusiveCycleDays(startDate: string, endDate: string): number {
  const start = parseCalendarDate(startDate);
  const end = parseCalendarDate(endDate);
  if (end < start) throw new RangeError("Budget cycle end date is before its start date.");
  return Math.floor((end - start) / 86_400_000) + 1;
}

/** Prorates monthly disposable income by inclusive cycle days over 30.44 days.
 * Keeps fractional cents until the final surplus calculation, matching the
 * exact transaction total stored by the budget history API.
 */
export function prorateMonthlyIncomeForCycle(
  monthlyDisposableIncome: number,
  startDate: string,
  endDate: string,
): number {
  if (!Number.isFinite(monthlyDisposableIncome) || monthlyDisposableIncome < 0) {
    throw new RangeError("Monthly disposable income must be a finite non-negative amount.");
  }
  const days = BigInt(getInclusiveCycleDays(startDate, endDate));
  const centsValue = monthlyDisposableIncome * 100;
  if (!Number.isSafeInteger(Math.round(centsValue))) {
    throw new RangeError("Monthly disposable income is outside the supported range.");
  }
  const monthlyCents = BigInt(Math.round(centsValue + Number.EPSILON * Math.max(1, Math.abs(centsValue))));
  const numerator = monthlyCents * days;
  return Number(numerator) / Number(DAYS_PER_AVERAGE_MONTH);
}

/** A cycle runs to the end of its end date (YYYY-MM-DD, local time). */
export function isCycleEnded(endDate: string, now: Date = new Date()): boolean {
  return now > new Date(`${endDate}T23:59:59`);
}
