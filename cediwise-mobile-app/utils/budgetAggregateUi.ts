import { CATEGORY_ICON_COLORS, CATEGORY_ICON_NAMES, getCategoryIcon, type CategoryIconName } from "../constants/categoryIcons";
import type { BudgetHistoryCoverage, BudgetCategory, BudgetCycle, BudgetTransaction } from "../types/budget";
import type { BudgetCycleAggregate, BudgetInsights } from "./budgetAggregateApi";
import type { BudgetAggregateState } from "./budgetAggregateState";
import type { InsightsRangeData } from "../components/features/budget/insights/insightsData";

export type BudgetCycleChartPoint = { label: string; amount: number };
type BudgetCategoryIdentity = Pick<BudgetCategory, "id" | "cycleId" | "bucket" | "name" | "isArchived">;

function matchingCategoryIds(
  categories: readonly BudgetCategoryIdentity[],
  cycleId: string,
  category: Pick<BudgetCategory, "bucket" | "name">,
): Set<string> {
  const nameKey = category.name.trim().toLowerCase();
  return new Set(categories
    .filter((item) => item.cycleId === cycleId && !item.isArchived && item.bucket === category.bucket &&
      item.name.trim().toLowerCase() === nameKey)
    .map((item) => item.id));
}

export function getExactPriorCycleCategorySpend(
  categories: readonly BudgetCategoryIdentity[],
  currentCategoryId: string,
  previousCycleId: string,
  aggregate: BudgetAggregateState<BudgetCycleAggregate> | null | undefined,
  revision: string | null | undefined,
): number | null {
  const currentCategory = categories.find((item) => item.id === currentCategoryId && !item.isArchived);
  if (!currentCategory || !revision || !aggregate?.value ||
      (aggregate.status !== "exact" && aggregate.status !== "empty") || aggregate.revision !== revision) return null;
  const priorIds = matchingCategoryIds(categories, previousCycleId, currentCategory);
  if (priorIds.size === 0) return null;
  return aggregate.value.categories
    .filter((item) => item.categoryId !== null && priorIds.has(item.categoryId))
    .reduce((sum, item) => sum + item.amount, 0);
}

export function hasCompleteBudgetCycleHistory(
  coverage: Pick<BudgetHistoryCoverage, "state" | "windowStart" | "revision"> | null | undefined,
  cycleId: string | null | undefined,
  cycleStartDate: string | null | undefined,
  pendingCount: number,
  transactions: readonly Pick<BudgetTransaction, "id" | "cycleId">[],
  historyConfirmedIds: readonly string[],
): boolean {
  const confirmedIds = new Set(historyConfirmedIds);
  return Boolean(
    coverage?.state === "complete" &&
      coverage.revision != null &&
      cycleId &&
      cycleStartDate &&
      coverage.windowStart <= cycleStartDate &&
      pendingCount === 0 &&
      transactions.filter((transaction) => transaction.cycleId === cycleId)
        .every((transaction) => confirmedIds.has(transaction.id)),
  );
}

export function mapBudgetInsightsToRangeData(
  result: BudgetInsights,
  categories: Pick<BudgetCategory, "id" | "name" | "icon">[],
): InsightsRangeData {
  return {
    series: result.series,
    totalSpent: result.totalSpent,
    spentWindowSpanDays: result.spentWindowSpanDays,
    averageLabel: result.averageLabel,
    dateRangeLabel: result.dateRangeLabel,
    categoryBreakdown: result.categoryBreakdown.map((item) => {
      const category = categories.find((entry) => entry.id === item.categoryId);
      const candidateIcon = category?.icon ?? item.icon;
      const icon = CATEGORY_ICON_NAMES.includes(candidateIcon as CategoryIconName)
        ? candidateIcon as CategoryIconName
        : getCategoryIcon(item.name);
      return {
        categoryId: item.categoryId,
        name: item.name,
        amount: item.amount,
        percent: item.percent,
        icon,
        color: CATEGORY_ICON_COLORS[item.colorIndex % CATEGORY_ICON_COLORS.length],
        count: item.count,
      };
    }),
  };
}

export function getExactCategoryCycleChartData(
  cycles: readonly BudgetCycle[],
  categories: readonly BudgetCategoryIdentity[],
  aggregates: Record<string, BudgetAggregateState<BudgetCycleAggregate>>,
  category: Pick<BudgetCategory, "bucket" | "name">,
  revision: string | null | undefined,
): BudgetCycleChartPoint[] | null {
  if (!revision) return null;
  const recentCycles = [...cycles]
    .sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime())
    .slice(0, 6)
    .reverse();
  const points: BudgetCycleChartPoint[] = [];
  for (const cycle of recentCycles) {
    const aggregate = aggregates[cycle.id];
    if (!aggregate?.value || (aggregate.status !== "exact" && aggregate.status !== "empty") || aggregate.revision !== revision) {
      return null;
    }
    const cycleCategoryIds = matchingCategoryIds(categories, cycle.id, category);
    if (cycleCategoryIds.size === 0) return null;
    points.push({
      label: new Date(cycle.startDate).toLocaleDateString("en-GB", { month: "short" }),
      amount: aggregate.value.categories
        .filter((item) => item.categoryId !== null && cycleCategoryIds.has(item.categoryId))
        .reduce((sum, item) => sum + item.amount, 0),
    });
  }
  return points;
}
