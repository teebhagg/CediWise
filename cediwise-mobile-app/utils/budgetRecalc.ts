import {
  computeWeightedCategoryLimits,
  type CategoryLimitInput,
} from "../calculators/category-weights";
import type {
  BudgetBucket,
  BudgetCategory,
  BudgetState,
  RecurringExpense,
} from "../types/budget";
import {
  blendAllocation,
  getHistoricalAvgByCategory,
} from "./allocationBlending";
import { getMonthlyNetIncome } from "./incomeCalculations";
import { planningIncomeSources } from "./cycleIncome";
import {
  filterEffectiveRecurringExpenses,
  toMonthlyEquivalentAmount,
} from "./recurringHelpers";
import type { TaxConfig } from "./taxSync";
import { uuidv4 } from "./uuid";
import { selectActiveBudgetCycle } from "./budgetCycleSelector";

export type BudgetRecalcOptions = {
  recurringExpenses?: RecurringExpense[];
  taxConfig?: TaxConfig;
};

/**
 * Recalculate category limits from current allocations using weighted distribution.
 * Bucket totals use full net income; recurring rows do not reduce the envelope base.
 * Recurring rows with autoAllocate optionally reserve category limits via fixedAmount.
 */
export function recalculateBudgetFromAllocations(
  state: BudgetState,
  options?: BudgetRecalcOptions,
): BudgetState {
  const activeCycle = selectActiveBudgetCycle(state.cycles);
  if (!activeCycle) return state;

  const recurring = options?.recurringExpenses ?? [];
  const monthlyNetIncome = getMonthlyNetIncome(
    planningIncomeSources(state.incomeSources, activeCycle),
    options?.taxConfig,
  );
  const effectiveRecurring = filterEffectiveRecurringExpenses(
    recurring,
    new Date(),
  );
  const budgetBaseline = Math.max(0, monthlyNetIncome);

  const bucketTotals: Record<BudgetBucket, number> = {
    needs: budgetBaseline * activeCycle.needsPct,
    wants: budgetBaseline * activeCycle.wantsPct,
    savings: budgetBaseline * activeCycle.savingsPct,
  };

  const now = new Date().toISOString();
  let workingCats = state.categories.filter(
    (c) => c.cycleId === activeCycle.id && !c.isArchived,
  );

  const reserveAuto = effectiveRecurring.filter((e) => e.autoAllocate);
  const existingNameKeys = new Set(
    workingCats.map((c) => `${c.bucket}:${c.name.trim().toLowerCase()}`),
  );

  const newCats: BudgetCategory[] = [];
  for (const exp of reserveAuto) {
    const monthly = toMonthlyEquivalentAmount(exp.amount, exp.frequency);
    if (monthly <= 0) continue;

    let matched = exp.categoryId
      ? workingCats.find((c) => c.id === exp.categoryId && c.bucket === exp.bucket)
      : undefined;
    if (!matched) {
      matched = workingCats.find(
        (c) =>
          c.bucket === exp.bucket &&
          c.name.trim().toLowerCase() === exp.name.trim().toLowerCase(),
      );
    }
    if (matched) continue;

    const nk = `${exp.bucket}:${exp.name.trim().toLowerCase()}`;
    if (existingNameKeys.has(nk)) continue;
    existingNameKeys.add(nk);

    const sortOrder =
      workingCats.filter((c) => c.bucket === exp.bucket).length +
      newCats.filter((c) => c.bucket === exp.bucket).length;

    newCats.push({
      id: uuidv4(),
      userId: state.userId,
      cycleId: activeCycle.id,
      bucket: exp.bucket,
      name: exp.name.trim(),
      limitAmount: 0,
      isCustom: true,
      parentId: null,
      sortOrder,
      suggestedLimit: null,
      isArchived: false,
      manualOverride: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  workingCats = [...workingCats, ...newCats];

  const fixedByCatId = new Map<string, number>();
  const addFixed = (catId: string, amt: number) => {
    fixedByCatId.set(catId, (fixedByCatId.get(catId) ?? 0) + amt);
  };

  for (const exp of reserveAuto) {
    const monthly = toMonthlyEquivalentAmount(exp.amount, exp.frequency);
    if (monthly <= 0) continue;

    let matched = exp.categoryId
      ? workingCats.find((c) => c.id === exp.categoryId && c.bucket === exp.bucket)
      : undefined;
    if (!matched) {
      matched = workingCats.find(
        (c) =>
          c.bucket === exp.bucket &&
          c.name.trim().toLowerCase() === exp.name.trim().toLowerCase(),
      );
    }
    if (matched) addFixed(matched.id, monthly);
  }

  const limitsByBucketAndName = new Map<string, number>();
  const historical = getHistoricalAvgByCategory(state, activeCycle.id);

  for (const bucket of ["needs", "wants", "savings"] as const) {
    const bucketCats = workingCats.filter((c) => c.bucket === bucket);
    const inputs: CategoryLimitInput[] = bucketCats.map((c) => ({
      name: c.name,
      bucket,
      fixedAmount: fixedByCatId.get(c.id) ?? (c.manualOverride ? c.limitAmount : undefined),
      manualOverride: c.manualOverride,
    }));
    const limits = computeWeightedCategoryLimits(
      bucketTotals[bucket],
      inputs,
      state.prefs?.lifeStage ?? null,
    );
    const fixedTotal = inputs.reduce(
      (sum, input) => sum + Math.max(0, input.fixedAmount ?? 0),
      0,
    );
    const flexible = bucketCats
      .filter((category) => {
        const fixedAmount = fixedByCatId.get(category.id);
        return !category.manualOverride && !(fixedAmount !== undefined && fixedAmount > 0);
      })
      .map((category) => {
        const templateLimit = limits.get(category.name);
        if (templateLimit == null) return { category, amount: 0 };
        const hist = historical.get(`${bucket}:${category.name}`);
        return {
          category,
          amount: blendAllocation(
            templateLimit,
            hist?.avgSpent ?? null,
            hist?.variance ?? 0,
            hist?.cycleCount ?? 0,
          ),
        };
      });
    const blendedTotal = flexible.reduce((sum, entry) => sum + entry.amount, 0);
    const available = Math.max(0, bucketTotals[bucket] - fixedTotal);
    const scale = blendedTotal > available && blendedTotal > 0
      ? available / blendedTotal
      : 1;

    for (const input of inputs) {
      if ((input.fixedAmount ?? 0) > 0) {
        limitsByBucketAndName.set(`${bucket}:${input.name}`, input.fixedAmount ?? 0);
      }
    }
    for (const { category, amount } of flexible) {
      // Round down only while scaling so decimal rounding cannot exceed the envelope.
      const bounded = scale < 1
        ? Math.floor(amount * scale * 100) / 100
        : Math.round(amount * 100) / 100;
      limitsByBucketAndName.set(`${bucket}:${category.name}`, bounded);
    }
  }

  const nextActiveCats = workingCats.map((c) => {
    const fixedAmount = fixedByCatId.get(c.id);
    if (fixedAmount !== undefined) {
      return { ...c, limitAmount: fixedAmount, updatedAt: now };
    }
    if (c.manualOverride) return c;
    const templateLimit = limitsByBucketAndName.get(`${c.bucket}:${c.name}`);
    if (templateLimit == null) return c;
    return { ...c, limitAmount: templateLimit, updatedAt: now };
  });

  const nextCategories = state.categories.map((c) => {
    if (c.cycleId !== activeCycle.id) return c;
    const updated = nextActiveCats.find((x) => x.id === c.id);
    return updated ?? c;
  });

  const existingIds = new Set(nextCategories.map((c) => c.id));
  // Append the recalculated copies: the originals in `newCats` still have a 0 limit.
  const appended = nextActiveCats.filter((c) => !existingIds.has(c.id));

  return {
    ...state,
    categories: [...nextCategories, ...appended],
    updatedAt: now,
  };
}

/**
 * Categories of the newest cycle in `next` that are new, or whose limit changed.
 * The cycle is read from `next`, because a caller's rendered state can still
 * point at the previous cycle straight after a new one is set up.
 */
export function getCategoriesToSync(
  before: BudgetState,
  next: BudgetState,
): BudgetCategory[] {
  const activeCycle = selectActiveBudgetCycle(next.cycles);
  if (!activeCycle) return [];
  const previousLimits = new Map(
    before.categories.map((c) => [c.id, c.limitAmount]),
  );
  return next.categories.filter(
    (c) =>
      c.cycleId === activeCycle.id &&
      previousLimits.get(c.id) !== c.limitAmount,
  );
}
