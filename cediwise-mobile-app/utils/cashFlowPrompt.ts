import type { BudgetCategory, BudgetTransaction } from "@/types/budget";

const DAY_MS = 86_400_000;
const MIN_DAYS_LOGGED = 14;

/**
 * True when, at this cycle's pace, needs and wants money would run out before payday.
 * Needs two weeks of logged spending, so a new budget is never warned.
 * shortcut: the single largest expense (usually rent) is left out of the daily pace;
 * use the recurring list if several big bills start causing false warnings.
 */
export function spendingMayRunOut(input: {
  categories: readonly Pick<BudgetCategory, "bucket" | "limitAmount">[];
  transactions: readonly Pick<BudgetTransaction, "bucket" | "amount" | "occurredAt">[];
  cycleStartDate: string | null | undefined;
  cycleEndDate: string | null | undefined;
  now?: number;
}): boolean {
  const start = Date.parse(input.cycleStartDate ?? "");
  const end = Date.parse(input.cycleEndDate ?? "");
  const now = input.now ?? Date.now();
  const spendable = (bucket: string) => bucket === "needs" || bucket === "wants";
  const allowance = input.categories.filter((c) => spendable(c.bucket)).reduce((sum, c) => sum + c.limitAmount, 0);
  const spends = input.transactions.filter((t) => spendable(t.bucket));
  if (!(allowance > 0) || !spends.length || !Number.isFinite(start) || !Number.isFinite(end)) return false;

  const daysLeft = Math.floor((end - now) / DAY_MS);
  const daysElapsed = Math.floor((now - start) / DAY_MS) + 1;
  const firstSpend = Math.min(...spends.map((t) => Date.parse(t.occurredAt)));
  if (daysLeft <= 0 || now - firstSpend < MIN_DAYS_LOGGED * DAY_MS) return false;

  const spent = spends.reduce((sum, t) => sum + t.amount, 0);
  const pace = (spent - Math.max(...spends.map((t) => t.amount))) / daysElapsed;
  return spent + pace * daysLeft > allowance;
}
