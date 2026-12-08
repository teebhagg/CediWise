import { planEditedCategoryLimits, resolveEditCycleSplit } from "../editBudgetHelpers";

describe("planEditedCategoryLimits", () => {
  it("updates matching active categories and adds new accepted categories", () => {
    expect(planEditedCategoryLimits(
      [
        { name: " Rent ", bucket: "needs", limit: 350 },
        { name: "Food", bucket: "wants", limit: 250 },
      ],
      [
        { id: "cat-1", name: "rent", bucket: "needs", isArchived: false },
        { id: "cat-old", name: "Food", bucket: "wants", isArchived: true },
      ],
    )).toEqual([
      { kind: "update", id: "cat-1", name: "Rent", bucket: "needs", limit: 350 },
      { kind: "add", name: "Food", bucket: "wants", limit: 250 },
    ]);
  });
});

describe("resolveEditCycleSplit", () => {
  it("keeps the active cycle allocation when the user did not edit the preview split", () => {
    expect(resolveEditCycleSplit(
      { needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2 },
      { needsPct: 0.45, wantsPct: 0.35, savingsPct: 0.2 },
      false,
    )).toEqual({ needsPct: 0.45, wantsPct: 0.35, savingsPct: 0.2 });
  });

  it("uses the edited split when the user changed it", () => {
    const selected = { needsPct: 0.45, wantsPct: 0.35, savingsPct: 0.2 };
    expect(resolveEditCycleSplit(selected, { needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2 }, true)).toEqual(selected);
  });
});
