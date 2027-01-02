import moment from "moment";

import type { BudgetCategory, BudgetCycle, BudgetTransaction } from "@/types/budget";
import type { SmartTip, SmartTipScreen } from "@/types/smartTip";
import { NEAR_LIMIT_RATIO } from "@/utils/financeSuggestions";
import { formatCurrency } from "@/utils/formatCurrency";
import { toLocalDateYmd } from "@/utils/recurringHelpers";

const DAY_MS = 86_400_000;
const dayNumber = (ymd: string) => Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`) / DAY_MS;
const money = (value: number) => `₵${formatCurrency(value)}`;
/** One or two payments is usually a bill, which says nothing about a daily pace. */
const HABIT_PAYMENTS = 3;
const QUIET_DAYS = 4;

/** Tips worked out on the phone from this cycle's own entries. Every figure comes from here, never from AI.
 * A limit that is passed or nearly reached belongs to utils/financeSuggestions, which can also raise it. */
export function budgetTips({ categories, transactions, cycle, now, screen }: {
  categories: readonly Pick<BudgetCategory, "id" | "name" | "bucket" | "limitAmount">[];
  /** This cycle's entries only, and all of them. */
  transactions: readonly Pick<BudgetTransaction, "categoryId" | "amount" | "occurredAt">[];
  cycle: Pick<BudgetCycle, "startDate" | "endDate">;
  now: Date;
  screen: SmartTipScreen;
}): SmartTip[] {
  const today = dayNumber(toLocalDateYmd(now));
  const start = dayNumber(cycle.startDate);
  const end = dayNumber(cycle.endDate);
  if (!(today >= start && today <= end)) return [];
  const day = today - start + 1;
  const length = end - start + 1;
  const daysLeft = length - day;
  const spending = transactions.filter((t) => t.amount > 0);
  const tips: SmartTip[] = [];

  const rows = categories.filter((c) => c.bucket !== "savings" && c.limitAmount > 0).map((c) => {
    const own = spending.filter((t) => t.categoryId === c.id);
    const spent = own.reduce((sum, t) => sum + t.amount, 0);
    return { ...c, spent, left: c.limitAmount - spent, payments: own.length };
  });

  const fast = rows.filter((c) => c.spent < NEAR_LIMIT_RATIO * c.limitAmount && c.payments >= HABIT_PAYMENTS && day >= 5 && daysLeft >= 2 && (c.spent / day) * length > c.limitAmount)
    .sort((a, b) => b.spent / b.limitAmount - a.spent / a.limitAmount)[0];
  if (fast) {
    tips.push({
      id: `budget.running_out:${fast.id}`, kind: "budget.running_out", screen, tone: "careful", score: 70,
      title: `${fast.name} is going fast`,
      body: `You have used ${money(fast.spent)} of ${money(fast.limitAmount)}, with ${daysLeft} days to go. About ${money(Math.floor((fast.left / daysLeft) * 100) / 100)} a day keeps you inside the limit.`,
      action: { label: "See expenses", run: "navigate", target: "/expenses" },
      questions: [`How can I make ${fast.name} last until payday?`, "Where can I spend less?", "Will my money last?"],
    });
  }

  const last = spending.map((t) => toLocalDateYmd(new Date(t.occurredAt))).filter((ymd) => dayNumber(ymd) <= today).sort().pop();
  const quiet = last ? today - dayNumber(last) : day;
  if (quiet >= QUIET_DAYS) {
    tips.push({
      id: `budget.nothing_logged:${cycle.startDate}`, kind: "budget.nothing_logged", screen, tone: "info", score: 50,
      title: last ? `Nothing logged since ${moment(last).format("D MMMM")}` : "Nothing logged this cycle",
      body: "Add what you have spent since then, so the amounts left in your budget are right.",
      action: { label: "Add expenses", run: "navigate", target: "/expenses" },
      questions: ["What should I log?", "How do I log MoMo spending?", "How often should I log?"],
    });
  }
  return tips;
}
