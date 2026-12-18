import type { BudgetInsights } from "../budgetAggregateApi";
import type { BudgetHistoryCoverage } from "../../types/budget";
import {
  buildSpendingInsightsChartSummary,
  getSpendingInsightsStatusCopy,
  resolveSpendingInsightsPresentation,
  type InsightsAggregateSnapshot,
  type InsightsPresentationStatus,
} from "../spendingInsightsPresentation";

const value: BudgetInsights = {
  revision: "8",
  granularity: "cycle",
  series: { labels: ["May", "Jun"], values: [40, 60], maxValue: 60, avgValue: 50 },
  totalSpent: 100,
  spentWindowSpanDays: 61,
  averageLabel: "average per cycle",
  dateRangeLabel: "May 1 - Jun 30",
  categoryBreakdown: [
    { name: "Food", categoryId: "food", icon: null, colorIndex: 0, amount: 70, count: 2, percent: 70 },
    { name: "Transport", categoryId: "transport", icon: null, colorIndex: 1, amount: 30, count: 1, percent: 30 },
  ],
};

const partialCoverage: BudgetHistoryCoverage = {
  revision: "8",
  windowStart: "2026-01-01T00:00:00.000Z",
  windowEnd: "2026-07-01T00:00:00.000Z",
  state: "partial",
};

const exactAggregate: InsightsAggregateSnapshot = {
  ownerId: "owner-a",
  range: "6M",
  revision: "8",
  checkedAt: "2026-12-01T12:00:00.000Z",
  value,
};

const input = {
  ownerId: "owner-a",
  range: "6M" as const,
  coverage: partialCoverage,
  pendingCount: 0,
  hasAcceptedSnapshot: true,
  requestStatus: "exact" as const,
  aggregate: exactAggregate,
};

describe("resolveSpendingInsightsPresentation", () => {
  it("accepts an exact full-range aggregate with partial local coverage", () => {
    expect(resolveSpendingInsightsPresentation(input)).toEqual({
      status: "exact",
      value,
      transactionCount: 3,
      checkedAt: exactAggregate.checkedAt,
    });
  });

  it("keeps a verified empty aggregate as exact zero spend with zero transactions", () => {
    const emptyValue: BudgetInsights = {
      ...value,
      series: { ...value.series, labels: ["May", "Jun"], values: [0, 0], maxValue: 0, avgValue: 0 },
      totalSpent: 0,
      categoryBreakdown: [],
    };
    const emptyAggregate = { ...exactAggregate, value: emptyValue };

    expect(resolveSpendingInsightsPresentation({ ...input, aggregate: emptyAggregate })).toEqual({
      status: "exact",
      value: emptyValue,
      transactionCount: 0,
      checkedAt: exactAggregate.checkedAt,
    });
  });

  it("gives pending mutations precedence over exact data and active requests", () => {
    expect(resolveSpendingInsightsPresentation({ ...input, pendingCount: 1 })).toEqual({ status: "pending" });
    expect(resolveSpendingInsightsPresentation({ ...input, pendingCount: 1, requestStatus: "loading" })).toEqual({ status: "pending" });
  });

  it("gives stale coverage precedence over an exact result and active request", () => {
    expect(resolveSpendingInsightsPresentation({
      ...input,
      coverage: { ...partialCoverage, state: "stale" },
      requestStatus: "loading",
    })).toEqual({ status: "stale" });
  });

  it("gives a stale aggregate request precedence over an otherwise matching snapshot", () => {
    expect(resolveSpendingInsightsPresentation({ ...input, requestStatus: "stale" })).toEqual({ status: "stale" });
  });

  it("hides results when history is unverified or has no revision", () => {
    expect(resolveSpendingInsightsPresentation({
      ...input,
      coverage: { ...partialCoverage, state: "unverified" },
      requestStatus: "loading",
    })).toEqual({ status: "unverified" });
    expect(resolveSpendingInsightsPresentation({ ...input, coverage: null })).toEqual({ status: "unverified" });
    expect(resolveSpendingInsightsPresentation({ ...input, coverage: { ...partialCoverage, revision: undefined } })).toEqual({ status: "unverified" });
  });

  it("keeps the exact aggregate through local coverage transitions at a stable revision", () => {
    const completeCoverage = { ...partialCoverage, state: "complete" as const };
    expect(resolveSpendingInsightsPresentation({ ...input, coverage: completeCoverage }).status).toBe("exact");
    expect(resolveSpendingInsightsPresentation({ ...input, coverage: partialCoverage }).status).toBe("exact");
  });

  it("keeps an accepted exact aggregate visible while its matching view revalidates", () => {
    expect(resolveSpendingInsightsPresentation({ ...input, requestStatus: "loading" })).toMatchObject({
      status: "exact",
      value,
      checkedAt: exactAggregate.checkedAt,
    });
  });

  it("does not accept a snapshot from an older revision", () => {
    expect(resolveSpendingInsightsPresentation({
      ...input,
      coverage: { ...partialCoverage, revision: "9" },
    })).toEqual({ status: "loading" });
  });

  it("hides a matching but no-longer-accepted snapshot", () => {
    expect(resolveSpendingInsightsPresentation({ ...input, hasAcceptedSnapshot: false })).toEqual({ status: "loading" });
  });

  it("does not expose a snapshot from a different owner or range", () => {
    expect(resolveSpendingInsightsPresentation({
      ...input,
      ownerId: "owner-b",
      requestStatus: "loading",
    })).toEqual({ status: "loading" });
    expect(resolveSpendingInsightsPresentation({
      ...input,
      range: "1Y",
      requestStatus: "loading",
    })).toEqual({ status: "loading" });
    expect(resolveSpendingInsightsPresentation({
      ...input,
      range: "1Y",
      requestStatus: "unavailable",
    })).toEqual({ status: "unavailable" });
  });

  it("does not fall back to local values after a partial-cache aggregate failure", () => {
    expect(resolveSpendingInsightsPresentation({ ...input, requestStatus: "unavailable" })).toEqual({ status: "unavailable" });
  });

  it("preserves the accepted check time and omits it for rejected results", () => {
    const accepted = resolveSpendingInsightsPresentation(input);
    expect(accepted).toMatchObject({ status: "exact", checkedAt: exactAggregate.checkedAt });
    const rejected = resolveSpendingInsightsPresentation({ ...input, requestStatus: "stale" });
    expect(rejected.status).toBe("stale");
    expect(rejected).not.toHaveProperty("checkedAt");
  });
});

