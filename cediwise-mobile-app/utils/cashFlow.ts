import { recurringStatus, toMonthlyEquivalentAmount } from "@/utils/recurringHelpers";

export type DataSufficiency = "insufficient" | "warmup" | "full";

export type CashFlowProjection = {
  sufficiency: DataSufficiency;
  dataDays: number;
  dailyBurnRate: number;
  runOutDate: Date | null;
  daysUntilRunOut: number | null;
  safeToSpendToday: number;
  isNegative: boolean;
};

type TransactionInput = {
  amount: number;
  occurredAt: string;
  bucket?: "needs" | "wants" | "savings";
};

export type RecurringExpenseInput = {
  amount: number;
  frequency: "weekly" | "bi_weekly" | "monthly" | "quarterly" | "annually";
  isActive: boolean;
  startDate?: string | null;
  endDate?: string | null;
  categoryId?: string | null;
};

export type CashRunwayForecastInput = {
  currentBalance: number;
  monthlyIncome: number | null;
  paydayDay: number | null;
  cycleStartDate: string;
  balanceAsOf: string | null;
  todayKey?: string;
  transactions: (TransactionInput & { categoryId?: string | null })[];
  recurringExpenses: RecurringExpenseInput[];
  now?: Date;
};

export type CashRunwayForecast = {
  sufficiency: "insufficient" | "balance-date-missing" | "balance-outside-history" | "ready";
  observedDays: number;
  startingBalance: number;
  horizonDays: number;
  averageSpendRunOutDate: string | null;
  highSpendRunOutDate: string | null;
  nextPaydayDate: string | null;
  expectedIncome: number | null;
  recurringExpenseCount: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const pad2 = (value: number) => String(value).padStart(2, "0");

export function getCashFlowDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

function parseDateKey(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const result = new Date(Date.UTC(year, month - 1, day));
  return result.getUTCFullYear() === year && result.getUTCMonth() === month - 1 && result.getUTCDate() === day ? result : null;
}

function daysBetween(startKey: string, endKey: string): number | null {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  return start && end ? Math.round((end.getTime() - start.getTime()) / DAY_MS) : null;
}

export function addDateDays(key: string, days: number): string {
  const date = parseDateKey(key);
  if (!date) return key;
  date.setUTCDate(date.getUTCDate() + days);
  return String(date.getUTCFullYear()) + "-" + pad2(date.getUTCMonth() + 1) + "-" + pad2(date.getUTCDate());
}

function dayInMonth(year: number, monthIndex: number, day: number): string {
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const date = new Date(Date.UTC(year, monthIndex, Math.min(day, last)));
  return String(date.getUTCFullYear()) + "-" + pad2(date.getUTCMonth() + 1) + "-" + pad2(date.getUTCDate());
}

function getNextPayday(today: string, paydayDay: number | null): string | null {
  if (paydayDay == null || !Number.isInteger(paydayDay) || paydayDay < 1 || paydayDay > 31) return null;
  const date = parseDateKey(today);
  if (!date) return null;
  let year = date.getUTCFullYear();
  let month = date.getUTCMonth();
  let result = dayInMonth(year, month, paydayDay);
  if (result <= today) {
    month += 1;
    if (month === 12) { month = 0; year += 1; }
    result = dayInMonth(year, month, paydayDay);
  }
  return result;
}

/** Every date a bill falls due between two days, both included. */
export function getRecurringDates(expense: RecurringExpenseInput, from: string, to: string): string[] {
  if (!expense.isActive || !Number.isFinite(expense.amount) || expense.amount <= 0 || !expense.startDate) return [];
  const start = parseDateKey(expense.startDate);
  const fromDate = parseDateKey(from);
  const toDate = parseDateKey(to);
  const endDate = expense.endDate ? parseDateKey(expense.endDate) : null;
  if (!start || !fromDate || !toDate || (expense.endDate && !endDate) || toDate < start) return [];
  const last = endDate && endDate < toDate ? endDate : toDate;
  if (last < fromDate) return [];
  const dates: string[] = [];
  if (expense.frequency === "weekly" || expense.frequency === "bi_weekly") {
    const step = expense.frequency === "weekly" ? 7 : 14;
    const elapsed = Math.max(0, Math.ceil((fromDate.getTime() - start.getTime()) / DAY_MS));
    const offset = Math.ceil(elapsed / step) * step;
    for (let stamp = start.getTime() + offset * DAY_MS; stamp <= last.getTime(); stamp += step * DAY_MS) {
      const item = new Date(stamp);
      dates.push(String(item.getUTCFullYear()) + "-" + pad2(item.getUTCMonth() + 1) + "-" + pad2(item.getUTCDate()));
    }
    return dates;
  }
  const monthStep = expense.frequency === "monthly" ? 1 : expense.frequency === "quarterly" ? 3 : 12;
  const startMonth = start.getUTCFullYear() * 12 + start.getUTCMonth();
  const fromMonth = fromDate.getUTCFullYear() * 12 + fromDate.getUTCMonth();
  const startDay = start.getUTCDate();
  let n = Math.max(0, Math.ceil((fromMonth - startMonth) / monthStep));
  for (;; n += 1) {
    const monthCount = startMonth + n * monthStep;
    const key = dayInMonth(Math.floor(monthCount / 12), monthCount % 12, startDay);
    if (key > to) break;
    if (key >= from && key >= expense.startDate && (!expense.endDate || key <= expense.endDate)) dates.push(key);
  }
  return dates;
}

/**
 * Repeats average observed daily spending for the typical path and the highest
 * observed daily total for the high-spend path. Recurring costs keep their dates.
 */
export function computeCashRunwayForecast(input: CashRunwayForecastInput): CashRunwayForecast {
  const now = input.now ?? new Date();
  const today = input.todayKey ?? getCashFlowDateKey(now);
  const elapsedDays = daysBetween(input.cycleStartDate, today);
  const balanceTimestamp = input.balanceAsOf ? new Date(input.balanceAsOf) : null;
  const balanceDateKey = balanceTimestamp && Number.isFinite(balanceTimestamp.getTime())
    ? getCashFlowDateKey(balanceTimestamp)
    : null;
  if (balanceDateKey && balanceDateKey < input.cycleStartDate) {
    return { sufficiency: "balance-outside-history", observedDays: Math.max(0, elapsedDays ?? 0), startingBalance: input.currentBalance, horizonDays: 0, averageSpendRunOutDate: null, highSpendRunOutDate: null, nextPaydayDate: null, expectedIncome: null, recurringExpenseCount: 0 };
  }
  if (
    !Number.isFinite(input.currentBalance) ||
    !balanceTimestamp ||
    !Number.isFinite(balanceTimestamp.getTime()) ||
    balanceTimestamp.getTime() > now.getTime()
  ) {
    return { sufficiency: "balance-date-missing", observedDays: Math.max(0, elapsedDays ?? 0), startingBalance: Number.isFinite(input.currentBalance) ? input.currentBalance : 0, horizonDays: 0, averageSpendRunOutDate: null, highSpendRunOutDate: null, nextPaydayDate: null, expectedIncome: null, recurringExpenseCount: 0 };
  }
  const activeRecurring = input.recurringExpenses.filter((item) => item.isActive && Number.isFinite(item.amount) && item.amount > 0 && !!parseDateKey(item.startDate ?? ""));
  const recurringOccurrenceCounts = new Map<string, number>();
  for (const expense of activeRecurring) {
    if (!expense.categoryId || !expense.startDate) continue;
    for (const date of getRecurringDates(expense, input.cycleStartDate, addDateDays(today, -1))) {
      const key = expense.categoryId + "|" + date + "|" + Math.round(expense.amount * 100);
      recurringOccurrenceCounts.set(key, (recurringOccurrenceCounts.get(key) ?? 0) + 1);
    }
  }
  const dailySpend = new Map<string, number>();
  let postSnapshotSpendCents = 0;
  for (const transaction of input.transactions) {
    const parsed = new Date(transaction.occurredAt);
    if (!Number.isFinite(transaction.amount) || transaction.amount <= 0 || !Number.isFinite(parsed.getTime()) || transaction.bucket === "savings") continue;
    if (parsed.getTime() > balanceTimestamp.getTime() && parsed.getTime() <= now.getTime()) {
      postSnapshotSpendCents += Math.round(transaction.amount * 100);
    }
    const key = getCashFlowDateKey(parsed);
    if (key < input.cycleStartDate || key >= today) continue;
    const occurrenceKey = transaction.categoryId
      ? transaction.categoryId + "|" + key + "|" + Math.round(transaction.amount * 100)
      : null;
    if (occurrenceKey && (recurringOccurrenceCounts.get(occurrenceKey) ?? 0) > 0) {
      recurringOccurrenceCounts.set(occurrenceKey, recurringOccurrenceCounts.get(occurrenceKey)! - 1);
      continue;
    }
    dailySpend.set(key, (dailySpend.get(key) ?? 0) + transaction.amount);
  }
  const totalSpendCents = [...dailySpend.values()].reduce((sum, amount) => sum + Math.round(amount * 100), 0);
  const highSpendCents = Math.max(0, ...[...dailySpend.values()].map((amount) => Math.round(amount * 100)));
  const startingBalanceCents = Math.round(input.currentBalance * 100) - postSnapshotSpendCents;
  const startingBalance = startingBalanceCents / 100;
  if (elapsedDays == null || elapsedDays < 7) {
    return { sufficiency: "insufficient", observedDays: Math.max(0, elapsedDays ?? 0), startingBalance, horizonDays: 0, averageSpendRunOutDate: null, highSpendRunOutDate: null, nextPaydayDate: null, expectedIncome: null, recurringExpenseCount: activeRecurring.length };
  }
  const nextPaydayDate = getNextPayday(today, input.paydayDay);
  const expectedIncome = nextPaydayDate && Number.isFinite(input.monthlyIncome) && (input.monthlyIncome ?? 0) > 0 ? input.monthlyIncome : null;
  const untilPayday = nextPaydayDate ? daysBetween(today, nextPaydayDate) ?? 0 : 0;
  const horizonDays = nextPaydayDate ? Math.min(90, Math.max(30, untilPayday + 30)) : 30;
  const end = addDateDays(today, horizonDays);
  const incomeDates = new Set<string>();
  if (expectedIncome != null && input.paydayDay != null && nextPaydayDate) {
    let next: string | null = nextPaydayDate;
    while (next && next <= end) {
      incomeDates.add(next);
      const date = parseDateKey(next)!;
      let month = date.getUTCMonth() + 1;
      let year = date.getUTCFullYear();
      if (month === 12) { month = 0; year += 1; }
      next = dayInMonth(year, month, input.paydayDay);
    }
  }
  const recurringOnDate = new Map<string, number>();
  for (const expense of activeRecurring) {
    for (const date of getRecurringDates(expense, addDateDays(today, 1), end)) recurringOnDate.set(date, (recurringOnDate.get(date) ?? 0) + expense.amount);
  }
  const runOutDate = (dailyVariable: number): string | null => {
    let scaledBalance = startingBalanceCents * elapsedDays;
    if (scaledBalance <= 0) return today;
    for (let day = 1; day <= horizonDays; day += 1) {
      const date = addDateDays(today, day);
      scaledBalance -= dailyVariable + Math.round((recurringOnDate.get(date) ?? 0) * 100) * elapsedDays;
      if (scaledBalance <= 0) return date;
      if (incomeDates.has(date) && expectedIncome != null) scaledBalance += Math.round(expectedIncome * 100) * elapsedDays;
    }
    return null;
  };
  return {
    sufficiency: "ready",
    observedDays: elapsedDays,
    startingBalance,
    horizonDays,
    averageSpendRunOutDate: runOutDate(totalSpendCents),
    highSpendRunOutDate: runOutDate(highSpendCents * elapsedDays),
    nextPaydayDate,
    expectedIncome,
    recurringExpenseCount: activeRecurring.length,
  };
}

export function toMonthlyEquivalent(expense: RecurringExpenseInput): number {
  return toMonthlyEquivalentAmount(expense.amount, expense.frequency);
}

export function computeCashFlowProjection(
  currentBalance: number,
  transactions: TransactionInput[],
  recurringExpenses: RecurringExpenseInput[],
  cycleStartDate: string,
): CashFlowProjection {
  const today = new Date();
  const cycleStart = new Date(cycleStartDate + "T00:00:00");
  const dataDays = Math.max(
    1,
    Math.ceil((today.getTime() - cycleStart.getTime()) / (1000 * 60 * 60 * 24)),
  );

  let sufficiency: DataSufficiency;
  if (dataDays < 3) {
    sufficiency = "insufficient";
  } else if (dataDays < 7) {
    sufficiency = "warmup";
  } else {
    sufficiency = "full";
  }

  if (sufficiency === "insufficient") {
    return {
      sufficiency,
      dataDays,
      dailyBurnRate: 0,
      runOutDate: null,
      daysUntilRunOut: null,
      safeToSpendToday: 0,
      isNegative: false,
    };
  }

  const fixedMonthlyExpenses = recurringExpenses
    .filter((e) => recurringStatus(e) === "active")
    .reduce((sum, e) => sum + toMonthlyEquivalent(e), 0);

  const totalVariableSpending = transactions.reduce(
    (sum, t) => sum + t.amount,
    0,
  );

  const daysInMonth = 30;

  // daily burn = fixed daily rate + variable daily rate extrapolated from observed period
  const dailyBurnRate =
    (fixedMonthlyExpenses + totalVariableSpending * (30 / dataDays)) /
    daysInMonth;

  if (dailyBurnRate <= 0) {
    return {
      sufficiency,
      dataDays,
      dailyBurnRate: 0,
      runOutDate: null,
      daysUntilRunOut: null,
      safeToSpendToday: currentBalance,
      isNegative: false,
    };
  }

  const daysUntilRunOutRaw = currentBalance / dailyBurnRate;
  const daysUntilRunOut = Math.max(0, Math.floor(daysUntilRunOutRaw));
  const runOutDate = new Date(
    today.getTime() + daysUntilRunOut * 24 * 60 * 60 * 1000,
  );

  const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const remainingDaysInMonth = Math.max(
    1,
    Math.ceil((endOfMonth.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)),
  );

  const safeToSpend = currentBalance - dailyBurnRate * remainingDaysInMonth;
  const isNegative = safeToSpend < 0;

  return {
    sufficiency,
    dataDays,
    dailyBurnRate,
    runOutDate,
    daysUntilRunOut,
    safeToSpendToday: Math.max(0, safeToSpend),
    isNegative,
  };
}

export function formatRunOutDate(date: Date, locale: string = "en-GH"): string {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === tomorrow.toDateString()) return "Tomorrow";

  return date.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    year: date.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
  });
}

