import {
  hasUnsavedExpenseEntryChanges,
  resolveDraftCategoryName,
  resolveExpenseEntryCategoryId,
} from "../expenseEntryDraft";

const blankCreate = {
  isEditing: false,
  initial: {
    amount: "",
    note: "",
    bucket: "needs" as const,
    categoryId: "default-needs",
  },
};

describe("hasUnsavedExpenseEntryChanges", () => {
  it("does not prompt for a new untouched form", () => {
    expect(
      hasUnsavedExpenseEntryChanges({
        ...blankCreate,
        current: blankCreate.initial,
      }),
    ).toBe(false);
  });

  it.each([
    ["an amount", { amount: "24.50" }],
    ["a note", { note: "Market groceries" }],
    ["a changed bucket", { bucket: "wants" as const }],
    ["a manually changed category", { categoryId: "manual-category" }],
  ])("prompts before discarding a new form with %s", (_label, change) => {
    expect(
      hasUnsavedExpenseEntryChanges({
        ...blankCreate,
        current: { ...blankCreate.initial, ...change },
      }),
    ).toBe(true);
  });

  it("prompts before discarding edits to a saved expense", () => {
    const initial = {
      amount: "12.5",
      note: "Lunch",
      bucket: "needs" as const,
      categoryId: "food",
    };

    expect(
      hasUnsavedExpenseEntryChanges({
        isEditing: true,
        initial,
        current: { ...initial, note: "Lunch with team" },
      }),
    ).toBe(true);
  });

  it("does not prompt when edit values match the saved expense", () => {
    const initial = {
      amount: "12.5",
      note: "Lunch",
      bucket: "needs" as const,
      categoryId: "food",
    };

    expect(
      hasUnsavedExpenseEntryChanges({
        isEditing: true,
        initial,
        current: initial,
      }),
    ).toBe(false);
  });
});

describe("resolveExpenseEntryCategoryId", () => {
  it("keeps an existing category id when it is missing from the available category list", () => {
    expect(resolveExpenseEntryCategoryId("legacy-category", true, ["current-category"]))
      .toBe("legacy-category");
  });

  it("uses the first available category for a new entry without a valid selection", () => {
    expect(resolveExpenseEntryCategoryId(null, false, ["first-category", "second-category"]))
      .toBe("first-category");
  });
});

describe("resolveDraftCategoryName", () => {
  it("resolves an old-cycle draft category even when the current cycle has different categories", () => {
    const draft = { cycleId: "old-cycle", categoryId: "old-food" };
    const allCategories = [
      { id: "old-food", name: "Food", cycleId: "old-cycle" },
      { id: "new-food", name: "New food", cycleId: "new-cycle" },
    ];

    expect(resolveDraftCategoryName(draft, allCategories)).toBe("Food");
  });
});
