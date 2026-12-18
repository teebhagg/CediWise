/** Pure rules for the add-expense sheet. */
import { getCategoryIcon, type CategoryIconName } from "../constants/categoryIcons";
import { CATEGORY_SYMBOLS } from "../constants/categorySymbols";
import type {
  BudgetBucket,
  BudgetCategory,
  BudgetTransaction,
} from "../types/budget";

export type ExpenseCategoryChoice = {
  id: string;
  name: string;
  bucket: BudgetBucket;
  icon: CategoryIconName;
  /** Limit minus spending this cycle; null when the category has no limit. */
  remaining: number | null;
};

const roundMoney = (value: number) => Math.round(value * 100) / 100;

/**
 * Categories in the order a person is likely to want them: most recently used
 * first, then the preferred bucket, then budget order.
 */
export function rankExpenseCategories(
  categories: BudgetCategory[],
  transactions: BudgetTransaction[],
  preferredBucket?: BudgetBucket,
): ExpenseCategoryChoice[] {
  const lastUsed = new Map<string, string>();
  const spent = new Map<string, number>();
  const cycleByCategory = new Map(categories.map((c) => [c.id, c.cycleId]));

  for (const tx of transactions) {
    const id = tx.categoryId;
    if (!id || !cycleByCategory.has(id)) continue;
    if (cycleByCategory.get(id) === tx.cycleId) {
      spent.set(id, (spent.get(id) ?? 0) + tx.amount);
    }
    const usedAt = tx.createdAt || tx.occurredAt;
    if (usedAt > (lastUsed.get(id) ?? "")) lastUsed.set(id, usedAt);
  }

  return categories
    .filter((c) => !c.isArchived)
    .sort(
      (a, b) =>
        (lastUsed.get(b.id) ?? "").localeCompare(lastUsed.get(a.id) ?? "") ||
        Number(b.bucket === preferredBucket) -
          Number(a.bucket === preferredBucket) ||
        a.sortOrder - b.sortOrder,
    )
    .map((c) => ({
      id: c.id,
      name: c.name,
      bucket: c.bucket,
      icon:
        c.icon && c.icon in CATEGORY_SYMBOLS
          ? (c.icon as CategoryIconName)
          : getCategoryIcon(c.name),
      remaining:
        c.limitAmount > 0
          ? roundMoney(c.limitAmount - (spent.get(c.id) ?? 0))
          : null,
    }));
}

/** Accepts a comma decimal separator; returns null for anything not above zero. */
export function parseExpenseAmount(input: string): number | null {
  const normalised = input.trim().replace(",", ".");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(normalised)) return null;
  const value = roundMoney(Number(normalised));
  return value > 0 ? value : null;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Local midnight of a YYYY-MM-DD date. */
export function parseLocalDate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y!, m! - 1, d);
}

export function describeUnsavedExpenses(draftCount: number): string {
  if (draftCount === 0) return "The expense you started won't be saved.";
  return `${draftCount} expense${draftCount === 1 ? " hasn't" : "s haven't"} been saved.`;
}