export function formatCashRunwayDate(dateKey: string, locale = "en-GH"): string {
  if (!parseDateKey(dateKey)) return "Date unavailable";
  const today = getCashFlowDateKey(new Date());
  if (dateKey === today) return "Today";
  if (dateKey === addDateDays(today, 1)) return "Tomorrow";
  const parsed = parseDateKey(dateKey)!;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 12))
    .toLocaleDateString(locale, {
      timeZone: "Africa/Accra",
      day: "numeric",
      month: "short",
      year: Number(dateKey.slice(0, 4)) !== Number(today.slice(0, 4)) ? "numeric" : undefined,
    });
}

export function isTodayPayday(paydayDay: number | null | undefined): boolean {
  if (paydayDay == null) return false;
  if (!Number.isInteger(paydayDay) || paydayDay < 1 || paydayDay > 31) {
    return false;
  }
  const todayKey = getCashFlowDateKey(new Date());
  const today = parseDateKey(todayKey)!;
  return dayInMonth(today.getUTCFullYear(), today.getUTCMonth(), paydayDay) === todayKey;
}

export function needsSalaryReset(
  paydayDay: number | null | undefined,
  lastReset: string | null,
): boolean {
  if (!isTodayPayday(paydayDay)) return false;
  if (!lastReset) return true;
  const lastResetDate = new Date(lastReset);
  if (!Number.isFinite(lastResetDate.getTime())) return true;
  return getCashFlowDateKey(lastResetDate) !== getCashFlowDateKey(new Date());
}

export function isDataStale(lastReset: string | null): boolean {
  if (!lastReset) return false;
  const lastResetDate = new Date(lastReset);
  const now = new Date();
  const monthsDiff =
    (now.getFullYear() - lastResetDate.getFullYear()) * 12 +
    (now.getMonth() - lastResetDate.getMonth());
  return monthsDiff >= 2;
}
