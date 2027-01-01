import type { BudgetCategory } from "@/types/budget";
import {
  applyRebalancePreview,
  buildRebalancePreview,
  formatRebalancePreviewRowLabel,
} from "@/utils/budgetRebalance";
import type { BudgetPlanValidationResult } from "@/utils/budgetPlanValidation";

const baseCat = (
  partial: Partial<BudgetCategory> & Pick<BudgetCategory, "id" | "name" | "bucket" | "limitAmount">,
): BudgetCategory => ({
  userId: "u1",
  cycleId: "c1",
  isCustom: false,
  parentId: null,
  sortOrder: 0,
  suggestedLimit: null,
  isArchived: false,
  manualOverride: false,
  createdAt: "",
  updatedAt: "",
  ...partial,
});

function validation(
  takeHome: number,
  categories: BudgetCategory[],
): BudgetPlanValidationResult {
  const buckets = {
    needs: {
      bucket: "needs" as const,
      allocated: 0,
      envelope: takeHome * 0.5,
      freeInBucket: 0,
      overflow: 0,
      status: "ok" as const,
    },
    wants: {
      bucket: "wants" as const,
      allocated: 0,
      envelope: takeHome * 0.3,
      freeInBucket: 0,
      overflow: 0,
      status: "ok" as const,
    },
    savings: {
      bucket: "savings" as const,
      allocated: 0,
      envelope: takeHome * 0.2,
      freeInBucket: 0,
      overflow: 0,
      status: "ok" as const,
    },
  };
  for (const c of categories) {
    buckets[c.bucket].allocated += c.limitAmount;
  }
  const totalPlanned = categories.reduce((s, c) => s + c.limitAmount, 0);
  return {
    valid: totalPlanned <= takeHome,
    takeHome,
    totalPlanned,
    unassigned: 0,
    buckets,
    violations:
      totalPlanned > takeHome
        ? [{ type: "L3", amount: totalPlanned - takeHome }]
        : [],
    lockedObligations: 0,
  };
}

