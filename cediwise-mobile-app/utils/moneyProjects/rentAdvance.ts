/** Sums for the "Save for my rent advance" project. Pure: no storage, no screens. */
import moment from "moment";

export const RENT_CATEGORY_NAME = "Rent advance";
/** Rent Act, 1963 (Act 220), as described in lesson mod01-savings-04. */
export const RENT_ACT_MAX_MONTHS = 6;

const YMD = "YYYY-MM-DD";
const cents = (amount: number) => Math.round(amount * 100);

/** Reads "3,000.50" as 3000.5. Anything that is not a plain positive amount or zero is null. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[,\s]/g, "");
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(clean)) return null;
  return Number(clean);
}

export type RentPlanInput = {
  monthlyRent: number;
  advanceMonths: number;
  /** Saved before the project started. */
  savedBefore: number;
  dueDate: string; // YYYY-MM-DD
  /** Recorded in the budget since the project started. */
  recorded: number;
  /** This budget month already has a recorded amount or a "not this month". */
  answeredThisMonth: boolean;
  today: string; // YYYY-MM-DD
};

export type RentPlan = {
  target: number;
  saved: number;
  remaining: number;
  monthsLeft: number;
  /** What to put aside in each month left. Null when there is no month left to spread it over. */
  monthly: number | null;
  state: "done" | "monthly" | "due";
};

export function planRentAdvance(input: RentPlanInput): RentPlan {
  const target = cents(input.monthlyRent * input.advanceMonths);
  const saved = cents(input.savedBefore) + cents(input.recorded);
  const remaining = Math.max(0, target - saved);
  const wholeMonths = Math.max(0, moment(input.dueDate, YMD, true).diff(moment(input.today, YMD, true), "months"));
  const monthsLeft = Math.max(0, wholeMonths - (input.answeredThisMonth ? 1 : 0));
  const base = { target: target / 100, saved: saved / 100, remaining: remaining / 100, monthsLeft };
  if (remaining === 0) return { ...base, monthly: null, state: "done" };
  if (monthsLeft === 0) return { ...base, monthly: null, state: "due" };
  // Rounded up to a whole cedi, but never more than what is still needed.
  const monthly = Math.min(Math.ceil(remaining / monthsLeft / 100) * 100, remaining);
  return { ...base, monthly: monthly / 100, state: "monthly" };
}

export type BudgetFit =
  | { status: "unknown" }
  | { status: "fits"; free: number }
  | { status: "short"; free: number; shortBy: number };

/** Compares the monthly amount with Savings money that no other category has claimed. */
export function checkBudgetFit(monthly: number, budget: { savingsLimit: number; otherSavingsLimits: number[] } | null): BudgetFit {
  if (!budget || !Number.isFinite(budget.savingsLimit) || budget.savingsLimit <= 0) return { status: "unknown" };
  const free = Math.max(0, cents(budget.savingsLimit) - budget.otherSavingsLimits.reduce((sum, limit) => sum + cents(limit), 0));
  return free >= cents(monthly)
    ? { status: "fits", free: free / 100 }
    : { status: "short", free: free / 100, shortBy: (cents(monthly) - free) / 100 };
}

export type SavingsSource = { id: string; name: string; limit: number; newLimit: number };

/** The largest savings category that can give up the shortfall by itself. */
export function pickSavingsSource(shortBy: number, categories: readonly { id: string; name: string; limitAmount: number }[]): SavingsSource | null {
  const largest = [...categories].sort((a, b) => b.limitAmount - a.limitAmount)[0];
  if (!largest || cents(largest.limitAmount) < cents(shortBy)) return null;
  return { id: largest.id, name: largest.name, limit: largest.limitAmount, newLimit: (cents(largest.limitAmount) - cents(shortBy)) / 100 };
}

export type RentEntry = { id: string; amount: number; cycleId: string; occurredAt: string };

type LedgerRow = RentEntry & { bucket: string; categoryId?: string | null; note?: string | null };

/** Entries in a Rent advance category, or left without one after that category was deleted. */
export function isRentEntry(row: Pick<LedgerRow, "bucket" | "categoryId" | "note">, rentCategoryIds: ReadonlySet<string>): boolean {
  if (row.bucket !== "savings") return false;
  return row.categoryId ? rentCategoryIds.has(row.categoryId) : row.note === RENT_CATEGORY_NAME;
}

/**
 * Joins older entries read from the server with those on the phone. The phone wins, because
 * it holds edits and deletions that may not have been sent yet.
 */
export function collectRentEntries(params: {
  server: readonly RentEntry[];
  local: readonly LedgerRow[];
  rentCategoryIds: ReadonlySet<string>;
  deletedIds: ReadonlySet<string>;
  startedAt: string;
}): RentEntry[] {
  const localById = new Map(params.local.map((row) => [row.id, row]));
  const rows = [
    ...params.server.filter((row) => !localById.has(row.id)),
    ...params.local.filter((row) => isRentEntry(row, params.rentCategoryIds)),
  ];
  const start = Date.parse(params.startedAt);
  return rows
    .filter((row) => !params.deletedIds.has(row.id) && Date.parse(row.occurredAt) >= start)
    .map(({ id, amount, cycleId, occurredAt }) => ({ id, amount, cycleId, occurredAt }))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

export function sumEntries(entries: readonly RentEntry[]): number {
  return entries.reduce((sum, row) => sum + cents(row.amount), 0) / 100;
}

export type RentMonth = { month: string; amount: number; state: "saved" | "missed" | "now" | "ahead" };

/** One entry for each month of the project: what was saved so far, then what is planned. */
export function rentMonths(params: {
  firstMonth: string; // YYYY-MM
  currentMonth: string;
  answeredThisMonth: boolean;
  saved: readonly { month: string; amount: number }[];
  plan: Pick<RentPlan, "monthsLeft" | "monthly" | "remaining">;
}): RentMonth[] {
  const { currentMonth, answeredThisMonth, saved, plan } = params;
  const add = (month: string, count: number) => moment(month, "YYYY-MM", true).add(count, "months").format("YYYY-MM");
  const firstAhead = answeredThisMonth ? add(currentMonth, 1) : currentMonth;
  const out: RentMonth[] = [];
  for (let month = params.firstMonth; month < firstAhead; month = add(month, 1)) {
    const amount = saved.filter((row) => row.month === month).reduce((sum, row) => sum + cents(row.amount), 0) / 100;
    out.push({ month, amount, state: amount > 0 ? "saved" : "missed" });
  }
  let left = cents(plan.remaining);
  for (let index = 0; index < plan.monthsLeft && left > 0 && plan.monthly; index += 1) {
    const amount = Math.min(cents(plan.monthly), left);
    left -= amount;
    out.push({ month: add(firstAhead, index), amount: amount / 100, state: index === 0 && !answeredThisMonth ? "now" : "ahead" });
  }
  return out;
}

/** 6 pm on the day after each payday, up to the due date. This month is left out once answered. */
export function rentReminderDates(params: {
  cycleStart: string;
  dueDate: string;
  answeredThisMonth: boolean;
  now: Date;
  count?: number;
}): Date[] {
  const { cycleStart, dueDate, answeredThisMonth, now, count = 3 } = params;
  const due = moment(dueDate, YMD, true).endOf("day");
  const dates: Date[] = [];
  for (let month = answeredThisMonth ? 1 : 0; dates.length < count; month += 1) {
    const at = moment(cycleStart, YMD, true).add(month, "months").add(1, "day").hour(18);
    if (!at.isValid() || at.isAfter(due)) break;
    if (at.isAfter(now)) dates.push(at.toDate());
  }
  return dates;
}
