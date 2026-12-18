/** Keep an edited record's saved category when it is no longer an active choice. */
export function reconcileBudgetCategorySelection(
  selectedCategoryId: string | null,
  activeCategoryIds: readonly string[],
  options: { editing: boolean; selectFirstWhenMissing?: boolean },
): string | null {
  if (options.editing) return selectedCategoryId;
  if (selectedCategoryId && activeCategoryIds.includes(selectedCategoryId)) {
    return selectedCategoryId;
  }
  return options.selectFirstWhenMissing ? activeCategoryIds[0] ?? null : null;
}
