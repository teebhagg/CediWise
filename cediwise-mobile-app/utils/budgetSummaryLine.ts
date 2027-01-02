import type { BudgetCategory, BudgetTransaction } from "@/types/budget";
import { formatCurrency } from "./formatCurrency";

/** The one thing worth knowing about this cycle's categories. Worked out on the phone, so it is instant and works offline. */
export function budgetSummaryLine(
  categories: Pick<BudgetCategory, "id" | "name" | "bucket" | "limitAmount">[],
  transactions: Pick<BudgetTransaction, "categoryId" | "amount">[],
): string {
  const rows = categories
    .filter((c) => c.bucket !== "savings")
    .map((c) => {
      const own = transactions.filter((t) => t.categoryId === c.id && t.amount > 0);
      return { name: c.name, limit: c.limitAmount, spent: own.reduce((sum, t) => sum + t.amount, 0), payments: own.length };
    })
    .filter((c) => c.spent > 0);

  const over = rows.filter((c) => c.limit > 0 && c.spent > c.limit).sort((a, b) => b.spent - b.limit - (a.spent - a.limit))[0];
  if (over) return `${over.name} is ₵${formatCurrency(over.spent - over.limit)} over its limit.`;

  // One or two payments is usually a bill, and a paid bill at its limit is fine.
  const close = rows.filter((c) => c.limit > 0 && c.payments >= 3 && c.spent / c.limit >= 0.85).sort((a, b) => b.spent / b.limit - a.spent / a.limit)[0];
  if (close) return `${close.name} has used ${Math.floor((close.spent / close.limit) * 100)}% of its limit, with ₵${formatCurrency(close.limit - close.spent)} left.`;

  const biggest = rows.sort((a, b) => b.spent - a.spent)[0];
  if (biggest) return `Your biggest spending so far is ${biggest.name}, at ₵${formatCurrency(biggest.spent)}.`;

  const loose = transactions.filter((t) => t.amount > 0 && !categories.some((c) => c.id === t.categoryId)).reduce((sum, t) => sum + t.amount, 0);
  return loose > 0 ? `You have spent ₵${formatCurrency(loose)} so far, with no category chosen yet.` : "Nothing spent yet this cycle.";
}

/** Free accounts do not see the score, so a warning behind it is shown here. A budget check-in can be about either. */
export function freeBudgetSummary(line: string | null, health: { score: number; summary: string } | null): string | null {
  return [health && health.score < 100 ? health.summary : null, line].filter(Boolean).join(" ") || null;
}