describe("buildRebalancePreview", () => {
  it("anchors recurring utilities and does not zero ECG", () => {
    const takeHome = 3000;
    const categories: BudgetCategory[] = [
      baseCat({ id: "ecg", name: "ECG", bucket: "needs", limitAmount: 0 }),
      baseCat({ id: "water", name: "Ghana Water", bucket: "needs", limitAmount: 0 }),
      baseCat({ id: "rent", name: "Rent", bucket: "needs", limitAmount: 2000 }),
      baseCat({ id: "groceries", name: "Groceries", bucket: "needs", limitAmount: 800 }),
      baseCat({ id: "dining", name: "Dining Out", bucket: "wants", limitAmount: 600 }),
      baseCat({ id: "data", name: "Data Bundles", bucket: "wants", limitAmount: 200 }),
      baseCat({ id: "savings", name: "Savings", bucket: "savings", limitAmount: 400 }),
    ];

    const preview = buildRebalancePreview(
      categories,
      validation(takeHome, categories),
      {
        recurringExpenses: [
          {
            id: "r1",
            userId: "u1",
            name: "ECG",
            amount: 150,
            frequency: "monthly",
            bucket: "needs",
            startDate: "2020-01-01",
            isActive: true,
            autoAllocate: true,
            createdAt: "",
            updatedAt: "",
          },
          {
            id: "r2",
            userId: "u1",
            name: "Ghana Water",
            amount: 80,
            frequency: "monthly",
            bucket: "needs",
            startDate: "2020-01-01",
            isActive: true,
            autoAllocate: true,
            createdAt: "",
            updatedAt: "",
          },
        ],
      },
    );

    const ecgRow = preview.rows.find((r) => r.categoryId === "ecg");
    const waterRow = preview.rows.find((r) => r.categoryId === "water");
    expect(ecgRow?.proposed ?? preview.proposedByCategoryId?.get("ecg")).toBe(150);
    expect(waterRow?.proposed ?? preview.proposedByCategoryId?.get("water")).toBe(80);
    expect(preview.totalAfter).toBeLessThanOrEqual(takeHome + 0.01);
    expect(preview.lockedCategoryIds?.has("ecg")).toBe(true);
  });

  it("uses all of take-home without overspending, and never goes below what is already spent", () => {
    // The case where the AI cut 1,950 instead of 1,200 and left 750 unassigned.
    const cats = ([["Rent", "needs", 1200], ["Groceries", "needs", 900], ["Transport", "needs", 700], ["Utilities", "needs", 300], ["Church giving", "needs", 200],
      ["Dining Out", "wants", 600], ["Clothing", "wants", 400], ["Data Bundles", "wants", 200], ["Entertainment", "wants", 300], ["Savings", "savings", 900]] as const)
      .map(([name, bucket, limitAmount]) => baseCat({ id: name, name, bucket, limitAmount }));
    const spentByCategoryId = { Groceries: 300, Transport: 250, "Dining Out": 200, "Data Bundles": 100, "Church giving": 50 };
    const preview = buildRebalancePreview(cats, validation(4500, cats), { recurringExpenses: [], spentByCategoryId });
    expect(preview.totalAfter).toBeLessThanOrEqual(4500.01);
    expect(preview.totalAfter).toBeGreaterThan(4499);
    for (const [id, spent] of Object.entries(spentByCategoryId)) {
      expect(preview.proposedByCategoryId?.get(id) ?? 0).toBeGreaterThanOrEqual(spent);
    }
  });

  describe("when a limit the user set takes most of the income", () => {
    const build = (transport: number, spent: Record<string, number>) => {
      const cats = [
        baseCat({ id: "g", name: "Groceries", bucket: "needs", limitAmount: 857.14 }),
        baseCat({ id: "t", name: "Transport", bucket: "needs", limitAmount: transport, manualOverride: true }),
        baseCat({ id: "n", name: "General", bucket: "needs", limitAmount: 285.71 }),
        baseCat({ id: "o", name: "Others", bucket: "wants", limitAmount: 1000 }),
        baseCat({ id: "s", name: "Savings", bucket: "savings", limitAmount: 2000 }),
      ];
      return buildRebalancePreview(cats, validation(5000, cats), { recurringExpenses: [], spentByCategoryId: spent });
    };

    it("cuts savings before going below what is already spent", () => {
      const preview = build(3000, { g: 530, t: 820, o: 450 });
      const limit = (id: string) => preview.proposedByCategoryId?.get(id) ?? 0;
      expect(limit("t")).toBe(3000);
      expect(limit("g")).toBeGreaterThanOrEqual(530);
      expect(limit("o")).toBeGreaterThanOrEqual(450);
      expect(preview.totalAfter).toBeCloseTo(5000, 2);
    });

    it("says so when the plan still cannot fit", () => {
      const preview = build(4800, { g: 530, t: 820, o: 450 });
      expect(preview.totalAfter).toBeGreaterThan(5000);
      expect(preview.note).toContain("₵780.00 above your take-home pay");
    });

    it("does not remove a duplicate's spending from the plan", () => {
      const cats = [
        baseCat({ id: "d", name: "Data", bucket: "wants", limitAmount: 100 }),
        baseCat({ id: "b", name: "Data Bundles", bucket: "wants", limitAmount: 100 }),
        baseCat({ id: "t", name: "Transport", bucket: "needs", limitAmount: 4700, manualOverride: true }),
        baseCat({ id: "s", name: "Savings", bucket: "savings", limitAmount: 500 }),
      ];
      const preview = buildRebalancePreview(cats, validation(5000, cats), { recurringExpenses: [], spentByCategoryId: { d: 90, b: 80 } });
      const kept = Math.max(preview.proposedByCategoryId?.get("d") ?? 0, preview.proposedByCategoryId?.get("b") ?? 0);
      expect(kept).toBeGreaterThanOrEqual(170);
    });
  });

  it("schedules School Fees for deletion for family without recurring", () => {
    const takeHome = 3000;
    const categories: BudgetCategory[] = [
      baseCat({ id: "school", name: "School Fees", bucket: "needs", limitAmount: 400 }),
      baseCat({ id: "rent", name: "Rent", bucket: "needs", limitAmount: 1200 }),
      baseCat({ id: "groceries", name: "Groceries", bucket: "needs", limitAmount: 500 }),
      baseCat({ id: "dining", name: "Dining Out", bucket: "wants", limitAmount: 400 }),
      baseCat({ id: "data", name: "Data Bundles", bucket: "wants", limitAmount: 200 }),
      baseCat({ id: "savings", name: "Savings", bucket: "savings", limitAmount: 300 }),
    ];

    const preview = buildRebalancePreview(
      categories,
      validation(takeHome, categories),
      { lifeStage: "family" },
    );

    expect(preview.deleteCategoryIds).toEqual(["school"]);
    expect(preview.proposedByCategoryId?.get("school")).toBe(0);
    const schoolRow = preview.rows.find((r) => r.categoryId === "school");
    expect(schoolRow?.kind).toBe("deleted");
    expect(formatRebalancePreviewRowLabel(schoolRow!)).toContain("Deleted");
  });

  it("schedules School Fees for deletion for young_professional without recurring", () => {
    const takeHome = 3000;
    const categories: BudgetCategory[] = [
      baseCat({ id: "school", name: "School Fees", bucket: "needs", limitAmount: 400 }),
      baseCat({ id: "rent", name: "Rent", bucket: "needs", limitAmount: 1200 }),
      baseCat({ id: "groceries", name: "Groceries", bucket: "needs", limitAmount: 500 }),
      baseCat({ id: "dining", name: "Dining Out", bucket: "wants", limitAmount: 400 }),
      baseCat({ id: "data", name: "Data Bundles", bucket: "wants", limitAmount: 200 }),
      baseCat({ id: "savings", name: "Savings", bucket: "savings", limitAmount: 300 }),
    ];

    const preview = buildRebalancePreview(
      categories,
      validation(takeHome, categories),
      { lifeStage: "young_professional" },
    );

    expect(preview.proposedByCategoryId?.get("school")).toBe(0);
    expect(preview.deleteCategoryIds).toEqual(["school"]);
    expect(preview.totalAfter).toBeLessThanOrEqual(takeHome + 0.01);
  });

  it("applyRebalancePreview removes deleted categories", () => {
    const categories: BudgetCategory[] = [
      baseCat({ id: "school", name: "School Fees", bucket: "needs", limitAmount: 400 }),
      baseCat({ id: "rent", name: "Rent", bucket: "needs", limitAmount: 1200 }),
    ];
    const preview = buildRebalancePreview(
      categories,
      validation(3000, categories),
      { lifeStage: "young_professional" },
    );
    const next = applyRebalancePreview(categories, preview);
    expect(next.some((c) => c.id === "school")).toBe(false);
    expect(next.find((c) => c.id === "rent")).toBeDefined();
  });

  it("merges Data into Data Bundles and zeros the duplicate", () => {
    const takeHome = 3000;
    const categories: BudgetCategory[] = [
      baseCat({ id: "data", name: "Data", bucket: "wants", limitAmount: 80 }),
      baseCat({ id: "bundles", name: "Data Bundles", bucket: "wants", limitAmount: 120 }),
      baseCat({ id: "rent", name: "Rent", bucket: "needs", limitAmount: 1200 }),
      baseCat({ id: "groceries", name: "Groceries", bucket: "needs", limitAmount: 500 }),
      baseCat({ id: "savings", name: "Savings", bucket: "savings", limitAmount: 400 }),
    ];

    const preview = buildRebalancePreview(
      categories,
      validation(takeHome, categories),
      { lifeStage: "young_professional" },
    );

    expect(preview.proposedByCategoryId?.get("data")).toBe(0);
    expect(preview.proposedByCategoryId?.get("bundles")).toBeGreaterThan(0);
    const dataRow = preview.rows.find((r) => r.categoryId === "data");
    expect(dataRow?.kind).toBe("duplicate_removed");
    expect(dataRow?.mergedIntoName).toBe("Data Bundles");
    expect(formatRebalancePreviewRowLabel(dataRow!)).toContain("Duplicate");
  });
});
