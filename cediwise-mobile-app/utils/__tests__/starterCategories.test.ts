import { buildMinimalCategoryNames } from "../budgetCategorySeeding";

const buckets = (list: { bucket: string }[]) =>
  [...new Set(list.map((c) => c.bucket))].sort();

describe("starter categories after a manual setup", () => {
  it("covers every bucket when nothing was supplied", () => {
    expect(buckets(buildMinimalCategoryNames({}))).toEqual([
      "needs",
      "savings",
      "wants",
    ]);
  });

  it("covers every bucket when only interests were chosen", () => {
    expect(
      buckets(buildMinimalCategoryNames({ interests: ["Tech"] })),
    ).toEqual(["needs", "savings", "wants"]);
  });

  it("adds none when categories were supplied", () => {
    const names = buildMinimalCategoryNames({
      customCategories: [{ name: "Rent", bucket: "needs", limitAmount: 500 }],
    }).map((c) => c.name);
    expect(names).not.toContain("Groceries");
  });
});
