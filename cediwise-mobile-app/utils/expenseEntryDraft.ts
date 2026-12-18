import type { BudgetBucket, BudgetCategory, DraftBudgetTransaction } from "@/types/budget";

export type ExpenseEntryDraft = {
  amount: string;
  note: string;
  bucket: BudgetBucket;
  categoryId: string | null;
};

type HasUnsavedExpenseEntryChangesInput = {
  current: ExpenseEntryDraft;
  initial: ExpenseEntryDraft;
  isEditing: boolean;
};

export function resolveExpenseEntryCategoryId(
  categoryId: string | null,
  isEditing: boolean,
  availableCategoryIds: string[],
): string | null {
  if (isEditing) return categoryId;
  if (categoryId && availableCategoryIds.includes(categoryId)) return categoryId;
  return availableCategoryIds[0] ?? null;
}

export function resolveDraftCategoryName(
  draft: Pick<DraftBudgetTransaction, "categoryId" | "cycleId">,
  categories: readonly Pick<BudgetCategory, "id" | "cycleId" | "name">[],
): string {
  if (!draft.categoryId) return "Uncategorised";
  return categories.find((category) =>
    category.id === draft.categoryId && (!draft.cycleId || category.cycleId === draft.cycleId),
  )?.name ?? "Uncategorised";
}

export function hasUnsavedExpenseEntryChanges({
  current,
  initial,
  isEditing,
}: HasUnsavedExpenseEntryChangesInput): boolean {
  if (!isEditing) {
    return (
      current.amount.trim().length > 0 ||
      current.note.trim().length > 0 ||
      current.bucket !== initial.bucket ||
      current.categoryId !== initial.categoryId
    );
  }

  return (
    current.amount !== initial.amount ||
    current.note !== initial.note ||
    current.bucket !== initial.bucket ||
    current.categoryId !== initial.categoryId
  );
}
