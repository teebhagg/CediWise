import type { BudgetSplit } from "./resolveBudgetSplit";

export type AdjustableBudgetBucket = "needs" | "savings";
export type AllocationDirection = "increase" | "decrease";
export type AllocationFixedAmount = { bucket: "needs" | "wants" | "savings"; amount: number };
export type RecurringFixedAmount = {
  name: string;
  bucket: "needs" | "wants" | "savings";
  categoryId?: string | null;
  monthlyAmount: number;
};

export function collectFixedEditAllocationAmounts(
  proposedCategories: { name: string; bucket: "needs" | "wants" | "savings"; limit: number }[],
  existingCategories: { id: string; name: string; bucket: "needs" | "wants" | "savings"; limitAmount: number; manualOverride: boolean }[],
  recurringAmounts: RecurringFixedAmount[] = [],
): AllocationFixedAmount[] {
  const proposedKeys = new Set(
    proposedCategories.map((category) => `${category.bucket}:${category.name.trim().toLowerCase()}`),
  );
  const categoryKeyById = new Map(
    existingCategories
      .map((category) => [category.id, `${category.bucket}:${category.name.trim().toLowerCase()}`]),
  );
  const recurringTotals = new Map<string, { bucket: RecurringFixedAmount["bucket"]; amount: number }>();
  for (const recurring of recurringAmounts) {
    if (!Number.isFinite(recurring.monthlyAmount) || recurring.monthlyAmount <= 0) continue;
    const key = (recurring.categoryId && categoryKeyById.get(recurring.categoryId)) ??
      `${recurring.bucket}:${recurring.name.trim().toLowerCase()}`;
    const current = recurringTotals.get(key);
    recurringTotals.set(key, {
      bucket: recurring.bucket,
      amount: (current?.amount ?? 0) + recurring.monthlyAmount,
    });
  }

  const fixedByKey = new Map<string, { bucket: AllocationFixedAmount["bucket"]; amount: number }>();
  for (const category of existingCategories) {
    const key = `${category.bucket}:${category.name.trim().toLowerCase()}`;
    if (category.manualOverride && !proposedKeys.has(key)) {
      fixedByKey.set(key, { bucket: category.bucket, amount: category.limitAmount });
    }
  }
  for (const category of proposedCategories) {
    const key = `${category.bucket}:${category.name.trim().toLowerCase()}`;
    fixedByKey.set(key, { bucket: category.bucket, amount: category.limit });
  }
  for (const [key, recurring] of recurringTotals) fixedByKey.set(key, recurring);

  return [...fixedByKey.values()];
}

export function findAllocationOverflow(
  netIncome: number,
  split: BudgetSplit,
  fixedAmounts: AllocationFixedAmount[],
): string | null {
  const totals = { needs: 0, wants: 0, savings: 0 };
  for (const item of fixedAmounts) {
    if (Number.isFinite(item.amount) && item.amount > 0) totals[item.bucket] += item.amount;
  }
  const capacities = {
    needs: netIncome * split.needsPct,
    wants: netIncome * split.wantsPct,
    savings: netIncome * split.savingsPct,
  };
  const labels = { needs: "Needs", wants: "Wants", savings: "Savings" };
  for (const bucket of ["needs", "wants", "savings"] as const) {
    if (totals[bucket] > capacities[bucket] + 0.01) {
      return `${labels[bucket]} allocations exceed this budget's ${Math.round(capacities[bucket])} monthly limit. Adjust the split or reduce those fixed amounts.`;
    }
  }
  return null;
}

const ADJUSTMENT_STEP = 5;

function toIntegerPercentages(split: BudgetSplit) {
  const raw = [split.needsPct, split.wantsPct, split.savingsPct];
  if (raw.some((value) => !Number.isFinite(value) || value < 0)) return null;
  const rawTotal = raw.reduce((sum, value) => sum + value, 0);
  if (rawTotal <= 0) return null;
  const exact = raw.map((value) => (value / rawTotal) * 100);
  const values = exact.map(Math.floor);
  let remaining = 100 - values.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);
  for (let index = 0; index < remaining; index += 1) values[order[index].index] += 1;
  return { needsPct: values[0], wantsPct: values[1], savingsPct: values[2] };
}

/** Shifts five percentage points between the chosen bucket and Wants, preserving a 100% total. */
export function adjustBudgetSplit(
  split: BudgetSplit,
  bucket: AdjustableBudgetBucket,
  direction: AllocationDirection,
): BudgetSplit {
  const values = toIntegerPercentages(split);
  if (!values) return split;
  const targetKey = bucket === "needs" ? "needsPct" : "savingsPct";
  const target = values[targetKey];
  const wants = values.wantsPct;

  if (direction === "increase") {
    if (wants < ADJUSTMENT_STEP || target + ADJUSTMENT_STEP > 100) return split;
    values[targetKey] += ADJUSTMENT_STEP;
    values.wantsPct -= ADJUSTMENT_STEP;
  } else {
    if (target < ADJUSTMENT_STEP || wants + ADJUSTMENT_STEP > 100) return split;
    values[targetKey] -= ADJUSTMENT_STEP;
    values.wantsPct += ADJUSTMENT_STEP;
  }

  return {
    needsPct: values.needsPct / 100,
    wantsPct: values.wantsPct / 100,
    savingsPct: values.savingsPct / 100,
  };
}
