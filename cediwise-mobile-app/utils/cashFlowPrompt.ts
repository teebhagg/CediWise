import type { BudgetTransaction } from "@/types/budget";

const DAY_MS = 86_400_000;
const MIN_DAYS_LOGGED = 14;

export type PaceInput = {
  needsLimit: number;
  wantsLimit: number;
  transactions: readonly Pick<BudgetTransaction, "bucket" | "amount" | "occurredAt">[];
  cycleStartDate: string | null | undefined;
  cycleEndDate: string | null | undefined;
  now?: number;
};

/**
 * Where needs and wants spending is heading by payday. Null until there are two weeks
 * of logged spending, so a new budget is never judged.
 * shortcut: the single largest expense (usually rent) is left out of the daily pace;
 * use the recurring list if several big bills start causing false warnings.
 */
export function spendingPace(input: PaceInput): { allowance: number; spent: number; projected: number } | null {
  const start = Date.parse(input.cycleStartDate ?? "");
  const end = Date.parse(input.cycleEndDate ?? "");
  const now = input.now ?? Date.now();
  const allowance = input.needsLimit + input.wantsLimit;
  const spends = input.transactions.filter((t) => t.bucket === "needs" || t.bucket === "wants");
  if (!(allowance > 0) || !spends.length || !Number.isFinite(start) || !Number.isFinite(end)) return null;

  const firstSpend = Math.min(...spends.map((t) => Date.parse(t.occurredAt)));
  if (now - firstSpend < MIN_DAYS_LOGGED * DAY_MS) return null;

  const daysLeft = Math.max(0, Math.floor((end - now) / DAY_MS));
  const daysElapsed = Math.max(1, Math.floor((now - start) / DAY_MS) + 1);
  const spent = spends.reduce((sum, t) => sum + t.amount, 0);
  const pace = (spent - Math.max(...spends.map((t) => t.amount))) / daysElapsed;
  return { allowance, spent, projected: spent + pace * daysLeft };
}

/** True when, at this pace, needs and wants money would run out before payday. */
export function spendingMayRunOut(input: PaceInput): boolean {
  const pace = spendingPace(input);
  const end = Date.parse(input.cycleEndDate ?? "");
  return !!pace && end - (input.now ?? Date.now()) >= DAY_MS && pace.projected > pace.allowance;
}
