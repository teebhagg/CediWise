import { reconcileBudgetCategorySelection } from "../budgetCategorySelection";

describe("budget category editor selection", () => {
  it("keeps an archived category linked while editing an existing record", () => {
    expect(reconcileBudgetCategorySelection("archived-id", ["active-id"], { editing: true })).toBe("archived-id");
  });

  it("clears an unavailable category for a new record", () => {
    expect(reconcileBudgetCategorySelection("archived-id", ["active-id"], { editing: false })).toBeNull();
  });

  it("selects the first active category for a new expense when needed", () => {
    expect(reconcileBudgetCategorySelection(null, ["first-id", "second-id"], { editing: false, selectFirstWhenMissing: true })).toBe("first-id");
  });
});