describe("getSpendingInsightsStatusCopy", () => {
  it.each([
    ["pending", "Spending changes are waiting to sync. Totals for 6M are hidden until verified."],
    ["stale", "History for 6M changed. Totals are hidden until verified again."],
    ["unverified", "History for 6M has not been verified."],
    ["loading", "Checking spending history for 6M…"],
    ["unavailable", "A full result for 6M could not be verified. Totals are hidden."],
  ] as const satisfies readonly (readonly [Exclude<InsightsPresentationStatus, "exact">, string])[])(
    "returns distinct %s copy",
    (status, expected) => {
      expect(getSpendingInsightsStatusCopy(status, "6M")).toBe(expected);
    },
  );

  it("does not replace pending copy with loading copy during an active request", () => {
    expect(getSpendingInsightsStatusCopy("pending", "1W")).toContain("waiting to sync");
    expect(getSpendingInsightsStatusCopy("stale", "1W")).toContain("changed");
  });
});

describe("buildSpendingInsightsChartSummary", () => {
  it("pairs series values with their labels in chronological order", () => {
    const summary = buildSpendingInsightsChartSummary(value);
    expect(summary.indexOf("May: ₵40.00")).toBeLessThan(summary.indexOf("Jun: ₵60.00"));
    expect(summary).toContain("Spending from May 1 - Jun 30");
    expect(summary).toContain("Total ₵100.00");
    expect(summary).toContain("Average ₵50.00 average per cycle");
  });

  it("describes an empty verified range without inventing data points", () => {
    const summary = buildSpendingInsightsChartSummary({
      ...value,
      totalSpent: 0,
      series: { labels: [], values: [], maxValue: 0, avgValue: 0 },
      categoryBreakdown: [],
    });
    expect(summary).toContain("Total ₵0.00");
    expect(summary).toContain("No charted periods.");
  });
});
