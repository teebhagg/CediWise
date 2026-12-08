import type { InsightsRangeKey } from "../components/features/budget/insights/insightsData";
import type { BudgetHistoryCoverage } from "../types/budget";
import type { BudgetInsights } from "./budgetAggregateApi";
import { formatCurrency } from "./formatCurrency";

export type InsightsAggregateSnapshot = {
  ownerId: string;
  range: InsightsRangeKey;
  revision: string;
  checkedAt: string;
  value: BudgetInsights;
};

export type InsightsRequestStatus = "loading" | "stale" | "exact" | "unavailable";

export type InsightsPresentationStatus =
  | "pending"
  | "stale"
  | "unverified"
  | "loading"
  | "exact"
  | "unavailable";

type InsightsPresentationInput = {
  ownerId: string | null;
  range: InsightsRangeKey;
  coverage: BudgetHistoryCoverage | null;
  pendingCount: number;
  hasAcceptedSnapshot: boolean;
  requestStatus: InsightsRequestStatus;
  aggregate: InsightsAggregateSnapshot | null;
};

type NonExactPresentationStatus = Exclude<InsightsPresentationStatus, "exact">;

export type SpendingInsightsPresentation =
  | { status: NonExactPresentationStatus }
  | {
      status: "exact";
      value: BudgetInsights;
      transactionCount: number;
      checkedAt: string;
    };

export function resolveSpendingInsightsPresentation(
  input: InsightsPresentationInput,
): SpendingInsightsPresentation {
  if (input.pendingCount > 0) return { status: "pending" };
  if (input.coverage?.state === "stale" || input.requestStatus === "stale") {
    return { status: "stale" };
  }
  if (!input.coverage?.revision || input.coverage.state === "unverified") {
    return { status: "unverified" };
  }

  const aggregate = input.aggregate;
  const matchesCurrentView = Boolean(
    input.ownerId &&
      aggregate &&
      aggregate.ownerId === input.ownerId &&
      aggregate.range === input.range &&
      aggregate.revision === input.coverage.revision &&
      aggregate.value.revision === aggregate.revision,
  );

  if (
    (input.requestStatus === "exact" || input.requestStatus === "loading") &&
    input.hasAcceptedSnapshot &&
    matchesCurrentView &&
    aggregate
  ) {
    return {
      status: "exact",
      value: aggregate.value,
      transactionCount: aggregate.value.categoryBreakdown.reduce(
        (total, category) => total + category.count,
        0,
      ),
      checkedAt: aggregate.checkedAt,
    };
  }

  if (input.requestStatus === "loading" || input.requestStatus === "exact") {
    return { status: "loading" };
  }

  return { status: "unavailable" };
}

export function getSpendingInsightsStatusCopy(
  status: NonExactPresentationStatus,
  range: InsightsRangeKey,
): string {
  const messages: Record<NonExactPresentationStatus, string> = {
    pending: `Spending changes are waiting to sync. Totals for ${range} are hidden until verified.`,
    stale: `History for ${range} changed. Totals are hidden until verified again.`,
    unverified: `History for ${range} has not been verified.`,
    loading: `Checking spending history for ${range}…`,
    unavailable: `A full result for ${range} could not be verified. Totals are hidden.`,
  };
  return messages[status];
}

export function buildSpendingInsightsChartSummary(value: BudgetInsights): string {
  const points = value.series.labels.map((label, index) =>
    `${label}: ₵${formatCurrency(value.series.values[index] ?? 0)}`,
  );
  return `Spending from ${value.dateRangeLabel}. Total ₵${formatCurrency(value.totalSpent)}. ` +
    `Average ₵${formatCurrency(value.series.avgValue)} ${value.averageLabel}. ` +
    (points.length > 0 ? `By period, in order: ${points.join("; ")}.` : "No charted periods.");
}
