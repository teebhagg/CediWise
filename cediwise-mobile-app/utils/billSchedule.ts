import type { BudgetCategory, BudgetCycle, BudgetHistoryCoverage, BudgetTransaction, RecurringExpense } from "@/types/budget";
import { addDateDays, getRecurringDates } from "@/utils/cashFlow";
import { toLocalDateYmd } from "@/utils/recurringHelpers";

export type DueBill = {
  /** The same for one bill on one date on every phone, so it can only be logged once. */
  id: string;
  bill: RecurringExpense;
  date: string;
  category: BudgetCategory | null;
};

/** A bill still counts as due for this many days after its date. */
const DUE_WINDOW_DAYS = 7;
/** A payment this close to the due date, for the same amount and category, is the same bill. */
const SAME_PAYMENT_DAYS = 3;

/** The bill's own id with the date in its last eight digits. Ids are random, so the other 24 tell bills apart. */
export const billEntryId = (billId: string, date: string) => `${billId.slice(0, -8)}${date.replaceAll("-", "")}`;

/** Each cycle has its own copies of the categories, so an older one is matched by name. */
export function categoryForBill(bill: RecurringExpense, categories: readonly BudgetCategory[], cycleId: string): BudgetCategory | null {
  const linked = categories.find((category) => category.id === bill.categoryId);
  const name = (linked?.name ?? bill.name).trim().toLowerCase();
  return categories.find((category) => category.cycleId === cycleId && !category.isArchived &&
    (category.id === bill.categoryId || (category.bucket === bill.bucket && category.name.trim().toLowerCase() === name))) ?? null;
}

/** Bills that fell due in the last week, in this cycle, and are not logged yet. Oldest first. */
export function findDueBills({ bills, categories, transactions, handled, cycle, now }: {
  bills: readonly RecurringExpense[];
  categories: readonly BudgetCategory[];
  transactions: readonly BudgetTransaction[];
  /** Bill dates this person has already dealt with, by entry id. */
  handled: ReadonlySet<string>;
  cycle: Pick<BudgetCycle, "id" | "startDate" | "endDate"> | null | undefined;
  now: Date;
}): DueBill[] {
  const today = toLocalDateYmd(now);
  if (!cycle || cycle.startDate > today || cycle.endDate < today) return [];
  return bills.flatMap((bill) => {
    // Dates before the bill was added were dealt with before the app knew about it.
    const from = [addDateDays(today, 1 - DUE_WINDOW_DAYS), cycle.startDate, toLocalDateYmd(new Date(bill.createdAt))].sort().pop()!;
    const category = categoryForBill(bill, categories, cycle.id);
    return getRecurringDates(bill, from, today).flatMap((date) => {
      const id = billEntryId(bill.id, date);
      const alreadyLogged = handled.has(id) || transactions.some((entry) => entry.id === id || (
        Math.abs(entry.amount - bill.amount) < 0.005 &&
        (category ? entry.categoryId === category.id : entry.note?.trim().toLowerCase() === bill.name.trim().toLowerCase()) &&
        Math.abs(Date.parse(toLocalDateYmd(new Date(entry.occurredAt))) - Date.parse(date)) <= SAME_PAYMENT_DAYS * 86_400_000));
      return alreadyLogged ? [] : [{ id, bill, date, category }];
    });
  }).sort((a, b) => a.date.localeCompare(b.date) || a.bill.name.localeCompare(b.bill.name));
}

/**
 * What may happen to a due bill when automatic logging is on. Entries load in pages, so a payment made
 * by hand can still be missing until the history is complete. "wait": it is loading. "ask": it is not
 * loading or did not finish, so only the person can say whether the bill is paid.
 */
export function autoLogStep(budgetFresh: boolean, coverage: Pick<BudgetHistoryCoverage, "state"> | null | undefined): "log" | "wait" | "ask" {
  if (!budgetFresh) return "ask";
  return coverage?.state === "complete" ? "log" : coverage?.state === "partial" ? "wait" : "ask";
}

/** What to log for a bill: its own amount, on its own date. */
export function billEntry({ id, bill, date, category }: DueBill) {
  const [year, month, day] = date.split("-").map(Number);
  return {
    id, bucket: bill.bucket, categoryId: category?.id ?? null, amount: bill.amount, note: bill.name,
    occurredAt: new Date(year, month - 1, day, 12),
  };
}

/** One reminder for each coming day with a bill, at 9:00. Phones allow few reminders, so it looks 45 days ahead. */
export function billReminders(bills: readonly RecurringExpense[], now: Date) {
  const today = toLocalDateYmd(now);
  const names = new Map<string, string[]>();
  for (const bill of bills) {
    for (const date of getRecurringDates(bill, today, addDateDays(today, 45))) names.set(date, [...(names.get(date) ?? []), bill.name]);
  }
  return [...names].sort(([a], [b]) => a.localeCompare(b)).flatMap(([day, due]) => {
    const [year, month, date] = day.split("-").map(Number);
    const at = new Date(year, month - 1, date, 9);
    return at <= now ? [] : [{
      title: due.length === 1 ? `${due[0]} is due today` : `${due.length} bills are due today`,
      body: "Tap to log it once you have paid.",
      deepLink: "/recurring-expenses",
      date: at,
    }];
  }).slice(0, 20);
}
