import type { BudgetCategory, BudgetTransaction } from "../../types/budget";
import {
  describeUnsavedExpenses,
  parseExpenseAmount,
  parseLocalDate,
  rankExpenseCategories,
} from "../expenseEntry";
import { groupCategoryChoices } from "../../components/features/expenses/ExpenseCategorySelect.shared";

const category = (
  id: string,
  bucket: BudgetCategory["bucket"],
  limitAmount: number,
  sortOrder: number,
) =>
  ({ id, name: id, bucket, limitAmount, sortOrder, cycleId: "now", isArchived: false }) as BudgetCategory;

const tx = (categoryId: string, amount: number, createdAt: string, cycleId = "now") =>
  ({ categoryId, amount, createdAt, occurredAt: createdAt, cycleId }) as BudgetTransaction;

describe("rankExpenseCategories", () => {
  const categories = [
    category("rent", "needs", 1000, 0),
    category("data", "wants", 100, 1),
    category("food", "needs", 0, 2),
  ];

  it("puts recently used categories first and shows what is left this cycle", () => {
    const ranked = rankExpenseCategories(categories, [
      tx("data", 130, "2026-11-02T10:00:00Z"),
      tx("rent", 250.1, "2026-11-01T10:00:00Z"),
      tx("rent", 999, "2026-10-01T10:00:00Z", "before"),
    ]);

    expect(ranked.map((c) => [c.id, c.remaining])).toEqual([
      ["data", -30],
      ["rent", 749.9],
      ["food", null],
    ]);
  });

  it("falls back to the preferred bucket, then budget order, and hides archived ones", () => {
    const ranked = rankExpenseCategories(
      [...categories, { ...category("old", "wants", 5, 0), isArchived: true }],
      [],
      "wants",
    );

    expect(ranked.map((c) => c.id)).toEqual(["data", "rent", "food"]);
  });
});

describe("expense entry input", () => {
  it("accepts positive amounts only", () => {
    expect(parseExpenseAmount("12.50")).toBe(12.5);
    expect(parseExpenseAmount("12,5")).toBe(12.5);
    expect(parseExpenseAmount(".5")).toBe(0.5);
    for (const bad of ["", "0", "-3", "1.2.3", "abc", "0.001"]) {
      expect(parseExpenseAmount(bad)).toBeNull();
    }
  });

  it("reads cycle dates as local days", () => {
    const date = parseLocalDate("2026-11-05");
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 10, 5]);
  });

  it("says what would be lost", () => {
    expect(describeUnsavedExpenses(0)).toBe("The expense you started won't be saved.");
    expect(describeUnsavedExpenses(1)).toBe("1 expense hasn't been saved.");
    expect(describeUnsavedExpenses(3)).toBe("3 expenses haven't been saved.");
  });
});

describe("category menu", () => {
  const choice = (id: string, bucket: BudgetCategory["bucket"]) => ({
    id,
    name: id,
    bucket,
    icon: "Wallet" as const,
    remaining: null,
  });

  it("suggests the first three, then lists every other category once by bucket", () => {
    const groups = groupCategoryChoices([
      choice("a", "wants"),
      choice("b", "needs"),
      choice("c", "needs"),
      choice("d", "savings"),
      choice("e", "needs"),
      choice("f", "wants"),
      choice("g", "needs"),
    ]);

    expect(groups.map((g) => [g.title, g.choices.map((c) => c.id)])).toEqual([
      ["Suggested", ["a", "b", "c"]],
      ["Needs", ["e", "g"]],
      ["Wants", ["f"]],
      ["Savings", ["d"]],
    ]);
  });

  it("takes a saved icon, falling back to one matching the name", () => {
    const ranked = rankExpenseCategories(
      [
        { ...category("Rent", "needs", 0, 0), icon: "Plane" },
        { ...category("Transport", "needs", 0, 1), icon: "NotAnIcon" },
      ],
      [],
    );

    expect(ranked.map((c) => c.icon)).toEqual(["Plane", "Bus"]);
  });
});
