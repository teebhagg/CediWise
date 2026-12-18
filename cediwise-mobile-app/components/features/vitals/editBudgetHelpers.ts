import type { BudgetBucket } from "@/types/budget";
import type { BudgetSplit } from "./resolveBudgetSplit";

export type ProposedCategoryLimit = {
  name: string;
  bucket: BudgetBucket;
  limit: number;
};

export type ExistingCategoryLimit = {
  id: string;
  name: string;
  bucket: BudgetBucket;
  isArchived: boolean;
};

export type CategoryLimitChange =
  | { kind: "update"; id: string; bucket: BudgetBucket; name: string; limit: number }
  | { kind: "add"; bucket: BudgetBucket; name: string; limit: number };

export function planEditedCategoryLimits(
  proposed: ProposedCategoryLimit[],
  existing: ExistingCategoryLimit[],
): CategoryLimitChange[] {
  const byKey = new Map(
    existing
      .filter((category) => !category.isArchived)
      .map((category) => [`${category.bucket}:${category.name.trim().toLowerCase()}`, category]),
  );
  const unique = new Map<string, ProposedCategoryLimit>();
  for (const category of proposed) {
    const name = category.name.trim();
    if (!name || !Number.isFinite(category.limit) || category.limit < 0) continue;
    unique.set(`${category.bucket}:${name.toLowerCase()}`, { ...category, name });
  }
  return [...unique.entries()].map(([key, category]) => {
    const current = byKey.get(key);
    return current
      ? { kind: "update", id: current.id, ...category }
      : { kind: "add", ...category };
  });
}

export function resolveEditCycleSplit(
  selectedSplit: BudgetSplit,
  currentCycleSplit: BudgetSplit,
  userChangedSplit: boolean,
): BudgetSplit {
  return userChangedSplit ? selectedSplit : currentCycleSplit;
}
